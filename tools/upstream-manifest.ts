import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseDocument } from 'yaml'
import { buildScopeSummary, summarizeFeatures, type FeatureItem, type ScopeSpec } from './feature-summary.ts'

export interface Localized {
  en: string
  zh: string
}

export interface RenameRule {
  from: string
  to: string
  kind?: 'type' | 'value'
}

export interface ExtraSource {
  package: string
  from: string
  to: string
  renames: RenameRule[]
  replacements?: Array<{ path: string; from: string; to: string }>
}

export { buildScopeSummary, summarizeFeatures, type FeatureItem }

export interface PackageSpec {
  upstream: string
  alsoReplaces: string[]
  scopeNote?: ScopeSpec['scopeNote']
  extraSources: ExtraSource[]
  label: Localized
  features: FeatureItem[]
}

/** Intro sentence derived from replaced official packages and scopeNote; never hand-maintained. */
export interface ManifestConfig {
  upstream: Record<string, { version: string; integrity: string }>
  packages: Record<string, PackageSpec>
}

export function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T
}

export function writeJson(path: string, value: unknown): void {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`)
}

function sortRecord(obj: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(obj).sort(([a], [b]) => a.localeCompare(b)))
}

export function loadConfig(root: string): ManifestConfig {
  return readJson<ManifestConfig>(join(root, 'patches.json'))
}

function catalogLookup(root: string): (dep: string) => string {
  const doc = parseDocument(readFileSync(join(root, 'pnpm-workspace.yaml'), 'utf8')).toJS() as {
    catalogs: Record<string, Record<string, string>>
  }
  return (dep) => {
    for (const name of Object.keys(doc.catalogs).sort()) {
      if (doc.catalogs[name]?.[dep] !== undefined) return `catalog:${name}`
    }
    throw new Error(`Dependency ${dep} is missing from pnpm-workspace.yaml catalogs`)
  }
}

export interface ManifestJson {
  name: string
  exports?: Record<string, string | { types?: string; default: string }>
  dependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  engines?: Record<string, string>
  dsh?: { client?: { platform: string; inject?: string[] } }
}

interface RootPackageJson {
  version: string
  repository: { url: string }
  engines: { dsh: string }
}

export interface ManifestInputs {
  root: string
  dir: string
  spec: PackageSpec
  upstreamManifest: ManifestJson
  extraManifests: ManifestJson[]
  patchText: string
}

export function buildManifest(inputs: ManifestInputs): Record<string, unknown> {
  const { root, dir, spec, upstreamManifest, extraManifests, patchText } = inputs
  const catalog = catalogLookup(root)
  const rootPkg = readJson<RootPackageJson>(join(root, 'package.json'))
  const name = `@dsh-patch-pack/${dir}`
  const clientManifest = upstreamManifest.dsh?.client

  const toCatalogDeps = (input: Record<string, string> | undefined): Record<string, string> =>
    Object.fromEntries(Object.entries(input ?? {}).map(([k, v]) => [k, v.startsWith('catalog:') ? v : catalog(k)]))

  const exportsMap: Record<string, unknown> = { '.': { types: './lib/index.d.ts', default: './lib/index.js' } }
  if (clientManifest) exportsMap['./client'] = { default: './lib/client.js' }
  if (upstreamManifest.exports?.['./daemon.js'] !== undefined) exportsMap['./daemon.js'] = './lib/daemon.js'
  for (const item of (parseDocument(patchText).toJS() as Array<{ insert?: Array<{ name?: unknown }> }>) ?? []) {
    for (const row of item.insert ?? []) {
      if (typeof row.name !== 'string' || !row.name.startsWith(`${name}/`)) continue
      const sub = row.name.slice(name.length)
      exportsMap[`.${sub}`] ??= { types: `./lib${sub}.d.ts`, default: `./lib${sub}.js` }
    }
  }
  exportsMap['./src/*'] = './src/*'
  exportsMap['./package.json'] = './package.json'
  exportsMap['./locale/*.json'] = './locale/*.json'
  exportsMap['./icon'] = './icon.svg'
  exportsMap['./cordis.patch.yml'] = './cordis.patch.yml'

  const dependencies = toCatalogDeps(upstreamManifest.dependencies)
  const peerDependencies = toCatalogDeps(upstreamManifest.peerDependencies)
  const devDependencies = toCatalogDeps(upstreamManifest.devDependencies)
  delete devDependencies['@types/node']
  devDependencies['@types/node'] = 'catalog:tooling'

  const bundledPackageNames = new Set<string>([upstreamManifest.name, ...extraManifests.map((m) => m.name)])
  for (const em of extraManifests) {
    for (const dep of Object.keys(toCatalogDeps(em.dependencies))) {
      if (!bundledPackageNames.has(dep)) dependencies[dep] ??= catalog(dep)
    }
    for (const dep of Object.keys(toCatalogDeps(em.peerDependencies))) {
      if (dep === '@deepseek-ai/cordis') continue
      dependencies[dep] ??= catalog(dep)
      peerDependencies[dep] ??= catalog(dep)
    }
  }
  if (spec.upstream === '@deepseek-ai/dsh-exec-host') {
    devDependencies['@types/semver'] = 'catalog:tooling'
  }
  for (const bundled of bundledPackageNames) {
    delete dependencies[bundled]
    delete devDependencies[bundled]
    delete peerDependencies[bundled]
  }
  // cordis is supplied by the host profile, never duplicated as a direct runtime dependency.
  delete dependencies['@deepseek-ai/cordis']

  return {
    name,
    version: rootPkg.version,
    description: summarizeFeatures(spec.features, 'en'),
    license: 'MIT',
    repository: { type: 'git', url: rootPkg.repository.url, directory: `packages/${dir}` },
    files: [
      'lib',
      'src',
      'cordis.patch.yml',
      'docs/DETAIL.md',
      'docs/DETAIL.zh.md',
      'README*.md',
      'LICENSE',
      'icon.svg',
      'locale',
      'package.json',
    ],
    type: 'module',
    main: 'lib/index.js',
    types: 'lib/index.d.ts',
    exports: exportsMap,
    publishConfig: { access: 'public' },
    scripts: { test: 'vp test run', build: 'vp pack' },
    dependencies: sortRecord(dependencies),
    ...(Object.keys(peerDependencies).length > 0 ? { peerDependencies: sortRecord(peerDependencies) } : {}),
    devDependencies: sortRecord(devDependencies),
    icon: './icon.svg',
    engines: { ...upstreamManifest.engines, dsh: rootPkg.engines.dsh },
    dsh: {
      bundle: { patch: './cordis.patch.yml' },
      ...(clientManifest ? { client: { platform: clientManifest.platform, inject: clientManifest.inject ?? [] } } : {}),
    },
  }
}

export function writeLocales(upstreamLocaleDir: string, outLocaleDir: string, spec: PackageSpec): void {
  for (const lang of ['en', 'zh'] as const) {
    const base = readJson<Record<string, unknown>>(join(upstreamLocaleDir, `${lang}.json`))
    const meta = { ...((base.meta as Record<string, unknown> | undefined) ?? {}) }
    meta.title = spec.label[lang]
    meta.description = summarizeFeatures(spec.features, lang)
    meta.detail = lang === 'en' ? 'docs/DETAIL.md' : 'docs/DETAIL.zh.md'
    writeJson(join(outLocaleDir, `${lang}.json`), { ...base, meta })
  }
}
