import { parseEntryYaml } from '@deepseek-ai/cordis-plugin-include'
import { stringify } from 'yaml'

function isJsExpr(value: unknown): boolean {
  return typeof value === 'object' && value !== null && typeof (value as Record<string, unknown>).__jsExpr === 'string'
}

export interface OverridePair {
  /** Official Loader entry id that our replacement takes over. */
  readonly target: string
  /** Replacement Loader entry id inserted by the replacement bundle. */
  readonly row: string
}

export interface ResolvedPackageOverrides {
  readonly packageName: string
  readonly pairs: readonly OverridePair[]
}

export interface BundlePatchItem {
  id?: unknown
  name?: unknown
  disabled?: unknown
  insert?: unknown
  config?: unknown
}

const START_MARKER = '# >>> dsh-patch-pack managed replacements (auto-generated; do not edit) >>>'
const END_MARKER = '# <<< dsh-patch-pack managed replacements <<<'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isLiteralTrue(value: unknown): boolean {
  return value === true
}

function isOwnModule(packageName: string, name: unknown): boolean {
  if (typeof name !== 'string') return false
  return name === packageName || name.startsWith(`${packageName}/`)
}

/** Read `dsh.patchPack.overrides` from a package manifest when present and valid. */
export function explicitOverridesOf(manifest: unknown): readonly OverridePair[] | undefined {
  if (!isRecord(manifest)) return undefined
  const dsh = manifest.dsh
  if (!isRecord(dsh)) return undefined
  const pack = dsh.patchPack
  if (!isRecord(pack) || !Array.isArray(pack.overrides)) return undefined
  const pairs: OverridePair[] = []
  for (const item of pack.overrides) {
    if (!isRecord(item) || typeof item.target !== 'string' || typeof item.row !== 'string') return undefined
    if (item.target.length === 0 || item.row.length === 0) return undefined
    pairs.push({ target: item.target, row: item.row })
  }
  return pairs.length > 0 ? pairs : undefined
}

/**
 * Resolve which official rows a replacement package overrides and which of its
 * own rows take over, pairing disabled official rows with inserted own rows in
 * declaration order. An explicit `dsh.patchPack.overrides` manifest list wins.
 */
export function parseBundleOverrides(
  packageName: string,
  patches: readonly BundlePatchItem[],
  manifest?: unknown,
): OverridePair[] {
  const explicit = explicitOverridesOf(manifest)
  if (explicit !== undefined) return [...explicit]

  const targets: string[] = []
  const rows: string[] = []
  for (const patch of patches) {
    if (Array.isArray(patch.insert)) {
      for (const raw of patch.insert) {
        if (!isRecord(raw)) continue
        if (typeof raw.id === 'string' && isOwnModule(packageName, raw.name)) rows.push(raw.id)
      }
      continue
    }
    if (typeof patch.id === 'string' && isLiteralTrue(patch.disabled) && !patch.id.startsWith('patch-pack-')) {
      targets.push(patch.id)
    }
  }
  const count = Math.min(targets.length, rows.length)
  const pairs: OverridePair[] = []
  for (let i = 0; i < count; i += 1) pairs.push({ target: targets[i]!, row: rows[i]! })
  return pairs
}

export function parseOverrideYaml(packageName: string, yamlText: string, manifest?: unknown): OverridePair[] {
  const parsed = parseEntryYaml(yamlText) as unknown
  const list = Array.isArray(parsed) ? (parsed as BundlePatchItem[]) : []
  return parseBundleOverrides(packageName, list, manifest)
}

export interface ManagedBlockInput {
  readonly pairs: readonly OverridePair[]
}

/** Build the YAML text of managed items to place inside the markers. */
export function buildManagedItems(pairs: readonly OverridePair[]): unknown[] {
  const seen = new Set<string>()
  const items: unknown[] = []
  for (const pair of pairs) {
    if (seen.has(pair.target)) continue
    seen.add(pair.target)
    items.push({ id: pair.target, disabled: true })
  }
  return items
}

/**
 * Replace or insert the managed block inside a profile `cordis.patch.yml` text
 * without touching any user-authored lines, comments, or ordering outside it.
 */
