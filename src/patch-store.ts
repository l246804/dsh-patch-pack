import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { PATCH_LIST } from './patch-list.generated.ts'
import type { LocalizedText, PatchEdit, PatchListEntry, PatchState } from './patch-types.ts'

/** One row of the plugin page patch list. */
export interface PatchStatus {
  id: string
  title: LocalizedText
  description: LocalizedText
  dsh: string
  targets: readonly string[]
  installed: boolean
  readOnlyReason?: 'asar'
}

export class PatchStoreError extends Error {
  readonly code: string
  constructor(code: string, message: string) {
    super(message)
    this.name = 'PatchStoreError'
    this.code = code
  }
}

/** Dependency-injection points for tests. */
export interface PatchStoreOptions {
  installDir?: string
  stateDir?: string
  patches?: readonly PatchListEntry[]
  readArtifact?: (patch: PatchListEntry, edit: PatchEdit) => Buffer
}

const require = createRequire(import.meta.url)

function sha256(value: Buffer | string): string {
  return createHash('sha256').update(value).digest('hex')
}

/** The default record directory: $DSH_HOME/dsh-patch-pack. */
export function defaultStateDir(): string {
  return join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), 'dsh-patch-pack')
}

function stateFile(stateDir: string): string {
  return join(stateDir, 'state.json')
}

/** Read $DSH_HOME/dsh-patch-pack/state.json. */
export function readPatchState(stateDir = defaultStateDir()): PatchState {
  const file = stateFile(stateDir)
  if (!existsSync(file)) return { installedPatches: [] }
  const raw: unknown = JSON.parse(readFileSync(file, 'utf8'))
  if (typeof raw !== 'object' || raw === null) throw new Error(`${file}: expected an object`)
  const installedPatches = (raw as { installedPatches?: unknown }).installedPatches
  if (!Array.isArray(installedPatches) || installedPatches.some((item) => typeof item !== 'string'))
    throw new Error(`${file}: installedPatches must be a string array`)
  return { installedPatches: [...new Set(installedPatches)] }
}

function writePatchState(stateDir: string, state: PatchState): void {
  mkdirSync(stateDir, { recursive: true })
  writeFileSync(stateFile(stateDir), `${JSON.stringify(state, null, 2)}\n`)
}

function assertInside(base: string, path: string): string {
  const full = resolve(base, path)
  const prefix = base.endsWith(sep) ? base : `${base}${sep}`
  if (!full.startsWith(prefix)) throw new Error(`path escapes target: ${path}`)
  return full
}

function readDshVersion(source: string): string | undefined {
  try {
    const raw: unknown = JSON.parse(readFileSync(join(source, 'package.json'), 'utf8'))
    if (typeof raw !== 'object' || raw === null) return undefined
    const version = (raw as { version?: unknown }).version
    return typeof version === 'string' ? version : undefined
  } catch {
    return undefined
  }
}

function resolveInstallDir(options: PatchStoreOptions): string {
  const dir = options.installDir ?? process.env.DSH_INSTALL_DIR
  if (dir === undefined || dir === '') throw new Error('DSH_INSTALL_DIR is not set')
  return dir
}

function isAsarPath(path: string): boolean {
  return path.split(sep).includes('app.asar')
}

function resolveOfficialPackageDir(installDir: string, packageName: string): string {
  const nested = join(installDir, 'node_modules', packageName)
  if (existsSync(join(nested, 'package.json'))) return nested
  const scopeDir = dirname(installDir)
  if (basename(scopeDir) === '@deepseek-ai' && packageName.startsWith('@deepseek-ai/')) {
    const hoisted = join(scopeDir, basename(packageName))
    if (existsSync(join(hoisted, 'package.json'))) return hoisted
  }
  return nested
}

function assertWritableInstall(installDir: string): void {
  if (isAsarPath(installDir)) {
    throw new PatchStoreError(
      'asar-read-only',
      `DSH installation ${installDir} is inside app.asar, which cannot be patched in place`,
    )
  }
}

function readArtifactFromPackage(patch: PatchListEntry, edit: PatchEdit): Buffer {
  const packageDir = dirname(require.resolve(`${patch.packageName}/package.json`))
  return readFileSync(assertInside(packageDir, edit.artifact))
}

