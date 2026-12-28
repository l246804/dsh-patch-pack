/**
 * Resolve release metadata from the root package version and the version tag.
 *
 * Run in a release workflow:
 *   vpx tools/release-meta.ts --github-output --check-tag
 *
 * Output keys: version, tag, prerelease, npm_tag.
 */
import { appendFileSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

interface Manifest {
  name: string
  version: string
}

function readManifest(path: string): Manifest {
  const manifest = JSON.parse(readFileSync(path, 'utf8')) as Manifest
  if (typeof manifest.version !== 'string' || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(manifest.version))
    throw new Error(`${path}: version must be semver`)
  return manifest
}

/** Map a semver prerelease suffix to the npm dist-tag; stable versions use latest. */
export function npmTagForVersion(version: string): string {
  const separator = version.indexOf('-')
  if (separator === -1) return 'latest'
  const preid = version
    .slice(separator + 1)
    .split('.')[0]
    .toLowerCase()
  if (!/^[a-z0-9][a-z0-9._-]*$/.test(preid)) throw new Error(`invalid prerelease suffix: ${version}`)
  return preid
}

export function prereleaseForVersion(version: string): boolean {
  return version.includes('-')
}

function main(): void {
  const args = process.argv.slice(2)
  const version = readManifest(join(root, 'package.json')).version
  const tag = `v${version}`
  const prerelease = prereleaseForVersion(version)
  const npmTag = npmTagForVersion(version)

  // Every publishable package must carry the root version.
  const dir = join(root, 'packages')
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const manifest = readManifest(join(dir, entry.name, 'package.json'))
    if (manifest.version !== version)
      throw new Error(`${manifest.name}: ${manifest.version} does not match root version ${version}`)
  }

  if (args.includes('--check-tag') && process.env.GITHUB_REF_NAME !== tag)
    throw new Error(`tag ${process.env.GITHUB_REF_NAME ?? '(none)'} does not match ${tag}`)

  const fields = { version, tag, prerelease: String(prerelease), npm_tag: npmTag }
  for (const [key, value] of Object.entries(fields)) console.log(`${key}=${value}`)
  if (args.includes('--github-output') && process.env.GITHUB_OUTPUT !== undefined) {
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      `${Object.entries(fields)
        .map(([key, value]) => `${key}=${value}`)
        .join('\n')}\n`,
    )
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
