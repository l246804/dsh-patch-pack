/** Check and pack the publishable packages for a release.
 *
 * Run with:
 *   vpx tools/release.ts check
 *   vpx tools/release.ts plan
 *   vpx tools/release.ts pack
 *   vpx tools/release.ts version <next-version>
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildPatchList } from './patch-list.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const packagesDir = join(root, 'packages')
const releaseDir = join(root, 'dist', 'release')

interface Manifest {
  name: string
  version: string
  license?: string
  private?: boolean
  files?: string[]
  scripts?: Record<string, string>
  publishConfig?: { access?: string }
  repository?: { type?: string; url?: string; directory?: string }
  dependencies?: Record<string, string>
  engines?: { dsh?: string }
  dsh?: { bundle?: { patch?: string } }
}

function readManifests(): { dir: string; manifest: Manifest }[] {
  return readdirSync(packagesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => ({
      dir: join(packagesDir, entry.name),
      manifest: JSON.parse(readFileSync(join(packagesDir, entry.name, 'package.json'), 'utf8')) as Manifest,
    }))
    .sort((a, b) => a.manifest.name.localeCompare(b.manifest.name))
}

function check(): string[] {
  const issues: string[] = []
  const entries = readManifests()
  const names = new Set<string>()
  const versions = new Set<string>()
  for (const { dir, manifest } of entries) {
    if (manifest.name !== 'dsh-patch-pack' && !manifest.name.startsWith('@dsh-patch-pack/'))
      issues.push(`${manifest.name}: wrong package scope`)
    if (names.has(manifest.name)) issues.push(`${manifest.name}: duplicate package name`)
    names.add(manifest.name)
    versions.add(manifest.version)
    if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(manifest.version))
      issues.push(`${manifest.name}: no semver version`)
    if (manifest.license !== 'MIT') issues.push(`${manifest.name}: missing MIT license`)
    if (manifest.private === true) issues.push(`${manifest.name}: private package cannot be published`)
    if (manifest.publishConfig?.access !== 'public')
      issues.push(`${manifest.name}: publishConfig.access must be public`)
    if (manifest.repository?.type !== 'git' || manifest.repository.url === undefined)
      issues.push(`${manifest.name}: missing repository`)
    if (!manifest.files?.includes('lib') || !manifest.files.includes('package.json'))
      issues.push(`${manifest.name}: files must include lib and package.json`)
    for (const script of ['build', 'test'])
      if (manifest.scripts?.[script] === undefined) issues.push(`${manifest.name}: missing ${script} script`)
    if (manifest.engines?.dsh === undefined) issues.push(`${manifest.name}: missing engines.dsh`)
    if (manifest.name === 'dsh-patch-pack') {
      if (manifest.dsh?.bundle?.patch === undefined || !existsSync(join(dir, manifest.dsh.bundle.patch)))
        issues.push(`${manifest.name}: main package needs dsh.bundle.patch`)
    } else if (!manifest.files?.includes('patch.json')) {
      issues.push(`${manifest.name}: files must include patch.json`)
    }
  }
  if (versions.size > 1) issues.push(`all packages must share one version: ${[...versions].join(', ')}`)
  const main = entries.find((entry) => entry.manifest.name === 'dsh-patch-pack')
  if (main !== undefined) {
    for (const { manifest } of entries) {
      if (manifest.name === 'dsh-patch-pack') continue
      if (main.manifest.dependencies?.[manifest.name] === undefined)
        issues.push(`${manifest.name}: missing from dsh-patch-pack dependencies`)
    }
  }
  try {
    if (buildPatchList().length === 0) issues.push('no patches found')
  } catch (error) {
    issues.push(`patch manifests: ${(error as Error).message}`)
  }
  return issues
}

const [command, value] = process.argv.slice(2)
if (command === 'check') {
  const issues = check()
  if (issues.length > 0) {
    for (const issue of issues) console.error(`release: ${issue}`)
    process.exitCode = 1
  } else console.log(`release: ${readManifests().length} packages valid`)
} else if (command === 'plan') {
  for (const { manifest } of readManifests()) console.log(`${manifest.name}@${manifest.version}`)
  console.log(`release plan: ${readManifests().length} packages`)
} else if (command === 'pack') {
  const issues = check()
  if (issues.length > 0) {
    for (const issue of issues) console.error(`release: ${issue}`)
    process.exitCode = 1
  } else {
    const build = spawnSync('vp', ['run', '-r', 'build'], { cwd: root, stdio: 'inherit' })
    if (build.status !== 0) process.exit(build.status ?? 1)
    mkdirSync(releaseDir, { recursive: true })
    for (const { dir, manifest } of readManifests()) {
      const result = spawnSync('pnpm', ['pack', '--pack-destination', releaseDir], { cwd: dir, stdio: 'inherit' })
      if (result.status !== 0) process.exit(result.status ?? 1)
      console.log(`packed ${manifest.name}@${manifest.version}`)
    }
  }
} else if (command === 'version' && value !== undefined) {
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(value)) {
    console.error('release: version must be semver')
    process.exitCode = 1
  } else {
    for (const { dir, manifest } of readManifests()) {
      manifest.version = value
      writeFileSync(join(dir, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`)
      console.log(`${manifest.name}@${value}`)
    }
  }
} else {
  console.log('Usage: vpx tools/release.ts <check|plan|pack|version <version>>')
  process.exitCode = 1
}
