/**
 * Recompute artifact sha256 values in packages/<name>/patch.json from lib/,
 * then regenerate src/patch-list.generated.ts.
 *
 * Run after `vp run -r build` whenever package versions change artifact bytes
 * (for example dsh-exec-host's daemon.js embeds package.json version).
 *
 * Run with:
 *   vpx tools/sync-patch-hashes.ts
 */
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { PatchListEntry, PatchManifest } from '../src/patch-types.ts'
import { renderPatchList } from './patch-list.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

interface SyncInput {
  dir: string
  packageName: string
  manifest: PatchManifest
}

/** Pure transform from manifests and built artifact bytes to patch.json files and the patch list module. */
export function computeSyncedFiles(
  inputs: readonly SyncInput[],
  readArtifact: (dir: string, artifact: string) => Buffer,
): { manifests: Map<string, string>; generated: string } {
  const manifests = new Map<string, string>()
  const entries: PatchListEntry[] = []
  for (const { dir, packageName, manifest } of inputs) {
    const features = manifest.features.map((feature) => ({
      ...feature,
      edits: feature.edits.map((edit) => ({
        ...edit,
        sha256: createHash('sha256').update(readArtifact(dir, edit.artifact)).digest('hex'),
      })),
    }))
    manifests.set(join(dir, 'patch.json'), `${JSON.stringify({ ...manifest, features }, null, 2)}\n`)
    for (const feature of features) {
      entries.push({
        id: feature.id,
        packageName,
        dsh: manifest.dsh,
        title: feature.title,
        description: feature.description,
        targets: [...new Set(feature.edits.map((edit) => edit.package))].sort(),
        conflictsWith: feature.conflictsWith ?? [],
        edits: feature.edits,
      })
    }
  }
  return { manifests, generated: renderPatchList(entries) }
}

/** Write changed patch.json files and src/patch-list.generated.ts and return their absolute paths. */
export function syncPatchHashes(root = ROOT): string[] {
  const packagesDir = join(root, 'packages')
  const inputs: SyncInput[] = []
  for (const entry of readdirSync(packagesDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue
    const dir = join(packagesDir, entry.name)
    const packageName = (JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { name: string }).name
    if (!packageName.startsWith('@dsh-patch-pack/')) continue
    const manifest = JSON.parse(readFileSync(join(dir, 'patch.json'), 'utf8')) as PatchManifest
    inputs.push({ dir, packageName, manifest })
  }
  inputs.sort((a, b) => a.packageName.localeCompare(b.packageName))
  const { manifests, generated } = computeSyncedFiles(inputs, (dir, artifact) => readFileSync(join(dir, artifact)))
  const changed: string[] = []
  for (const [path, content] of manifests) {
    if (readFileSync(path, 'utf8') !== content) {
      writeFileSync(path, content)
      changed.push(path)
    }
  }
  const generatedPath = join(root, 'src', 'patch-list.generated.ts')
  if (readFileSync(generatedPath, 'utf8') !== generated) {
    writeFileSync(generatedPath, generated)
    changed.push(generatedPath)
  }
  return changed
}

const invokedDirectly = process.argv[1] !== undefined && import.meta.url === new URL(`file://${process.argv[1]}`).href
if (invokedDirectly) {
  const changed = syncPatchHashes()
  console.log(`patch-hashes: updated ${changed.length} file(s)`)
}