export function applyManagedBlockText(existing: string, pairs: readonly OverridePair[]): string {
  const items = buildManagedItems(pairs)
  const hasStart = existing.includes(START_MARKER)
  const hasEnd = existing.includes(END_MARKER)
  const base = stripExistingBlock(existing)

  if (items.length === 0) return base

  const yamlLines = items.map((item) => stringify([item], { singleQuote: true }).trimEnd()).join('\n')
  const block = `${START_MARKER}\n${yamlLines}\n${END_MARKER}`

  if (hasStart && hasEnd) {
    const start = existing.indexOf(START_MARKER)
    const end = existing.indexOf(END_MARKER) + END_MARKER.length
    const next = `${existing.slice(0, start)}${block}${existing.slice(end)}`
    return next.endsWith('\n') ? next : `${next}\n`
  }
  const trimmed = base.trimEnd()
  const next = trimmed.length === 0 ? `${block}\n` : `${trimmed}\n\n${block}\n`
  return next
}

function stripExistingBlock(existing: string): string {
  let result = existing
  while (result.includes(START_MARKER) && result.includes(END_MARKER)) {
    const start = result.indexOf(START_MARKER)
    const end = result.indexOf(END_MARKER) + END_MARKER.length
    const rawBefore = result.slice(0, start)
    const after = result.slice(end).replace(/^\r?\n/, '')
    const before = after === '' && rawBefore.endsWith('\n\n') ? rawBefore.slice(0, -1) : rawBefore
    const sep = before.endsWith('\n') || after === '' ? '' : '\n'
    result = before + sep + after
  }
  return result
}

export interface ActiveOverrideView {
  readonly packageName: string
  readonly target: string
  readonly row: string
}

/** Build the system prompt section text describing active replacements for agents. */
export function buildSystemPromptText(active: readonly ActiveOverrideView[]): string {
  const lines = [
    '### DSH Patch Pack (@dsh-patch-pack/*)',
    '',
    'This profile uses replacement bundles from `@dsh-patch-pack/*` to extend or fix official DSH plugins. They never modify DSH installation files or `app.asar`.',
  ]
  if (active.length === 0) {
    lines.push(
      'Currently no `@dsh-patch-pack/*` replacement is enabled. When one is enabled via the "DSH Patch Pack" bundle panel (or official Plugin Manager), it disables the matching official Loader row and activates its own replacement row; the main `dsh-patch-pack` plugin keeps the official row disabled and keeps configuration between the two rows synchronized in both directions.',
    )
    return lines.join('\n')
  }

  lines.push('Currently active replacements:')
  for (const item of active) {
    lines.push(
      `- Official row \`${item.target}\` is disabled and replaced by \`${item.row}\` (from package \`${item.packageName}\`).`,
    )
  }
  lines.push(
    '',
    'Configuration and editing rules:',
    '- Each replacement row and its paired official row share configuration and are synchronized in BOTH directions by `dsh-patch-pack`. Editing the config of the active `patch-pack-*` row is recommended; editing the official row config (by id, `configEditor`, settings forms, or the profile `cordis.patch.yml`) also works and is mirrored automatically, and changes are persisted so disabling/uninstalling the replacement preserves them.',
    '- To change an official plugin feature managed above, change its config on the active replacement row (or the paired official id); do not create duplicate rows or manually re-enable (`disabled: false`) the disabled official row, which would cause a duplicate service/slot conflict.',
    '- Bundle ordering in `dsh.profile.bundles` does not matter: disabling of the official rows is managed at the end of the profile `cordis.patch.yml`.',
    '- Install, enable, disable, update, or uninstall replacements via the `pluginManager` API or the DSH Patch Pack plugin list.',
  )
  return lines.join('\n')
}

export function configKey(value: unknown): string {
  return JSON.stringify(normalizeConfig(value))
}

function normalizeConfig(value: unknown): unknown {
  if (isJsExpr(value)) return value
  if (Array.isArray(value)) return value.map(normalizeConfig)
  if (isRecord(value)) {
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(value).sort()) out[key] = normalizeConfig(value[key])
    return out
  }
  return value
}
