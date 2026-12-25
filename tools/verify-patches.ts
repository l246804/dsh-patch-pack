/** Check every feature's baseline, artifact hash, edit ranges and pairwise conflicts.
 *
 * Run with: vpx tools/verify-patches.ts
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { composeEdits, loadFeatures, type PatchEdit } from './file-patch.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const install = process.env.DSH_INSTALL_DIR

function sha256(value: Buffer | string): string {
  return createHash('sha256').update(value).digest('hex')
}

function overlaps(a: PatchEdit, b: PatchEdit): boolean {
  return a.start < b.end && b.start < a.end
}

function pathOf(edit: PatchEdit): string {
  return join(install ?? '', 'node_modules', edit.package, edit.path)
}

const features = loadFeatures()
let errors = 0
let warnings = 0
const report = (message: string): void => {
  console.error(`- ${message}`)
  errors += 1
}

for (const feature of features) {
  for (const edit of feature.edits) {
    if (install === undefined) {
      console.warn('DSH_INSTALL_DIR is not set; skipping baseline checks')
      break
    }
    const file = pathOf(edit)
    const exists = existsSync(file)
    if (edit.beforeSha256 === null) {
      if (exists) report(`${feature.id}: expected missing baseline ${edit.package}/${edit.path}`)
    } else if (!exists || sha256(readFileSync(file)) !== edit.beforeSha256) {
      report(`${feature.id}: baseline hash mismatch for ${edit.package}/${edit.path}`)
    }
    const artifact = join(ROOT, 'packages', feature.source, edit.artifact)
    if (!existsSync(artifact) || sha256(readFileSync(artifact)) !== edit.sha256) {
      report(`${feature.id}: artifact hash mismatch for ${edit.artifact}`)
    }
    if (edit.end < edit.start) report(`${feature.id}: invalid range for ${edit.path}`)
  }
}

const grouped = new Map<string, { feature: string; edit: PatchEdit }[]>()
for (const feature of features) {
  for (const edit of feature.edits) {
    const key = `${edit.package}\0${edit.path}`
    grouped.set(key, [...(grouped.get(key) ?? []), { feature: feature.id, edit }])
  }
}

for (const [key, items] of grouped) {
  const ids = [...new Set(items.map((item) => item.feature))]
  for (let i = 0; i < ids.length; i += 1) {
    for (let j = i + 1; j < ids.length; j += 1) {
      const a = items.filter((item) => item.feature === ids[i]).map((item) => item.edit)
      const b = items.filter((item) => item.feature === ids[j]).map((item) => item.edit)
      const clash = a.some((left) => b.some((right) => overlaps(left, right)))
      if (clash) {
        const declared = features.find((f) => f.id === ids[i])?.conflictsWith?.includes(ids[j]) === true
        if (!declared) report(`undeclared overlap in ${key.replace('\0', '/')}: ${ids[i]} vs ${ids[j]}`)
      } else if (install !== undefined) {
        const file = pathOf(a[0])
        if (existsSync(file)) {
          try {
            const source = features.find((feature) => feature.id === ids[i])?.source
            composeEdits(readFileSync(file), [...a, ...b], (edit) =>
              readFileSync(join(ROOT, 'packages', source ?? '', edit.artifact)),
            )
          } catch (error) {
            report(`cannot compose ${ids[i]} with ${ids[j]} in ${key.replace('\0', '/')}: ${String(error)}`)
          }
        }
      }
    }
  }
}

if (warnings > 0) console.log(`verify-patches: ${warnings} warning(s)`)
if (errors > 0) {
  console.error(`verify-patches: ${errors} error(s)`)
  process.exitCode = 1
} else {
  console.log(`verify-patches: ${features.length} feature(s), ${grouped.size} target file(s), no conflicts`)
}
