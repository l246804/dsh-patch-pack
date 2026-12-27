/** Check, bump, pack and publish the release.
 *
 * Run with:
 *   vpx tools/release.ts check
 *   vpx tools/release.ts verify [--publish] [--skip-tag-check]
 *   vpx tools/release.ts plan
 *   vpx tools/release.ts bump <major|minor|patch|x.y.z> [--dry-run]
 *   vpx tools/release.ts pack
 *   vpx tools/release.ts publish --from <directory> [--dist-tag <tag>] [--dry-run]
 */
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildPatchList } from './patch-list.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const packagesDir = join(root, 'packages')
const releaseDir = join(root, 'dist', 'release')
const TAG_PREFIX = 'v'
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/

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

interface PackageEntry {
  dir: string
  manifest: Manifest
}

function readManifests(): PackageEntry[] {
  return readdirSync(packagesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => ({
      dir: join(packagesDir, entry.name),
      manifest: JSON.parse(readFileSync(join(packagesDir, entry.name, 'package.json'), 'utf8')) as Manifest,
    }))
    .sort((a, b) => a.manifest.name.localeCompare(b.manifest.name))
}

function readRootManifest(): Manifest {
  return JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as Manifest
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
    if (!SEMVER.test(manifest.version)) issues.push(`${manifest.name}: no semver version`)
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
  if (versions.size === 1 && readRootManifest().version !== [...versions][0])
    issues.push(`root package.json version must match the shared package version: ${readRootManifest().version}`)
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

function sharedVersion(): string {
  const versions = [...new Set(readManifests().map((entry) => entry.manifest.version))]
  if (versions.length !== 1) throw new Error(`all packages must share one version: ${versions.join(', ')}`)
  return versions[0]
}

function nextSharedVersion(current: string, request: string): string {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-[0-9A-Za-z.-]+)?$/.exec(current)
  if (match === null) throw new Error(`cannot read release numbers from ${current}`)
  if (request === 'major') return `${Number(match[1]) + 1}.0.0`
  if (request === 'minor') return `${match[1]}.${Number(match[2]) + 1}.0`
  if (request === 'patch') return `${match[1]}.${match[2]}.${Number(match[3]) + 1}`
  if (!SEMVER.test(request)) throw new Error(`release: version must be major, minor, patch, or x.y.z, got ${request}`)
  return request
}

function writeVersion(path: string, from: string, to: string): void {
  const text = readFileSync(path, 'utf8')
  const needle = `"version": "${from}"`
  if (!text.includes(needle)) throw new Error(`${path}: cannot locate ${needle}`)
  writeFileSync(path, text.replace(needle, `"version": "${to}"`))
}

function distTagForVersion(version: string): string | undefined {
  const separator = version.indexOf('-')
  if (separator === -1) return undefined
  const [channel] = version.slice(separator + 1).split('.')
  if (channel === 'alpha' || channel === 'canary') return channel
  return 'next'
}

function isDistTag(value: string): boolean {
  return value !== '' && !value.startsWith('-') && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value)
}

function run(command: string, args: string[], options: { cwd?: string; env?: NodeJS.ProcessEnv } = {}): void {
  const result = spawnSync(command, args, { cwd: options.cwd ?? root, stdio: 'inherit', env: options.env })
  if (result.status !== 0)
    throw new Error(`${command} ${args.join(' ')} failed with exit code ${String(result.status)}`)
}

function fail(issues: string[]): void {
  for (const issue of issues) console.error(`release: ${issue}`)
  process.exitCode = 1
}

function verifyTag(version: string, ref: string): void {
  const prefix = 'refs/tags/'
  if (!ref.startsWith(prefix))
    throw new Error(`publishing requires running from a ${TAG_PREFIX}* tag, got ${ref || '(no ref)'}`)
  const tag = ref.slice(prefix.length)
  if (!tag.startsWith(TAG_PREFIX))
    throw new Error(`tag ${tag} does not belong to this release family (expected ${TAG_PREFIX}*)`)
  const expected = `${TAG_PREFIX}${version}`
  if (tag !== expected) throw new Error(`tag ${tag} names no version this release carries; expected ${expected}`)
}

function verifyCommand(flags: string[]): void {
  const issues = check()
  if (issues.length > 0) return fail(issues)
  const version = sharedVersion()
  console.log(`release: verify ${readManifests().length} packages at ${version}`)

  const publishing = process.env.RELEASE_PUBLISH === 'true' || flags.includes('--publish')
  if (!publishing) return
  if (flags.includes('--skip-tag-check')) {
    console.warn(`release: WARNING tag validation explicitly skipped for ref ${process.env.GITHUB_REF ?? '(no ref)'}`)
    return
  }
  verifyTag(version, process.env.GITHUB_REF ?? '')
  console.log('release: publish gates passed')
}

function bumpCommand(request: string | undefined, dryRun: boolean): void {
  if (request === undefined) throw new Error('usage: vpx tools/release.ts bump <major|minor|patch|x.y.z>')
  const issues = check()
  if (issues.length > 0) return fail(issues)
  if (readManifests().some((entry) => entry.manifest.private === true))
    throw new Error('publishable manifests must not be private')
  const current = sharedVersion()
  const next = nextSharedVersion(current, request)
  if (next === current) throw new Error(`version is already ${current}`)
  const files = [join(root, 'package.json'), ...readManifests().map((entry) => join(entry.dir, 'package.json'))]
  console.log(`release bump: ${current} -> ${next}`)
  for (const file of files) console.log(`  ${file.slice(root.length + 1)}: ${current} -> ${next}`)
  if (dryRun) {
    console.log('release bump: dry run, nothing written')
    return
  }
  for (const file of files) writeVersion(file, current, next)
  run('pnpm', ['install', '--lockfile-only'])
  run('git', ['add', 'pnpm-lock.yaml', ...files])
  run('git', ['commit', '-m', `release: ${next}`])
  console.log(
    `release bump: committed. After this merges to main, tag it:\n  git tag ${TAG_PREFIX}${next} <merge commit> && git push origin ${TAG_PREFIX}${next}`,
  )
}

