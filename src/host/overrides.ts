import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { parseEntryYaml } from '@deepseek-ai/cordis-plugin-include'
import type { PatchOptions } from '@deepseek-ai/cordis-plugin-include'

export interface OverridePair {
  readonly target: string
  readonly row: string
}

export interface ActiveOverride {
  readonly packageName: string
  readonly target: string
  readonly row: string
}

function isJsExpr(value: unknown): boolean {
  return typeof value === 'object' && value !== null && typeof (value as Record<string, unknown>).__jsExpr === 'string'
}

/** Pair official rows disabled by the patch with this bundle's inserted rows, in declaration order. */
export function parseBundleOverrides(packageName: string, patches: readonly PatchOptions[]): OverridePair[] {
  const targets: string[] = []
  const rows: string[] = []
  for (const patch of patches) {
    if (Array.isArray(patch.insert)) {
      for (const raw of patch.insert as Array<{ id?: unknown; name?: unknown }>) {
        if (typeof raw?.id !== 'string' || typeof raw.name !== 'string') continue
        if (raw.name === packageName || raw.name.startsWith(`${packageName}/`)) rows.push(raw.id)
      }
    } else if (typeof patch.id === 'string' && patch.disabled === true && !patch.id.startsWith('patch-pack-')) {
      targets.push(patch.id)
    }
  }
  return targets.slice(0, rows.length).map((target, i) => ({ target, row: rows[i]! }))
}

export function parseOverrideYaml(packageName: string, yamlText: string): OverridePair[] {
  const parsed = parseEntryYaml(yamlText)
  return parseBundleOverrides(packageName, Array.isArray(parsed) ? parsed : [])
}

/** Read override pairs from a bundle's official `dsh.bundle.patch` declaration. */
export function readPairOverridesFromPackage(packageName: string, anchorDir: string): OverridePair[] {
  const req = createRequire(join(anchorDir, 'package.json'))
  const manifest = JSON.parse(readFileSync(req.resolve(`${packageName}/package.json`), 'utf8')) as {
    dsh?: { bundle?: { patch?: string | string[] } }
  }
  const declared = manifest.dsh?.bundle?.patch
  if (declared === undefined) return []
  const files = Array.isArray(declared) ? declared : [declared]
  const patches: PatchOptions[] = []
  for (const file of files) {
    const subpath = `./${file.replace(/^\.\//, '')}`
    const parsed = parseEntryYaml(readFileSync(req.resolve(`${packageName}${subpath.slice(1)}`), 'utf8'))
    if (Array.isArray(parsed)) patches.push(...(parsed as PatchOptions[]))
  }
  return parseBundleOverrides(packageName, patches)
}

export function buildSystemPromptText(active: readonly ActiveOverride[]): string {
  const head = [
    '### DSH Patch Pack (@dsh-patch-pack/*)',
    '',
    'This profile uses replacement bundles from `@dsh-patch-pack/*` to extend or fix official DSH plugins. They never modify DSH installation files or `app.asar`.',
  ]
  if (active.length === 0) {
    head.push(
      'Currently no `@dsh-patch-pack/*` replacement is enabled. When one is enabled via the "DSH Patch Pack" bundle panel (or official Plugin Manager), it disables the matching official Loader row and activates its own replacement row; the main `dsh-patch-pack` plugin keeps the official row disabled and keeps configuration between the two rows synchronized in both directions.',
    )
    return head.join('\n')
  }
  for (const item of active) {
    head.push(
      `- Official row \`${item.target}\` is disabled and replaced by \`${item.row}\` (from package \`${item.packageName}\`).`,
    )
  }
  head.push(
    '',
    'Configuration and editing rules:',
    '- Each replacement row and its paired official row share configuration and are synchronized in BOTH directions by `dsh-patch-pack`. Editing the config of the active `patch-pack-*` row is recommended; editing the official row config (by id, `configEditor`, settings forms, or the profile `cordis.patch.yml`) also works and is mirrored automatically, and changes are persisted so disabling/uninstalling the replacement preserves them.',
    '- To change an official plugin feature managed above, change its config on the active replacement row (or the paired official id); do not create duplicate rows or manually re-enable (`disabled: false`) the disabled official row, which would cause a duplicate service/slot conflict.',
    '- Bundle ordering in `dsh.profile.bundles` does not matter: disabling of the official rows is managed at the end of the profile `cordis.patch.yml`.',
    '- Install, enable, disable, update, or uninstall replacements via the `pluginManager` API or the DSH Patch Pack plugin list.',
  )
  return head.join('\n')
}

export function configKey(value: Record<string, unknown>): string {
  const norm = (v: unknown): unknown => {
    if (isJsExpr(v) || v === null || typeof v !== 'object') return v
    if (Array.isArray(v)) return v.map(norm)
    const out: Record<string, unknown> = {}
    for (const k of Object.keys(v).sort()) out[k] = norm((v as Record<string, unknown>)[k])
    return out
  }
  return JSON.stringify(norm(value))
}
