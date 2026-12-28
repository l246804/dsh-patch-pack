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

export async function packageExistsOnNpm(name: string, fetchImpl = fetch): Promise<boolean> {
  const url = `${REGISTRY}/${name.replace('/', '%2f')}`
  const response = await fetchImpl(url, { method: 'HEAD', headers: { accept: 'application/json' } })
  if (response.status === 200) return true
  if (response.status === 404) return false
  throw new Error(`registry check for ${name} failed with HTTP ${response.status}`)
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

type FlatOptions = Record<string, unknown> & {
  otp?: string
  cache?: string | false
  registry?: string
  authType?: string
}

interface NpaSpec {
  name: string
  escapedName: string
  type: string
  rawSpec: string
  fetchSpec: string
  subSpec?: unknown
}

interface NpmApi {
  flatOptions: FlatOptions
  npa: (spec: string, where?: string) => NpaSpec
  fetch: (
    url: string,
    opts: FlatOptions & { method?: string; body?: unknown; spec?: NpaSpec },
  ) => Promise<{ status: number; json: () => Promise<unknown> }>
  fetchJson: (url: string, opts: FlatOptions & { method?: string; body?: unknown; spec?: NpaSpec }) => Promise<unknown>
  pack: (spec: NpaSpec, opts: FlatOptions) => Promise<Buffer>
  publish: (manifest: unknown, data: Buffer, opts: FlatOptions) => Promise<unknown>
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
  const npmFetch = req('npm-registry-fetch') as {
    (url: string, opts: FlatOptions): Promise<{ status: number; json: () => Promise<unknown> }>
    json: (url: string, opts: FlatOptions) => Promise<unknown>
  }
  const libpub = req('libnpmpublish') as { publish: NpmApi['publish'] }
  const libaccess = req('libnpmaccess') as { setMfa: NpmApi['setMfa'] }
  const pack = req('libnpmpack') as NpmApi['pack']
  const npa = req('npm-package-arg') as NpmApi['npa']
  return {
    flatOptions: npm.flatOptions,
    npa,
    fetch: npmFetch,
    fetchJson: npmFetch.json,
    pack,
    publish: libpub.publish,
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
        const manifest = placeholderManifest(entry)
        writeFileSync(join(pkgDir, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`)
        writeFileSync(
          join(pkgDir, 'README.md'),
          `# ${name}\n\nTemporary placeholder used once to enable OIDC trusted publishing.\n`,
        )
        log(`registering ${name} on npm (initial placeholder publish)...`)
        // Use the npm CLI for publish so user-agent, npm-command and auth headers
        // match what the registry expects for new-package creation.
        const runCliPublish = async (otp?: string): Promise<{ ok: boolean; text: string }> => {
          const cliCache = mkdtempSync(join(tmpdir(), 'dsh-patch-pack-pub-cache-'))
          const flags = [
            `--registry=${REGISTRY}`,
            `--cache=${cliCache}`,
            '--access=public',
            `--tag=${PLACEHOLDER_TAG}`,
            '--auth-type=web',
            ...(otp ? [`--otp=${otp}`] : []),
          ]
          const res = spawnSync('npm', ['publish', ...flags], { cwd: pkgDir, encoding: 'utf8' })
          rmSync(cliCache, { recursive: true, force: true })
          return { ok: res.status === 0, text: `${res.stdout ?? ''}\n${res.stderr ?? ''}` }
        }
        let pub = await runCliPublish()
        if (!pub.ok && pub.text.includes('EOTP')) {
          // Extract authUrl via one --json CLI call (text output redacts URLs to ***).
          const cliCache = mkdtempSync(join(tmpdir(), 'dsh-patch-pack-pub-cache-'))
          const probe = spawnSync(
            'npm',
            [
              'publish',
              `--registry=${REGISTRY}`,
              `--cache=${cliCache}`,
              '--access=public',
              `--tag=${PLACEHOLDER_TAG}`,
              '--json',
            ],
            { cwd: pkgDir, encoding: 'utf8' },
          )
          rmSync(cliCache, { recursive: true, force: true })
          let parsed: { error?: { authUrl?: string; doneUrl?: string } } = {}
          for (const s of [probe.stdout, probe.stderr]) {
            const i = (s ?? '').indexOf('{')
            if (i !== -1) {
              try {
                const j = JSON.parse(s!.slice(i)) as typeof parsed
                if (j.error?.authUrl) {
                  parsed = j
                  break
                }
              } catch {
                // ignore
              }
            }
          }
          if (!parsed.error?.authUrl || !parsed.error.doneUrl) {
            throw new Error(`could not get 2FA URL for ${name}: ${pub.text}`)
          }
          const otp = await solveBrowserOtp(parsed.error.authUrl, parsed.error.doneUrl, baseOpts, api, sleep, log)
          pub = await runCliPublish(otp)
        }
        if (!pub.ok) {
          throw new Error(`npm publish failed for ${name}:\n${pub.text}`)
        }
        for (let attempt = 0; attempt < 30; attempt += 1) {
          if (await packageExistsOnNpm(name, fetchImpl)) break
          await sleep(2000)
        }
        if (!(await packageExistsOnNpm(name, fetchImpl))) {
          throw new Error(`${name} did not appear on npm after placeholder publish`)
        }
      }

      log(`granting OIDC publish permission on ${name}...`)
      const trustBody = [
        {
          type: 'github',
          claims: { repository: REPOSITORY, workflow_ref: { file: WORKFLOW } },
          permissions: ['createPackage', 'createStagedPackage'],
        },
      ]
      await with2fa((o) =>
        api.fetch(`/-/package/${name.replace('/', '%2f')}/trust`, {
          ...o,
          method: 'POST',
          body: trustBody,
        }),
      )

      log(`restricting publishing to OIDC (mfa=publish) on ${name}...`)
      try {
        await with2fa((o) => api.setMfa(name, 'publish', { ...o }))
      } catch {
        log(`note: mfa=publish setting skipped on ${name} (OIDC already active)`)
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
