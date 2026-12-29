import { readFile, rename, writeFile } from 'node:fs/promises'
import { isMap, isSeq, parseDocument, Scalar, stringify, visit } from 'yaml'
import type { OverridePair } from './overrides.ts'

const START_MARKER = '# >>> dsh-patch-pack managed replacements (auto-generated; do not edit) >>>'
const END_MARKER = '# <<< dsh-patch-pack managed replacements <<<'
const YAML_OPTIONS = { singleQuote: true } as const

async function writeAtomic(target: string, content: string): Promise<void> {
  const tmp = `${target}.dsh-patch-pack-${process.pid}.${Date.now()}.tmp`
  await writeFile(tmp, content, { encoding: 'utf8', mode: 0o600 })
  await rename(tmp, target)
}

function stripManagedBlock(existing: string): string {
  let result = existing
  while (result.includes(START_MARKER) && result.includes(END_MARKER)) {
    const start = result.indexOf(START_MARKER)
    const end = result.indexOf(END_MARKER) + END_MARKER.length
    const rawBefore = result.slice(0, start)
    const after = result.slice(end).replace(/^\r?\n/, '')
    const before = after === '' && rawBefore.endsWith('\n\n') ? rawBefore.slice(0, -1) : rawBefore
    result = before + (before.endsWith('\n') || after === '' ? '' : '\n') + after
  }
  return result
}

/**
 * Extract non-managed items that landed between the markers (official `configEditor` appends via
 * `document.add()`, which lands just before the trailing `# <<< ...` comment line) and serialize
 * them above the managed block. Only pure `{ id, disabled: true }` rows belong inside the markers.
 */
function extractNonManagedItems(innerText: string): string {
  const doc = parseDocument(innerText.trim(), {
    customTags: [{ tag: 'tag:yaml.org,2002:js', resolve: (value: string) => value }],
  })
  if (!isSeq(doc.contents)) return ''
  doc.contents.items = doc.contents.items.filter((item) => {
    if (!isMap(item)) return true
    const value = item.toJSON() as Record<string, unknown> | null
    if (!value) return true
    if ('id' in value && value.id !== undefined && value.disabled === true) {
      // Official `editRow` writes `config` onto the last matching id row, which is our pure
      // `disabled: true` row inside the markers. Strip `disabled` and move the config above the block.
      item.delete('disabled')
      if (item.items.length === 1) return false
    }
    return true
  })
  if (doc.contents.items.length === 0) return ''
  visit(doc, {
    Map(_key, node) {
      if (node.items.length !== 1 || typeof node.get('__jsExpr') !== 'string') return
      const scalar = new Scalar(node.get('__jsExpr'))
      scalar.tag = 'tag:yaml.org,2002:js'
      return scalar
    },
  })
  return String(doc).trim()
}

export function applyManagedBlockText(existing: string, pairs: readonly OverridePair[]): string {
  let inner = ''
  if (existing.includes(START_MARKER) && existing.includes(END_MARKER)) {
    inner = existing.slice(existing.indexOf(START_MARKER) + START_MARKER.length, existing.indexOf(END_MARKER))
  }
  const base = stripManagedBlock(existing)
  const rescued = extractNonManagedItems(inner)
  const seen = new Set<string>()
  const list: { id: string; disabled: boolean }[] = []
  for (const pair of pairs) {
    if (seen.has(pair.target)) continue
    seen.add(pair.target)
    list.push({ id: pair.target, disabled: true })
  }
  const prefix = base.trimEnd()
  if (list.length === 0) {
    if (!rescued) return base
    return `${[prefix, rescued].filter(Boolean).join('\n')}\n`
  }
  const block = `${START_MARKER}\n${stringify(list, YAML_OPTIONS).trimEnd()}\n${END_MARKER}`
  return `${[prefix, rescued, block].filter(Boolean).join('\n')}\n`
}

export async function writeManagedBlockFile(patchPath: string, pairs: readonly OverridePair[]): Promise<boolean> {
  const existing = await readFile(patchPath, 'utf8').catch(() => '')
  const next = applyManagedBlockText(existing, pairs)
  if (next === existing) return false
  await writeAtomic(patchPath, next)
  return true
}

/** Persist an entry's raw config into the last matching config item of profile `cordis.patch.yml`. */
export async function writeConfigToPatch(
  patchPath: string,
  entryId: string,
  config: Record<string, unknown>,
): Promise<void> {
  const existing = await readFile(patchPath, 'utf8').catch(() => '[]\n')
  const doc = parseDocument(existing || '[]\n', {
    customTags: [{ tag: 'tag:yaml.org,2002:js', resolve: (value: string) => value }],
  })
  if (!isSeq(doc.contents)) return
  const existingText = String(doc)
  const blockStart = existingText.indexOf(START_MARKER)
  const items = doc.contents.items
  let offset = 0
  let hit = -1
  let insertIndex = items.length
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i]
    const nodeStart = item.range?.[0] ?? offset
    if (blockStart >= 0 && nodeStart > blockStart && insertIndex === items.length) insertIndex = i
    offset = nodeStart
    if (!isMap(item)) continue
    const id = item.get('id', true) as { value?: unknown } | undefined
    const outsideBlock = blockStart < 0 || nodeStart < blockStart
    if (outsideBlock && id?.value === entryId && item.has('config') && !item.has('disabled') && !item.has('insert'))
      hit = i
  }
  // Loader parseEntryYaml forbids YAML anchors/aliases; never emit them even if input objects share references.
  const nodeOptions = { aliasDuplicateObjects: false }
  if (hit >= 0) doc.setIn([hit, 'config'], doc.createNode(config, nodeOptions))
  else {
    const fresh = parseDocument(stringify([{ id: entryId, config }], { ...YAML_OPTIONS, ...nodeOptions })).contents
    if (isSeq(fresh) && fresh.items[0]) doc.contents.items.splice(insertIndex, 0, fresh.items[0])
  }
  // Match official ConfigEditor: emit Loader js expressions back as `!!js` scalars rather than `{ __jsExpr: ... }` maps.
  visit(doc, {
    Map(_key, node) {
      if (node.items.length !== 1 || typeof node.get('__jsExpr') !== 'string') return
      const scalar = new Scalar(node.get('__jsExpr'))
      scalar.tag = 'tag:yaml.org,2002:js'
      return scalar
    },
  })
  await writeAtomic(patchPath, String(doc))
}
