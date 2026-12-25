/** Feature-level file patch controller for the DSH installation directory.
 *
 * Run with:
 *   vpx tools/file-patch.ts status
 *   vpx tools/file-patch.ts enable <feature-id>
 *   vpx tools/file-patch.ts disable <feature-id>
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

/** One byte-range edit against an unmodified official file. */
export interface PatchEdit {
  package: string
  path: string
  beforeSha256: string | null
  start: number
  end: number
  artifact: string
  sha256: string
}

/** One named switch and the edits it contributes. */
export interface PatchFeature {
  id: string
  title?: string
  conflictsWith?: string[]
  edits: PatchEdit[]
}

/** The file patch manifest stored at packages/<upstream>/patch.json. */
export interface PatchManifest {
  dsh: string
  features: PatchFeature[]
}

interface StateFile {
  enabled: string[]
}

interface LoadedFeature extends PatchFeature {
  source: string
  dsh: string
  /** Absolute package directory, set when features come from installed dependencies. */
  dir?: string
}

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

function sha256(value: Buffer | string): string {
  return createHash('sha256').update(value).digest('hex')
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T
}

function statePath(): string {
  return join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), 'dsh-patch-pack', 'state.json')
}

function readState(path = statePath()): StateFile {
  if (!existsSync(path)) return { enabled: [] }
  const state = readJson<StateFile>(path)
  return { enabled: Array.isArray(state.enabled) ? state.enabled : [] }
}