function artifactReader(options: PatchStoreOptions): (patch: PatchListEntry, edit: PatchEdit) => Buffer {
  return options.readArtifact ?? readArtifactFromPackage
}

/** Compose the edits of the enabled patches into one output buffer. */
export function composeEdits(
  base: Buffer,
  edits: readonly PatchEdit[],
  readArtifact: (edit: PatchEdit) => Buffer,
): Buffer {
  const sorted = [...edits].sort((a, b) => a.start - b.start || a.end - b.end)
  const chunks: Buffer[] = []
  let cursor = 0
  for (let index = 0; index < sorted.length; index += 1) {
    const edit = sorted[index]
    if (edit.start < 0 || edit.end < edit.start || edit.end > base.length)
      throw new Error(`edit range out of bounds for ${edit.package}/${edit.path}`)
    if (edit.start < cursor) {
      const previous = sorted[index - 1]
      if (
        previous !== undefined &&
        previous.start === edit.start &&
        previous.end === edit.end &&
        previous.sha256 === edit.sha256
      )
        continue
      throw new Error(`overlapping edits for ${edit.package}/${edit.path}`)
    }
    chunks.push(base.subarray(cursor, edit.start), readArtifact(edit))
    cursor = edit.end
  }
  chunks.push(base.subarray(cursor))
  return Buffer.concat(chunks)
}

function baselineFile(stateDir: string, edit: PatchEdit): string {
  return assertInside(join(stateDir, 'baseline'), join(edit.package, edit.path))
}

function targetFile(installDir: string, edit: PatchEdit): string {
  return assertInside(resolveOfficialPackageDir(installDir, edit.package), edit.path)
}

function ensureBaseline(stateDir: string, installDir: string, edit: PatchEdit): Buffer {
  const backup = baselineFile(stateDir, edit)
  if (existsSync(backup)) {
    const bytes = readFileSync(backup)
    if (edit.beforeSha256 !== null && sha256(bytes) !== edit.beforeSha256)
      throw new Error(`baseline hash mismatch for ${edit.package}/${edit.path}`)
    return bytes
  }
  const target = targetFile(installDir, edit)
  if (edit.beforeSha256 === null) {
    if (existsSync(target)) throw new Error(`expected no file at ${edit.package}/${edit.path}`)
    mkdirSync(dirname(backup), { recursive: true })
    writeFileSync(backup, '')
    return Buffer.alloc(0)
  }
  if (!existsSync(target)) throw new Error(`missing baseline file ${edit.package}/${edit.path}`)
  const bytes = readFileSync(target)
  if (sha256(bytes) !== edit.beforeSha256) throw new Error(`baseline hash mismatch for ${edit.package}/${edit.path}`)
  mkdirSync(dirname(backup), { recursive: true })
  writeFileSync(backup, bytes)
  return bytes
}

function fileKey(edit: PatchEdit): string {
  return `${edit.package}\0${edit.path}`
}

function patchesById(patches: readonly PatchListEntry[]): Map<string, PatchListEntry> {
  return new Map(patches.map((patch) => [patch.id, patch]))
}

function editsFor(patch: PatchListEntry, key: string): PatchEdit[] {
  return patch.edits.filter((edit) => fileKey(edit) === key)
}

