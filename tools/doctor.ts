/**
 * Print the repository toolchain and the running DSH environment.
 * Run with: vpx tools/doctor.ts
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CATALOG } from '../src/catalog.ts'

interface Manifest {
  name?: string
  version?: string
  dsh?: { bundle?: { patch?: string } }
}

interface DshInstall {
  dir: string
  name?: string
  version?: string
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

function readJson(path: string): unknown {
  if (!existsSync(path)) return undefined
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as unknown
  } catch {
    return undefined
  }
}

function manifestAt(path: string): Manifest | undefined {
  const value = readJson(path)
  if (typeof value !== 'object' || value === null) return undefined
  const record = value as Record<string, unknown>
  return {
    name: typeof record.name === 'string' ? record.name : undefined,
    version: typeof record.version === 'string' ? record.version : undefined,
    ...(typeof (record.dsh as Manifest['dsh'] | undefined)?.bundle?.patch === 'string'
      ? { dsh: { bundle: { patch: (record.dsh as NonNullable<Manifest['dsh']>).bundle!.patch! } } }
      : {}),
  }
}

function findDshInstall(): DshInstall | undefined {
  const dir = process.env.DSH_INSTALL_DIR
  if (!dir) return undefined
  const manifest = manifestAt(join(dir, 'package.json'))
  return { dir, name: manifest?.name, version: manifest?.version }
}

function listPackages(): Manifest[] {
  const packagesDir = join(root, 'packages')
  if (!existsSync(packagesDir)) return []
  return readdirSync(packagesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => manifestAt(join(packagesDir, entry.name, 'package.json')))
    .filter((manifest): manifest is Manifest => manifest !== undefined)
}

const rootManifest = manifestAt(join(root, 'package.json'))
const requiredFiles = ['package.json', 'pnpm-workspace.yaml', 'vite.config.ts', 'tsconfig.json']
const missingFiles = requiredFiles.filter((file) => !existsSync(join(root, file)))
const packages = listPackages()
const dsh = findDshInstall()
const profile = process.env.DSH_PROFILE

console.log('dsh-patch-pack doctor')
console.log(`  repo        ${rootManifest?.name ?? '(unnamed)'}@${rootManifest?.version ?? '0.0.0'}`)
console.log(`  node        ${process.versions.node}`)
console.log(`  root files  ${missingFiles.length === 0 ? 'ok' : `missing ${missingFiles.join(', ')}`}`)
console.log(`  packages    ${packages.length}`)
for (const pkg of packages) {
  const patch = pkg.dsh?.bundle?.patch ?? '(none)'
  console.log(`    - ${pkg.name ?? '(unnamed)'}@${pkg.version ?? '0.0.0'}  patch: ${patch}`)
}
console.log(`  catalog     ${CATALOG.length} plugins (managed via pluginManager)`)
for (const entry of CATALOG) {
  console.log(`    - ${entry.packageName}`)
}

if (dsh === undefined) {
  console.log('  dsh         DSH_INSTALL_DIR is not set; run inside a DSH session to inspect the installation')
} else {
  const where = profile ? ` (profile: ${profile})` : ''
  console.log(`  dsh         ${dsh.name ?? '(unknown)'}@${dsh.version ?? 'unknown'}${where}`)
  console.log(`              ${dsh.dir}`)
}

if (missingFiles.length > 0) process.exitCode = 1