function writeState(state: StateFile, path = statePath()): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${JSON.stringify(state, null, 2)}\n`)
}

function validateManifest(name: string, value: unknown): PatchManifest {
  const manifest = value as PatchManifest
  if (typeof manifest.dsh !== 'string' || manifest.dsh === '') throw new Error(`${name}: patch.json has no dsh`)
  if (!Array.isArray(manifest.features) || manifest.features.length === 0)
    throw new Error(`${name}: patch.json has no features`)
  for (const feature of manifest.features) {
    if (typeof feature.id !== 'string' || feature.id === '') throw new Error(`${name}: feature has no id`)
    if (!Array.isArray(feature.edits)) throw new Error(`${name}: feature ${feature.id} has no edits`)
    for (const edit of feature.edits) {
      if (typeof edit.package !== 'string' || !edit.package.startsWith('@deepseek-ai/'))
        throw new Error(`${name}: invalid package in ${feature.id}`)
      if (typeof edit.path !== 'string' || edit.path === '' || edit.path.split('/').includes('..'))
        throw new Error(`${name}: invalid path in ${feature.id}`)
      if (!Number.isInteger(edit.start) || !Number.isInteger(edit.end) || edit.start < 0 || edit.end < edit.start)
        throw new Error(`${name}: invalid range in ${feature.id}`)
      if (typeof edit.artifact !== 'string' || typeof edit.sha256 !== 'string')
        throw new Error(`${name}: missing artifact or sha256 in ${feature.id}`)
    }
  }
  return manifest
}

/** Load every feature from a list of package directories. */
export function loadFeaturesFromDirs(dirs: string[]): LoadedFeature[] {
  const features: LoadedFeature[] = []
  const seen = new Set<string>()
  for (const dir of dirs) {
    const source = basename(dir)
    const path = join(dir, 'patch.json')
    if (!existsSync(path)) continue
    const manifest = validateManifest(source, readJson<unknown>(path))
    for (const feature of manifest.features) {
      if (seen.has(feature.id)) throw new Error(`duplicate feature id: ${feature.id}`)
      seen.add(feature.id)
      features.push({ ...feature, source, dsh: manifest.dsh, dir })
    }
  }
  return features
}

/** Load every feature from packages/<name>/patch.json. */
export function loadFeatures(repoRoot = ROOT): LoadedFeature[] {
  const dir = join(repoRoot, 'packages')
  if (!existsSync(dir)) return []
  return loadFeaturesFromDirs(
    readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => join(dir, entry.name)),
  )
}

function dshInstallDir(): string {
  const dir = process.env.DSH_INSTALL_DIR
  if (dir === undefined || dir === '') throw new Error('DSH_INSTALL_DIR is not set')
  return dir
}

function dshVersion(dir: string): string {
  return readJson<{ version?: string }>(join(dir, 'package.json')).version ?? ''
}

function assertInside(base: string, path: string): string {
  const full = resolve(base, path)
  const prefix = base.endsWith(sep) ? base : `${base}${sep}`
  if (!full.startsWith(prefix)) throw new Error(`path escapes target: ${path}`)
  return full
}

function targetFile(install: string, packageName: string, path: string): string {
  return assertInside(join(install, 'node_modules', packageName), path)
}

function baselineFile(stateFile: string, packageName: string, path: string): string {
  return join(dirname(stateFile), 'baseline', packageName, path)
}

function ensureBaseline(stateFile: string, install: string, edit: PatchEdit): Buffer {
  const backup = baselineFile(stateFile, edit.package, edit.path)
  if (existsSync(backup)) return readFileSync(backup)
  const target = targetFile(install, edit.package, edit.path)
  const exists = existsSync(target)
  if (edit.beforeSha256 === null) {
    if (exists) throw new Error(`expected no file at ${edit.package}/${edit.path}`)
  } else if (!exists || sha256(readFileSync(target)) !== edit.beforeSha256) {
    throw new Error(`baseline hash mismatch for ${edit.package}/${edit.path}`)
  }
  mkdirSync(dirname(backup), { recursive: true })
  writeFileSync(backup, exists ? readFileSync(target) : Buffer.alloc(0))
  return readFileSync(backup)
}

/** Compose the edits of the enabled features into one output buffer. */
export function composeEdits(base: Buffer, edits: PatchEdit[], readArtifact: (edit: PatchEdit) => Buffer): Buffer {
  const sorted = [...edits].sort((a, b) => a.start - b.start || a.end - b.end)
  let cursor = 0
  const chunks: Buffer[] = []
  for (const edit of sorted) {
    if (edit.start < cursor) {
      const previous = sorted[sorted.indexOf(edit) - 1]
      if (
        previous !== undefined &&
        previous.start === edit.start &&
        previous.end === edit.end &&
        previous.sha256 === edit.sha256
      )
        continue
      throw new Error(`overlapping edits at ${edit.package}/${edit.path}`)
    }
    if (edit.end > base.length) throw new Error(`edit range exceeds baseline for ${edit.path}`)
    chunks.push(base.subarray(cursor, edit.start), readArtifact(edit))
    cursor = edit.end
  }
  chunks.push(base.subarray(cursor))
  return Buffer.concat(chunks)
}

function editsForFile(features: LoadedFeature[], packageName: string, path: string): PatchEdit[] {
  return features.flatMap((feature) =>
    feature.edits.filter((edit) => edit.package === packageName && edit.path === path),
  )
}

function recompute(
  stateFile: string,
  install: string,
  repoRoot: string,
  all: LoadedFeature[],
  previous: string[],
  enabled: string[],
): void {
  const active = all.filter((feature) => enabled.includes(feature.id))
  const previousFeatures = all.filter((feature) => previous.includes(feature.id))
  const keys = new Set(
    [...active, ...previousFeatures].flatMap((feature) => feature.edits.map((edit) => `${edit.package}\0${edit.path}`)),
  )
  for (const key of keys) {
    const [packageName, path] = key.split('\0')
    const edits = editsForFile(active, packageName, path)
    const first = edits[0] ?? editsForFile(previousFeatures, packageName, path)[0]
    if (first === undefined) continue
    if (edits.some((edit) => edit.beforeSha256 !== first.beforeSha256))
      throw new Error(`features disagree about the baseline for ${packageName}/${path}`)
    const base = ensureBaseline(stateFile, install, first)
    const out =
      edits.length === 0
        ? base
        : composeEdits(base, edits, (edit) => {
            const owner = active.find((item) => item.edits.includes(edit))
            const featureDir = owner?.dir ?? join(repoRoot, 'packages', owner?.source ?? '')
            const content = readFileSync(join(featureDir, edit.artifact))
            if (sha256(content) !== edit.sha256) throw new Error(`artifact hash mismatch for ${edit.artifact}`)
            return content
          })
    const target = targetFile(install, packageName, path)
    mkdirSync(dirname(target), { recursive: true })
    const temp = `${target}.dsh-patch.tmp`
    writeFileSync(temp, out)
    renameSync(temp, target)
  }
}

export function enableFeature(
  featureId: string,
  options: { installDir?: string; state?: string; repoRoot?: string; features?: LoadedFeature[] } = {},
): void {
  const all = options.features ?? loadFeatures(options.repoRoot)
  const feature = all.find((item) => item.id === featureId)
  if (feature === undefined) throw new Error(`unknown feature: ${featureId}`)
  const stateFile = options.state ?? statePath()
  const state = readState(stateFile)
  if (state.enabled.includes(featureId)) return
  for (const conflict of feature.conflictsWith ?? [])
    if (state.enabled.includes(conflict)) throw new Error(`${featureId} conflicts with ${conflict}`)
  const install = options.installDir ?? dshInstallDir()
  if (dshVersion(install) !== feature.dsh) throw new Error(`${featureId}: DSH version mismatch`)
  const enabled = [...state.enabled, featureId]
  recompute(stateFile, install, options.repoRoot ?? ROOT, all, state.enabled, enabled)
  state.enabled = enabled
  writeState(state, stateFile)
}

export function disableFeature(
  featureId: string,
  options: { installDir?: string; state?: string; repoRoot?: string; features?: LoadedFeature[] } = {},
): void {
  const stateFile = options.state ?? statePath()
  const state = readState(stateFile)
  if (!state.enabled.includes(featureId)) throw new Error(`${featureId}: not enabled`)
  const install = options.installDir ?? dshInstallDir()
  const enabled = state.enabled.filter((id) => id !== featureId)
  const all = options.features ?? loadFeatures(options.repoRoot)
  recompute(stateFile, install, options.repoRoot ?? ROOT, all, state.enabled, enabled)
  state.enabled = enabled
  writeState(state, stateFile)
}

/** The feature list and enabled state the control plane renders. */
export function featureStatuses(features = loadFeatures()): { id: string; title?: string; enabled: boolean }[] {
  const state = readState()
  return features.map((feature) => ({
    id: feature.id,
    ...(feature.title === undefined ? {} : { title: feature.title }),
    enabled: state.enabled.includes(feature.id),
  }))
}

/** Print the DSH version and every feature switch. */
export function statusText(): string {
  const lines = ['dsh-patch-pack status']
  const install = process.env.DSH_INSTALL_DIR
  if (install === undefined) return `${lines.join('\n')}\nDSH_INSTALL_DIR is not set`
  lines.push(`dsh ${dshVersion(install)} at ${install}`)
  const state = readState()
  for (const feature of loadFeatures()) {
    lines.push(`  ${feature.id}  ${state.enabled.includes(feature.id) ? 'enabled' : 'disabled'}`)
  }
  return lines.join('\n')
}

if (process.argv[1] !== undefined && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const [command, featureId] = process.argv.slice(2)
  try {
    if (command === 'status') console.log(statusText())
    else if (command === 'enable' && featureId !== undefined) {
      enableFeature(featureId)
      console.log(`enabled ${featureId}`)
    } else if (command === 'disable' && featureId !== undefined) {
      disableFeature(featureId)
      console.log(`disabled ${featureId}`)
    } else {
      console.log('Usage: vpx tools/file-patch.ts <status|enable <feature-id>|disable <feature-id>>')
      process.exitCode = 1
    }
  } catch (error) {
    console.error(`file-patch: ${(error as Error).message}`)
    process.exitCode = 1
  }
}
