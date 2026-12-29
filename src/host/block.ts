import { readFile, rename, writeFile } from 'node:fs/promises'
import { isMap, isSeq, parseDocument, stringify } from 'yaml'
import type { OverridePair } from '../overrides.ts'

const START_MARKER = '# >>> dsh-patch-pack managed replacements (auto-generated; do not edit) >>>'
const END_MARKER = '# <<< dsh-patch-pack managed replacements <<<'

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

export function applyManagedBlockText(existing: string, pairs: readonly OverridePair[]): string {
  const seen = new Set<string>()
  const list: { id: string; disabled: boolean }[] = []
  for (const pair of pairs) {
    if (seen.has(pair.target)) continue
    seen.add(pair.target)
    list.push({ id: pair.target, disabled: true })
  }
  if (list.length === 0) return stripManagedBlock(existing)
  const block = `${START_MARKER}\n${stringify(list, { singleQuote: true }).trimEnd()}\n${END_MARKER}`
  if (existing.includes(START_MARKER) && existing.includes(END_MARKER)) {
    const next = `${existing.slice(0, existing.indexOf(START_MARKER))}${block}${existing.slice(existing.indexOf(END_MARKER) + END_MARKER.length)}`
    return next.endsWith('\n') ? next : `${next}\n`
  }
  const trimmed = stripManagedBlock(existing).trimEnd()
  return trimmed ? `${trimmed}\n\n${block}\n` : `${block}\n`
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
  const items = doc.contents.items
  let hit = -1
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i]
    if (!isMap(item)) continue
    const id = item.get('id', true) as { value?: unknown } | undefined
    if (id?.value === entryId && item.has('config') && !item.has('disabled') && !item.has('insert')) hit = i
  }
  if (hit >= 0) doc.setIn([hit, 'config'], doc.createNode(config))
  else doc.add(doc.createNode({ id: entryId, config }))
  await writeAtomic(patchPath, String(doc))
}
