/**
 * Register new packages on npm and attach GitHub Actions trusted publishing (OIDC).
 *
 * npm only stores trusted publisher settings on a package that already exists on
 * the registry, and it does not support scope-level trusted publishers. For each
 * workspace package that is missing on npm, this script publishes a minimal
 * `0.0.0-bootstrap` placeholder under the `bootstrap` dist-tag (never `latest`,
 * never modifying workspace versions). For any package without this repository's
 * `release.yml` trusted publisher, it grants OIDC publishing and sets `mfa=publish`
 * so only OIDC can publish.
 *
 * 2FA uses npm's browser flow: the script prints the unredacted authUrl and polls
 * doneUrl with npm-registry-fetch (`cache: false`) until a one-time password is
 * issued, then retries the failed request automatically.
 *
 * Run with:
 *   vp run release:bootstrap
 */
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const REGISTRY = 'https://registry.npmjs.org'
const REPOSITORY = 'l246804/dsh-patch-pack'
const WORKFLOW = 'release.yml'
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

export async function packageExistsOnNpm(name: string, fetchImpl = fetch): Promise<boolean> {
  const url = `${REGISTRY}/${name.replace('/', '%2f')}`
  const response = await fetchImpl(url, { method: 'HEAD', headers: { accept: 'application/json' } })
  if (response.status === 200) return true
  if (response.status === 404) return false
  throw new Error(`registry check for ${name} failed with HTTP ${response.status}`)
}

export function placeholderManifest(entry: PackageEntry, version: string): Record<string, unknown> {
  return {
    name: entry.manifest.name,
    version,
    description: `Temporary OIDC bootstrap placeholder for ${entry.manifest.name}`,
    license: entry.manifest.license ?? 'MIT',
    ...(entry.manifest.repository ? { repository: entry.manifest.repository } : {}),
    publishConfig: { access: 'public' },
  }
}

type FlatOptions = Record<string, unknown> & {
  otp?: string
  cache?: string | false
  registry?: string
  authType?: string
}

interface NpmApi {
  flatOptions: FlatOptions
  fetch: (
    url: string,
    opts: FlatOptions & { method?: string; body?: unknown },
  ) => Promise<{ status: number; json: () => Promise<unknown> }>
  fetchJson: (
    url: string,
    opts: FlatOptions & { method?: string; body?: unknown; query?: Record<string, string> },
  ) => Promise<unknown>
  setMfa: (pkg: string, level: string, opts: FlatOptions) => Promise<unknown>
}

async function loadNpmApi(cacheDir: string): Promise<NpmApi> {
  const whichNpm = spawnSync('which', ['npm'], { encoding: 'utf8' }).stdout.trim()
  const realNpm = realpathSync(whichNpm)
  const npmRoot = realNpm.slice(0, realNpm.lastIndexOf('/lib/node_modules/npm/') + '/lib/node_modules/npm'.length)
  const req = createRequire(join(npmRoot, 'package.json'))
  const Npm = req('./lib/npm.js') as new (opts: Record<string, unknown>) => {
    load: () => Promise<void>
    flatOptions: FlatOptions
  }
  const npm = new Npm({ cache: cacheDir, registry: REGISTRY })
  await npm.load()
  const npmFetch = req('npm-registry-fetch') as NpmApi['fetch'] & { json: NpmApi['fetchJson'] }
  const libaccess = req('libnpmaccess') as { setMfa: NpmApi['setMfa'] }
  return {
    flatOptions: npm.flatOptions,
    fetch: npmFetch,
    fetchJson: npmFetch.json,
    setMfa: libaccess.setMfa,
  }
}

interface RunnerOptions {
  sleep?: (ms: number) => Promise<void>
  fetchImpl?: typeof fetch
  log?: (line: string) => void
}

async function solveBrowserOtp(
  authUrl: string,
  doneUrl: string,
  baseOpts: FlatOptions,
  api: NpmApi,
  sleep: (ms: number) => Promise<void>,
  log: (line: string) => void,
): Promise<string> {
  log(`BROWSER_OTP_URL=${authUrl}`)
  for (let attempt = 0; attempt < 300; attempt += 1) {
    await sleep(2000)
    try {
      const res = await api.fetch(doneUrl, { ...baseOpts, cache: false, otp: undefined })
      if (res.status === 200) {
        const body = (await res.json()) as { token?: string }
        if (typeof body.token === 'string') return body.token
      }
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode
      if (status === 202) continue
      throw error
    }
  }
  throw new Error('2FA confirmation timed out after 10 minutes')
}

function findEotpUrls(...streams: string[]): { authUrl?: string; doneUrl?: string } | undefined {
  for (const s of streams) {
    for (let i = 0; i < s.length; i += 1) {
      if (s[i] !== '{') continue
      try {
        const j = JSON.parse(s.slice(i)) as { error?: { authUrl?: string; doneUrl?: string } }
        if (j.error?.authUrl && j.error.doneUrl) return j.error
      } catch {
        // Not valid JSON starting at this brace.
      }
    }
  }
  return undefined
}