function publishOrder(entries: readonly PackageEntry[]): PackageEntry[] {
  const byName = new Map(entries.map((entry) => [entry.manifest.name, entry]))
  const ordered: PackageEntry[] = []
  const seen = new Set<string>()
  const visit = (entry: PackageEntry): void => {
    if (seen.has(entry.manifest.name)) return
    seen.add(entry.manifest.name)
    for (const dependency of Object.keys(entry.manifest.dependencies ?? {})) {
      const child = byName.get(dependency)
      if (child !== undefined) visit(child)
    }
    ordered.push(entry)
  }
  for (const entry of [...entries].sort((a, b) => a.manifest.name.localeCompare(b.manifest.name))) visit(entry)
  return ordered
}

function tarballName(name: string, version: string): string {
  return `${name.replace(/^@/, '').replaceAll('/', '-')}-${version}.tgz`
}

function integrityOf(path: string): string {
  return `sha512-${createHash('sha512').update(readFileSync(path)).digest('base64')}`
}

function registryIntegrity(name: string, version: string): string | null {
  const result = spawnSync('npm', ['view', `${name}@${version}`, 'dist.integrity', '--json'], {
    cwd: join(packagesDir, 'dsh-patch-pack'),
    encoding: 'utf8',
  })
  if (result.status !== 0) {
    const output = `${result.stdout}${result.stderr}`
    if (output.includes('E404') || output.includes('404 Not Found')) return null
    throw new Error(`npm view ${name}@${version} failed:\n${output}`)
  }
  const parsed: unknown = JSON.parse(result.stdout.trim())
  if (typeof parsed !== 'string' || parsed === '') throw new Error(`no dist.integrity for ${name}@${version}`)
  return parsed
}

function publishCommand(options: { from?: string; distTag?: string; dryRun: boolean }): void {
  const issues = check()
  if (issues.length > 0) return fail(issues)
  const directory = resolve(root, options.from ?? 'dist/release')
  const entries = publishOrder(readManifests())
  if (options.distTag !== undefined && !isDistTag(options.distTag))
    throw new Error(`invalid npm dist-tag: ${options.distTag}`)
  for (const { manifest } of entries) {
    const tarball = join(directory, tarballName(manifest.name, manifest.version))
    if (!existsSync(tarball)) throw new Error(`missing tarball ${tarball}`)
    const tag = options.distTag ?? distTagForVersion(manifest.version)
    console.log(`release publish: ${manifest.name}@${manifest.version}${tag === undefined ? '' : ` --tag ${tag}`}`)
    if (options.dryRun) continue
    const existing = registryIntegrity(manifest.name, manifest.version)
    if (existing !== null) {
      if (existing !== integrityOf(tarball))
        throw new Error(`${manifest.name}@${manifest.version} is already published with different content`)
      console.log(`release publish: ${manifest.name}@${manifest.version} already published, skipping`)
      continue
    }
    const args = ['publish', tarball, ...(tag === undefined ? [] : ['--tag', tag]), '--provenance']
    run('npm', args, { cwd: join(packagesDir, 'dsh-patch-pack') })
  }
  if (options.dryRun) console.log('release publish: dry run, nothing uploaded')
}

function main(): void {
  const [command, ...rest] = process.argv.slice(2)
  const dryRun = rest.includes('--dry-run')
  if (command === 'check') {
    const issues = check()
    if (issues.length > 0) fail(issues)
    else console.log(`release: ${readManifests().length} packages valid`)
  } else if (command === 'verify') {
    verifyCommand(rest)
  } else if (command === 'plan') {
    for (const { manifest } of readManifests()) console.log(`${manifest.name}@${manifest.version}`)
    console.log(`release plan: ${readManifests().length} packages`)
  } else if (command === 'pack') {
    const issues = check()
    if (issues.length > 0) fail(issues)
    else {
      run('vp', ['run', '-r', 'build'])
      mkdirSync(releaseDir, { recursive: true })
      for (const { dir, manifest } of readManifests()) {
        run('pnpm', ['pack', '--pack-destination', releaseDir], { cwd: dir })
        console.log(`packed ${manifest.name}@${manifest.version}`)
      }
    }
  } else if (command === 'bump') {
    bumpCommand(
      rest.find((value) => !value.startsWith('--')),
      dryRun,
    )
  } else if (command === 'publish') {
    const fromIndex = rest.indexOf('--from')
    const tagIndex = rest.indexOf('--dist-tag')
    publishCommand({
      from: fromIndex === -1 ? undefined : rest[fromIndex + 1],
      distTag: tagIndex === -1 ? undefined : rest[tagIndex + 1],
      dryRun,
    })
  } else if (command === 'version' && rest[0] !== undefined) {
    if (!SEMVER.test(rest[0])) fail(['version must be semver'])
    else {
      const current = sharedVersion()
      for (const file of [
        join(root, 'package.json'),
        ...readManifests().map((entry) => join(entry.dir, 'package.json')),
      ])
        writeVersion(file, current, rest[0])
      console.log(`release: version ${current} -> ${rest[0]}`)
    }
  } else {
    console.log('Usage: vpx tools/release.ts <check|verify|plan|bump|pack|publish|version>')
    process.exitCode = 1
  }
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    main()
  } catch (error) {
    console.error(`release: ${(error as Error).message}`)
    process.exitCode = 1
  }
}

export { distTagForVersion, nextSharedVersion }
