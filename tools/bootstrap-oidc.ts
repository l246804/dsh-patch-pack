/**
 * Register new packages on npm and attach GitHub Actions trusted publishing (OIDC).
 *
 * npm only stores trusted publisher settings on a package that already exists on
 * the registry. For each workspace package that does not exist on npm yet, this
 * script publishes a minimal `0.0.0-bootstrap` placeholder under the `bootstrap`
 * dist-tag (never `latest`, never modifying workspace versions), then runs
 * `npm trust github` for `.github/workflows/release.yml` and restricts publishing
 * to OIDC (`npm access set mfa=publish`).
 *
 * Packages that already exist on npm are skipped. 2FA challenges are answered by
 * opening the printed npmjs.com link in a browser; the script polls for the one-time
 * password and retries the failed command automatically.
 *
 * Run with:
 *   vp run release:bootstrap
 */
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { spawnSync as nodeSpawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const REGISTRY = 'https://registry.npmjs.org'
const REPOSITORY = 'l246804/dsh-patch-pack'
const WORKFLOW = 'release.yml'
const PLACEHOLDER_VERSION = '0.0.0-bootstrap'
const PLACEHOLDER_TAG = 'bootstrap'

interface Manifest {
  name: string
  description?: string
  license?: string
  private?: boolean
  repository?: { type: string; url: string; directory?: string }
}

interface PackageEntry {
  dir: string
  manifest: Manifest
}

export function collectPackages(root = ROOT): PackageEntry[] {
  const read = (dir: string): PackageEntry | undefined => {
    const manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as Manifest
    return manifest.private === true ? undefined : { dir, manifest }
  }
  const entries: PackageEntry[] = []
  const main = read(root)
  if (main !== undefined) entries.push(main)
  for (const entry of readdirSync(join(root, 'packages'), { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const item = read(join(root, 'packages', entry.name))
    if (item !== undefined) entries.push(item)
  }
  return entries.sort((a, b) => a.manifest.name.localeCompare(b.manifest.name))
}

/** Check whether a package name exists on the npm registry. */
export async function packageExistsOnNpm(name: string, fetchImpl = fetch): Promise<boolean> {
  const url = `${REGISTRY}/${name.replace('/', '%2f')}`
  const response = await fetchImpl(url, { method: 'HEAD', headers: { accept: 'application/json' } })
  if (response.status === 200) return true
  if (response.status === 404) return false
  throw new Error(`registry check for ${name} failed with HTTP ${response.status}`)
}

export interface CommandResult {
  status: number
  stdout: string
  stderr: string
}

export interface NpmRunnerOptions {
  cwd?: string
  sleep?: (ms: number) => Promise<void>
  fetchImpl?: typeof fetch
  log?: (line: string) => void
}

/** Run npm non-interactively and answer EOTP browser challenges via doneUrl polling. */
export async function runNpm(args: string[], options: NpmRunnerOptions = {}): Promise<CommandResult> {
  const sleep = options.sleep ?? ((ms: number) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms)))
  const fetchImpl = options.fetchImpl ?? fetch
  const log = options.log ?? ((line: string) => process.stderr.write(`${line}\n`))
  const cacheDir = mkdtempSync(join(tmpdir(), 'dsh-patch-pack-npm-cache-'))
  const runOnce = (extra: string[]): CommandResult => {
    // Keep flags after positionals and use `--key=value`: npm's nopt parser rejects
    // positionals that follow space-separated flags in strict commands like `trust`.
    // Pass `--json` so EOTP prints unredacted authUrl/doneUrl in JSON (text output masks them as `***`).
    const flags = [`--registry=${REGISTRY}`, `--cache=${cacheDir}`, '--json', ...extra]
    const result = nodeSpawnSync('npm', [...args, ...flags], {
      encoding: 'utf8',
      ...(options.cwd ? { cwd: options.cwd } : {}),
      env: { ...process.env, npm_config_yes: 'true' },
    })
    return { status: result.status ?? 1, stdout: result.stdout ?? '', stderr: result.stderr ?? '' }
  }

  const pollDoneUrl = async (doneUrl: string): Promise<string> => {
    // Resolve npm-registry-fetch from the running `npm` executable's real location
    // (vp shims do not live inside lib/node_modules/npm).
    const whichNpm = nodeSpawnSync('which', ['npm'], { encoding: 'utf8' }).stdout.trim()
    const realNpm = realpathSync(whichNpm)
    const npmFetch = createRequire(realNpm)('npm-registry-fetch') as (
      url: string,
      opts: Record<string, unknown>,
    ) => Promise<{ status: number; json: () => Promise<unknown> }>
    for (let attempt = 0; attempt < 300; attempt += 1) {
      await sleep(2000)
      try {
        const res = await npmFetch(doneUrl, { registry: REGISTRY })
        if (res.status === 200) {
          const body = (await res.json()) as { token?: string }
          if (typeof body.token === 'string') return body.token
        }
      } catch (error) {
        const statusCode = (error as { statusCode?: number }).statusCode
        if (statusCode === 202) continue
        throw error
      }
    }
    throw new Error('2FA confirmation timed out')
  }

  try {
    let result = runOnce([])
    if (result.status === 0 || !result.stderr.includes('EOTP')) return result
    let authUrl: string | undefined
    let doneUrl: string | undefined
    for (const candidate of [result.stdout, result.stderr]) {
      const start = candidate.indexOf('{')
      if (start === -1) continue
      try {
        const parsed = JSON.parse(candidate.slice(start)) as { error?: { authUrl?: string; doneUrl?: string } }
        if (parsed.error?.authUrl && parsed.error.doneUrl) {
          authUrl = parsed.error.authUrl
          doneUrl = parsed.error.doneUrl
          break
        }
      } catch {
        // Not a JSON object in this stream.
      }
    }
    if (authUrl === undefined || doneUrl === undefined) return result

    log('')
    log(`[2FA required] Open this link in your browser and confirm:\n  ${authUrl}\nWaiting for confirmation...`)
    const token = await pollDoneUrl(doneUrl)
    log('2FA confirmed, retrying command...')
    result = runOnce([`--otp=${token}`])
    return result
    throw new Error('2FA confirmation timed out')
  } finally {
    rmSync(cacheDir, { recursive: true, force: true })
  }
}

async function waitUntilRegistered(name: string, fetchImpl = fetch): Promise<void> {
  // npm's first publish of a brand-new package name may create an automatic
  // `0.0.0-stage` placeholder rather than the exact placeholder version, so only
  // wait until the package itself exists on the registry.
  for (let attempt = 0; attempt < 30; attempt += 1) {
    if (await packageExistsOnNpm(name, fetchImpl)) return
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 2000))
  }
  throw new Error(`${name} did not become available on npm within 60s`)
}