async function runNpmCli(
  args: string[],
  cwd: string,
  api: NpmApi,
  baseOpts: FlatOptions,
  sleep: (ms: number) => Promise<void>,
  log: (line: string) => void,
): Promise<void> {
  for (let round = 0; round < 4; round += 1) {
    const cache = mkdtempSync(join(tmpdir(), 'dsh-patch-pack-cli-cache-'))
    const flags = [`--registry=${REGISTRY}`, `--cache=${cache}`, '--json', ...args]
    const res = spawnSync('npm', flags, { cwd, encoding: 'utf8' })
    rmSync(cache, { recursive: true, force: true })
    const text = `${res.stdout ?? ''}\n${res.stderr ?? ''}`
    if (res.status === 0) return
    if (!text.includes('EOTP')) throw new Error(text)
    const urls = findEotpUrls(res.stdout ?? '', res.stderr ?? '')
    if (!urls?.authUrl || !urls.doneUrl) throw new Error(`no 2FA URL in CLI output: ${text}`)
    const otp = await solveBrowserOtp(urls.authUrl, urls.doneUrl, baseOpts, api, sleep, log)
    const retryCache = mkdtempSync(join(tmpdir(), 'dsh-patch-pack-cli-cache-'))
    const retryFlags = [`--registry=${REGISTRY}`, `--cache=${retryCache}`, '--json', `--otp=${otp}`, ...args]
    const retry = spawnSync('npm', retryFlags, { cwd, encoding: 'utf8' })
    rmSync(retryCache, { recursive: true, force: true })
    if (retry.status === 0) return
    const retryText = `${retry.stdout ?? ''}\n${retry.stderr ?? ''}`
    if (!retryText.includes('EOTP')) throw new Error(retryText)
  }
  throw new Error('npm command failed after repeated 2FA challenges')
}