function applyState(previous: readonly string[], next: readonly string[], options: PatchStoreOptions): void {
  const patches = options.patches ?? PATCH_LIST
  const byId = patchesById(patches)
  for (const id of next) {
    if (!byId.has(id)) throw new Error(`unknown patch: ${id}`)
  }
  for (const id of next) {
    const patch = byId.get(id)
    if (patch === undefined) continue
    for (const conflict of patch.conflictsWith) {
      if (next.includes(conflict)) throw new Error(`${id} conflicts with ${conflict}`)
    }
  }

  const installDir = resolveInstallDir(options)
  const stateDir = options.stateDir ?? defaultStateDir()
  const version = readDshVersion(installDir)
  for (const id of next) {
    const patch = byId.get(id)
    if (patch !== undefined && patch.dsh !== version) throw new Error(`${id}: DSH version mismatch`)
  }

  const involved = [...new Set([...previous, ...next])]
    .map((id) => byId.get(id))
    .filter((patch): patch is PatchListEntry => patch !== undefined)
  assertWritableInstall(installDir)
  const keys = new Set(involved.flatMap((patch) => patch.edits.map(fileKey)))

  const writes: { path: string; bytes: Buffer | null }[] = []
  for (const key of keys) {
    const activeEdits = next.flatMap((id) => editsFor(byId.get(id) as PatchListEntry, key))
    const previousEdits = previous.flatMap((id) => editsFor(byId.get(id) as PatchListEntry, key))
    const reference = activeEdits[0] ?? previousEdits[0]
    if (reference === undefined) continue
    if (activeEdits.some((edit) => edit.beforeSha256 !== reference.beforeSha256))
      throw new Error(`patches disagree about the baseline for ${reference.package}/${reference.path}`)
    const base = ensureBaseline(stateDir, installDir, reference)
    const readArtifact = artifactReader(options)
    const bytes =
      activeEdits.length === 0
        ? reference.beforeSha256 === null
          ? null
          : base
        : composeEdits(base, activeEdits, (edit) => {
            const owner = involved.find((patch) => patch.edits.includes(edit))
            if (owner === undefined) throw new Error(`no patch owns edit in ${key.replace('\0', '/')}`)
            const content = readArtifact(owner, edit)
            if (sha256(content) !== edit.sha256) throw new Error(`artifact hash mismatch for ${edit.artifact}`)
            return content
          })
    writes.push({ path: targetFile(installDir, reference), bytes })
  }

  for (const write of writes) {
    if (write.bytes === null) {
      rmSync(write.path, { force: true })
      continue
    }
    mkdirSync(dirname(write.path), { recursive: true })
    const temp = `${write.path}.dsh-patch.tmp`
    writeFileSync(temp, write.bytes)
    renameSync(temp, write.path)
  }
  writePatchState(stateDir, { installedPatches: [...next] })
}

/** Install one patch and recompute every affected file from its original baseline. */
export function installPatch(id: string, options: PatchStoreOptions = {}): PatchStatus[] {
  const patches = options.patches ?? PATCH_LIST
  if (patchesById(patches).get(id) === undefined) throw new Error(`unknown patch: ${id}`)
  const stateDir = options.stateDir ?? defaultStateDir()
  const state = readPatchState(stateDir)
  if (!state.installedPatches.includes(id)) {
    applyState(state.installedPatches, [...state.installedPatches, id], options)
  }
  return patchStatuses(options)
}

/** Restore one patch and return its files to the original baseline. */
export function restorePatch(id: string, options: PatchStoreOptions = {}): PatchStatus[] {
  const patches = options.patches ?? PATCH_LIST
  if (patchesById(patches).get(id) === undefined) throw new Error(`unknown patch: ${id}`)
  const stateDir = options.stateDir ?? defaultStateDir()
  const state = readPatchState(stateDir)
  if (state.installedPatches.includes(id)) {
    applyState(
      state.installedPatches,
      state.installedPatches.filter((item) => item !== id),
      options,
    )
  }
  return patchStatuses(options)
}

/** Build the patch list the plugin page settings renders. */
export function patchStatuses(options: PatchStoreOptions = {}): PatchStatus[] {
  const state = readPatchState(options.stateDir ?? defaultStateDir())
  const installDir = options.installDir ?? (process.env.DSH_INSTALL_DIR || undefined)
  return (options.patches ?? PATCH_LIST).map((patch) => ({
    id: patch.id,
    title: patch.title,
    description: patch.description,
    dsh: patch.dsh,
    targets: patch.targets,
    installed: state.installedPatches.includes(patch.id),
    ...(installDir !== undefined && isAsarPath(installDir) ? { readOnlyReason: 'asar' as const } : {}),
  }))
}

/** One line per patch for the command line status command. */
export function statusText(options: PatchStoreOptions = {}): string {
  const lines = ['dsh-patch-pack status']
  const install = process.env.DSH_INSTALL_DIR
  lines.push(
    install === undefined ? 'DSH_INSTALL_DIR is not set' : `dsh ${readDshVersion(install) ?? 'unknown'} at ${install}`,
  )
  for (const status of patchStatuses(options)) {
    lines.push(`  ${status.id}  ${status.installed ? 'installed' : 'not installed'}`)
  }
  return lines.join('\n')
}
