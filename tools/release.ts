/** Check and pack the publishable packages for a release.
 *
 * Run with:
 *   vpx tools/release.ts check
 *   vpx tools/release.ts plan
 *   vpx tools/release.ts pack
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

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
  const patchPackages = readdirSync(packagesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => ({
      dir: join(packagesDir, entry.name),
      manifest: JSON.parse(readFileSync(join(packagesDir, entry.name, 'package.json'), 'utf8')) as Manifest,
    }))
  const mainManifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as Manifest
  return [{ dir: root, manifest: mainManifest }, ...patchPackages].sort((a, b) =>
    a.manifest.name.localeCompare(b.manifest.name),
  )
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
    const patchPath = manifest.dsh?.bundle?.patch
    if (patchPath === undefined || !existsSync(join(dir, patchPath))) {
      issues.push(`${manifest.name}: needs an existing dsh.bundle.patch file`)
    } else {
      const patchFileName = patchPath.replace(/^\.\//, '')
      if (!manifest.files?.includes(patchFileName)) issues.push(`${manifest.name}: files must include ${patchFileName}`)
    }
    if (!manifest.files?.includes('locale')) issues.push(`${manifest.name}: files must include locale`)
    if ((manifest.dsh as Record<string, unknown> | undefined)?.patchPack !== undefined) {
      issues.push(`${manifest.name}: must not declare custom dsh.patchPack metadata`)
    }
    for (const legacy of ['patch.json', 'upstream.json']) {
      if (manifest.files?.includes(legacy)) issues.push(`${manifest.name}: files must not include ${legacy}`)
    }
  }
  if (versions.size > 1) issues.push(`all packages must share one version: ${[...versions].join(', ')}`)
  if (
    versions.size === 1 &&
    (JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as Manifest).version !== [...versions][0]
  )
    issues.push('root package.json version must match the shared package version')
  return issues
}

const [command] = process.argv.slice(2)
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
    rmSync(releaseDir, { recursive: true, force: true })
    mkdirSync(releaseDir, { recursive: true })
    for (const { dir, manifest } of readManifests()) {
      const result = spawnSync('pnpm', ['pack', '--pack-destination', releaseDir], { cwd: dir, stdio: 'inherit' })
      if (result.status !== 0) process.exit(result.status ?? 1)
      console.log(`packed ${manifest.name}@${manifest.version}`)
    }
  }
} else {
  console.log('Usage: vpx tools/release.ts <check|plan|pack>')
  process.exitCode = 1
}