export async function bootstrapNewPackages(root = ROOT, options: RunnerOptions = {}): Promise<string[]> {
  const log = options.log ?? ((line: string) => process.stdout.write(`${line}\n`))
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolvePromise) => setTimeout(resolvePromise, ms)))
  const fetchImpl = options.fetchImpl ?? fetch
  const cacheDir = mkdtempSync(join(tmpdir(), 'dsh-patch-pack-bootstrap-cache-'))
  const api = await loadNpmApi(cacheDir)
  // authType: 'web' asks npm registry for browser 2FA challenges (authUrl/doneUrl).
  const baseOpts: FlatOptions = { ...api.flatOptions, registry: REGISTRY, cache: false, authType: 'web' }

  /** Run an async npm API call, retrying once per browser 2FA challenge. */
  const with2fa = async <T>(fn: (opts: FlatOptions) => Promise<T>): Promise<T> => {
    for (let round = 0; round < 5; round += 1) {
      try {
        return await fn(baseOpts)
      } catch (error) {
        const e = error as { code?: string; statusCode?: number; body?: { authUrl?: string; doneUrl?: string } }
        const isOtp =
          e.code === 'EOTP' ||
          e.statusCode === 401 ||
          (e.body !== undefined && typeof e.body === 'object' && 'authUrl' in e.body)
        if (!isOtp) throw error
        if (e.body?.authUrl && e.body.doneUrl) {
          const otp = await solveBrowserOtp(e.body.authUrl, e.body.doneUrl, baseOpts, api, sleep, log)
          try {
            return await fn({ ...baseOpts, otp })
          } catch (retryError) {
            if ((retryError as { code?: string }).code !== 'EOTP') throw retryError
            log('previous OTP rejected, requesting a fresh browser challenge...')
            continue
          }
        }
        // Non-browser OTP fallback (authenticator app code supplied via env).
        const envOtp = process.env.NPM_OTP
        if (envOtp !== undefined && envOtp !== '') return fn({ ...baseOpts, otp: envOtp })
        throw error
      }
    }
    throw new Error('too many consecutive OTP rejections')
  }

  const workDir = mkdtempSync(join(tmpdir(), 'dsh-patch-pack-bootstrap-'))
  const bootstrapped: string[] = []
  try {
    for (const entry of collectPackages(root)) {
      const name = entry.manifest.name
      const exists = await packageExistsOnNpm(name, fetchImpl)

      let alreadyTrusted = false
      if (exists) {
        try {
          const trustList = (await with2fa((o) =>
            api.fetchJson(`/-/package/${name.replace('/', '%2f')}/trust`, { ...o, method: 'GET' }),
          )) as { type?: string; claims?: { repository?: string; workflow_ref?: { file?: string } } }[]
          const list = Array.isArray(trustList) ? trustList : []
          alreadyTrusted = list.some(
            (item) =>
              item.type === 'github' &&
              item.claims?.repository === REPOSITORY &&
              item.claims?.workflow_ref?.file === WORKFLOW,
          )
        } catch {
          alreadyTrusted = false
        }
      }

      if (exists && alreadyTrusted) {
        log(`skip ${name}: already on npm with OIDC configured`)
        continue
      }

      if (!exists) {
        const pkgDir = join(workDir, name.replace('/', '-'))
        mkdirSync(pkgDir, { recursive: true })
        const version = `0.0.0-bootstrap.${Math.floor(Date.now() / 1000)}`
        writeFileSync(join(pkgDir, 'package.json'), `${JSON.stringify(placeholderManifest(entry, version), null, 2)}\n`)
        writeFileSync(join(pkgDir, 'README.md'), `# ${name}\n\nTemporary bootstrap placeholder.\n`)
        log(`registering ${name} on npm (placeholder ${version} under tag ${PLACEHOLDER_TAG})...`)
        await runNpmCli(['publish', `--tag=${PLACEHOLDER_TAG}`, '--access=public'], pkgDir, api, baseOpts, sleep, log)
        for (let attempt = 0; attempt < 30; attempt += 1) {
          if (await packageExistsOnNpm(name, fetchImpl)) break
          await sleep(2000)
        }
        if (!(await packageExistsOnNpm(name, fetchImpl))) {
          throw new Error(`${name} did not appear on npm after placeholder publish`)
        }
      }

      log(`granting OIDC publish permission on ${name}...`)
      await with2fa((o) =>
        api.fetch(`/-/package/${name.replace('/', '%2f')}/trust`, {
          ...o,
          method: 'POST',
          body: [
            {
              type: 'github',
              claims: { repository: REPOSITORY, workflow_ref: { file: WORKFLOW } },
              permissions: ['createPackage', 'createStagedPackage'],
            },
          ],
        }),
      )

      log(`restricting publishing to OIDC (mfa=publish) on ${name}...`)
      try {
        await with2fa((o) => api.setMfa(name, 'publish', { ...o }))
      } catch {
        log(`note: mfa=publish setting skipped on ${name}`)
      }

      // Clean up temporary bootstrap placeholders so only the real release
      // versions from `vp run release` exist (and `latest` is never a placeholder).
      const packument = (await api.fetchJson(`/${encodeURIComponent(name).replace(/^%40/, '@')}?write=true`, {
        ...baseOpts,
      })) as { versions?: Record<string, unknown>; 'dist-tags'?: Record<string, string> }
      for (const v of Object.keys(packument.versions ?? {})) {
        if (v.startsWith('0.0.0-')) {
          log(`cleaning up temporary version ${name}@${v}...`)
          try {
            await runNpmCli(['unpublish', `${name}@${v}`, '--force=true'], root, api, baseOpts, sleep, log)
          } catch (err) {
            log(`note: could not unpublish ${name}@${v}: ${(err as Error).message}`)
          }
        }
      }
      try {
        const after = (await api.fetchJson(`/${encodeURIComponent(name).replace(/^%40/, '@')}?write=true`, {
          ...baseOpts,
        })) as { 'dist-tags'?: Record<string, string> }
        if (after['dist-tags']?.latest === undefined || after['dist-tags']?.latest.startsWith('0.0.0-')) {
          await runNpmCli(['dist-tag', 'rm', name, 'latest'], root, api, baseOpts, sleep, log).catch(() => {})
        }
        if (after['dist-tags']?.[PLACEHOLDER_TAG] !== undefined) {
          await runNpmCli(['dist-tag', 'rm', name, PLACEHOLDER_TAG], root, api, baseOpts, sleep, log).catch(() => {})
        }
      } catch {
        // dist-tag cleanup is best effort
      }

      bootstrapped.push(name)
      log(`BOOTSTRAP_READY=${name}`)
    }
  } finally {
    rmSync(workDir, { recursive: true, force: true })
    rmSync(cacheDir, { recursive: true, force: true })
  }
  return bootstrapped
}

const invokedDirectly = process.argv[1] !== undefined && import.meta.url === new URL(`file://${process.argv[1]}`).href
if (invokedDirectly) {
  bootstrapNewPackages()
    .then((names) => {
      if (names.length > 0) {
        process.stdout.write(`\nBootstrap complete. OIDC configured for: ${names.join(', ')}\n`)
        process.stdout.write('Next: run `vp run release` to choose or enter the release version.\n')
      } else {
        process.stdout.write('All workspace packages already have OIDC configured.\n')
      }
    })
    .catch((error: unknown) => {
      const err = error as { message?: string; body?: unknown; code?: string }
      process.stderr.write(
        `bootstrap-oidc: ${err.message ?? String(error)} ${err.body ? JSON.stringify(err.body) : ''}\n`,
      )
      process.exitCode = 1
    })
}