export function placeholderManifest(entry: PackageEntry): Record<string, unknown> {
  return {
    name: entry.manifest.name,
    version: PLACEHOLDER_VERSION,
    description: `Temporary OIDC bootstrap placeholder for ${entry.manifest.name}`,
    license: entry.manifest.license ?? 'MIT',
    ...(entry.manifest.repository ? { repository: entry.manifest.repository } : {}),
    publishConfig: { access: 'public' },
  }
}

async function hasOidcTrust(name: string, options: NpmRunnerOptions): Promise<boolean> {
  const list = await runNpm(['trust', 'list', name], options)
  if (list.status !== 0) return false
  return list.stdout.includes('github') && list.stdout.includes(REPOSITORY)
}

export async function bootstrapNewPackages(root = ROOT, options: NpmRunnerOptions = {}): Promise<string[]> {
  const log = options.log ?? ((line: string) => process.stderr.write(`${line}\n`))
  const packages = collectPackages(root)
  const todo: { entry: PackageEntry; needsPublish: boolean }[] = []
  for (const entry of packages) {
    const exists = await packageExistsOnNpm(entry.manifest.name, options.fetchImpl)
    const trusted = exists && (await hasOidcTrust(entry.manifest.name, options))
    if (trusted) {
      log(`skip ${entry.manifest.name}: already on npm with OIDC configured`)
    } else {
      todo.push({ entry, needsPublish: !exists })
    }
  }
  if (todo.length === 0) {
    log('All workspace packages already have OIDC configured.')
    return []
  }

  const workDir = mkdtempSync(join(tmpdir(), 'dsh-patch-pack-bootstrap-'))
  const bootstrapped: string[] = []
  try {
    for (const { entry, needsPublish } of todo) {
      if (needsPublish) {
        const pkgDir = join(workDir, entry.manifest.name.replace('/', '-'))
        mkdirSync(pkgDir, { recursive: true })
        writeFileSync(join(pkgDir, 'package.json'), `${JSON.stringify(placeholderManifest(entry), null, 2)}\n`)
        writeFileSync(
          join(pkgDir, 'README.md'),
          `# ${entry.manifest.name}\n\nTemporary placeholder used once to enable OIDC trusted publishing. Install a real release version instead.\n`,
        )

        log(`registering package ${entry.manifest.name} on npm (initial placeholder publish)...`)
        const pub = await runNpm(['publish', '--access=public', `--tag=${PLACEHOLDER_TAG}`], {
          ...options,
          cwd: pkgDir,
        })
        if (pub.status !== 0) {
          throw new Error(`npm publish failed for ${entry.manifest.name}:\n${pub.stderr || pub.stdout}`)
        }
        await waitUntilRegistered(entry.manifest.name, options.fetchImpl)
      }

      log(`attaching OIDC trusted publisher to ${entry.manifest.name}...`)
      const trust = await runNpm(
        [
          'trust',
          'github',
          entry.manifest.name,
          `--file=${WORKFLOW}`,
          `--repo=${REPOSITORY}`,
          '--allow-publish',
          '--allow-stage-publish',
          '--yes=true',
        ],
        options,
      )
      if (trust.status !== 0) {
        throw new Error(`npm trust failed for ${entry.manifest.name}:\n${trust.stderr || trust.stdout}`)
      }

      const mfa = await runNpm(['access', 'set', 'mfa=publish', entry.manifest.name], options)
      if (mfa.status !== 0) {
        log(`warning: could not set mfa=publish on ${entry.manifest.name} (OIDC is already configured)`)
      }
      if (needsPublish) {
        await runNpm(
          [
            'deprecate',
            `${entry.manifest.name}@${PLACEHOLDER_VERSION}`,
            'OIDC bootstrap placeholder. Install a release version instead.',
          ],
          options,
        )
      }
      bootstrapped.push(entry.manifest.name)
      log(`ready ${entry.manifest.name}`)
    }
  } finally {
    rmSync(workDir, { recursive: true, force: true })
  }
  return bootstrapped
}

const invokedDirectly = process.argv[1] !== undefined && import.meta.url === new URL(`file://${process.argv[1]}`).href
if (invokedDirectly) {
  bootstrapNewPackages()
    .then((names) => {
      if (names.length > 0) {
        process.stdout.write(`\nBootstrapped OIDC for: ${names.join(', ')}\n`)
        process.stdout.write(
          'Next: run `vp run release` to choose or enter the release version (for example 0.1.0-beta.1).\n',
        )
      }
    })
    .catch((error: unknown) => {
      process.stderr.write(`bootstrap-oidc: ${(error as Error).message}\n`)
      process.exitCode = 1
    })
}
