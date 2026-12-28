/**
 * Check every patch's baseline, artifact hash, edit range and pairwise conflict.
 *
 * Run with: vpx tools/verify-patches.ts
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildPatchList, readPatchPackages } from './patch-list.ts'
import { composeEdits } from '../packages/dsh-patch-pack/src/patch-store.ts'
import type { PatchEdit, PatchListEntry } from '../packages/dsh-patch-pack/src/patch-types.ts'

const install = process.env.DSH_INSTALL_DIR

function sha256(value: Buffer | string): string {
  return createHash('sha256').update(value).digest('hex')
}

function overlaps(a: PatchEdit, b: PatchEdit): boolean {
  return a.start < b.end && b.start < a.end
}

const entries = buildPatchList()
const dirByPackage = new Map(readPatchPackages().map((pkg) => [pkg.name, pkg.dir]))
const installedVersion =
  install !== undefined
    ? (JSON.parse(readFileSync(join(install, 'package.json'), 'utf8')) as { version?: string }).version
    : undefined
const baselineCheck =
  install !== undefined && new Set(entries.map((entry) => entry.dsh)).size === 1 && installedVersion === entries[0]?.dsh
if (install === undefined) console.warn('verify-patches: DSH_INSTALL_DIR is not set; skipping baseline checks')
else if (!baselineCheck)
  console.warn(
    `verify-patches: DSH ${installedVersion ?? 'unknown'} does not match ${entries[0]?.dsh ?? 'no manifest'}; skipping baseline checks`,
  )
let errors = 0

function report(message: string): void {
  console.error(`- ${message}`)
  errors += 1
}

function target(edit: PatchEdit): string {
  return join(install ?? '', 'node_modules', edit.package, edit.path)
}

for (const entry of entries) {
  const packageDir = dirByPackage.get(entry.packageName)
  if (packageDir === undefined) {
    report(`${entry.id}: patch package directory missing for ${entry.packageName}`)
    continue
  }
  if (entry.dsh !== entries[0]?.dsh) report(`${entry.id}: dsh ${entry.dsh} differs from ${entries[0]?.dsh}`)
  for (const edit of entry.edits) {
    const artifact = join(packageDir, edit.artifact)
    if (!existsSync(artifact) || sha256(readFileSync(artifact)) !== edit.sha256)
      report(`${entry.id}: artifact hash mismatch for ${edit.artifact}`)
    if (edit.end < edit.start) report(`${entry.id}: invalid range for ${edit.path}`)
    if (!baselineCheck) continue
    const file = target(edit)
    const exists = existsSync(file)
    if (edit.beforeSha256 === null) {
      if (exists) report(`${entry.id}: expected missing baseline ${edit.package}/${edit.path}`)
    } else if (!exists || sha256(readFileSync(file)) !== edit.beforeSha256) {
      report(`${entry.id}: baseline hash mismatch for ${edit.package}/${edit.path}`)
    } else if (edit.end > readFileSync(file).length) {
      report(`${entry.id}: edit range exceeds baseline for ${edit.path}`)
    }
  }
}

const grouped = new Map<string, { entry: PatchListEntry; edit: PatchEdit }[]>()
for (const entry of entries) {
  for (const edit of entry.edits) {
    const key = `${edit.package}\0${edit.path}`
    grouped.set(key, [...(grouped.get(key) ?? []), { entry, edit }])
  }
}

for (const [key, items] of grouped) {
  const beforeHashes = new Set(items.map((item) => item.edit.beforeSha256))
  if (beforeHashes.size > 1) report(`baseline disagreement in ${key.replace('\0', '/')}`)
  const ids = [...new Set(items.map((item) => item.entry.id))]
  for (let i = 0; i < ids.length; i += 1) {
    for (let j = i + 1; j < ids.length; j += 1) {
      const a = items.filter((item) => item.entry.id === ids[i]).map((item) => item.edit)
      const b = items.filter((item) => item.entry.id === ids[j]).map((item) => item.edit)
      const clash = a.some((left) => b.some((right) => overlaps(left, right)))
      if (clash) {
        const declared =
          entries.find((entry) => entry.id === ids[i])?.conflictsWith.includes(ids[j]) === true ||
          entries.find((entry) => entry.id === ids[j])?.conflictsWith.includes(ids[i]) === true
        if (!declared) report(`undeclared overlap in ${key.replace('\0', '/')}: ${ids[i]} vs ${ids[j]}`)
      } else if (baselineCheck) {
        const file = target(a[0])
        if (existsSync(file)) {
          try {
            const owner = items.find((item) => item.entry.id === ids[i])?.entry
            composeEdits(readFileSync(file), [...a, ...b], (edit) =>
              readFileSync(join(dirByPackage.get(owner?.packageName ?? '') ?? '', edit.artifact)),
            )
          } catch (error) {
            report(`cannot compose ${ids[i]} with ${ids[j]} in ${key.replace('\0', '/')}: ${String(error)}`)
          }
        }
      }
    }
  }
}

if (errors > 0) {
  console.error(`verify-patches: ${errors} error(s)`)
  process.exitCode = 1
} else {
  console.log(`verify-patches: ${entries.length} patch(es), ${grouped.size} target file(s), no conflicts`)
}
