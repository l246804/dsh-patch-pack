/**
 * Maintain packages/<dir> as a thin fork of official npm tarballs.
 *
 * Provenance and localized metadata live in root patches.json; source edits live as
 * standard git patches under root patches/<dir>/*.patch. Everything else in a child
 * package (src files, README*, LICENSE, non-en/zh locales) comes verbatim from upstream.
 *
 *   vpx tools/upstream.ts sync [dir...]      Rebuild child packages from upstream + patches
 *   vpx tools/upstream.ts capture [dir...]   Re-extract patches from current child src/
 *   vpx tools/upstream.ts diff [dir...]      Print current src diff against upstream baseline
 *   vpx tools/upstream.ts check              Verify child packages match upstream + patches
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { parseDocument } from 'yaml'
import { fileURLToPath } from 'node:url'

import {
  writeLocales,
  buildManifest,
  loadConfig,
  readJson,
  writeJson,
  type ExtraSource,
  type ManifestJson,
  type PackageSpec,
} from './upstream-manifest.ts'
import { checkDetailDocument, upsertDetailGeneratedBlocks } from './detail-doc.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const CACHE_DIR = join(ROOT, 'node_modules', '.cache', 'dsh-patch-pack-upstream')

function git(cwd: string, args: string[]): string {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  if (result.status !== 0 && result.status !== 1) {
    throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`)
  }
  return result.stdout
}

function walkFiles(dir: string, prefix = ''): string[] {
  if (!existsSync(dir)) return []
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name === 'node_modules' || entry.name === 'lib' || entry.name.startsWith('.')) continue
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.isDirectory()) out.push(...walkFiles(join(dir, entry.name), rel))
    else if (entry.isFile()) out.push(rel)
  }
  return out
}

function copyDir(from: string, to: string): void {
  mkdirSync(dirname(to), { recursive: true })
  cpSync(from, to, { recursive: true })
}

export function upstreamDir(root: string, name: string, cacheDir = CACHE_DIR): string {
  const meta = loadConfig(root).upstream[name]
  if (!meta) throw new Error(`patches.json: missing upstream metadata for ${name}`)
  const target = join(cacheDir, `${name.split('/')[1]}-${meta.version}`)
  const marker = join(target, '.integrity')
  if (existsSync(marker) && readFileSync(marker, 'utf8') === meta.integrity) return join(target, 'package')

  mkdirSync(cacheDir, { recursive: true })
  const tgz = join(cacheDir, `${basename(target)}.tgz`)
  execFileSync('curl', [
    '-fsSL',
    `https://registry.npmjs.org/${name}/-/${name.split('/')[1]}-${meta.version}.tgz`,
    '-o',
    tgz,
  ])
  const digest = createHash('sha512').update(readFileSync(tgz)).digest('base64')
  if (`sha512-${digest}` !== meta.integrity) throw new Error(`${name}@${meta.version}: integrity mismatch`)

  const tmp = mkdtempSync(join(cacheDir, 'extract-'))
  execFileSync('tar', ['-xzf', tgz, '-C', tmp])
  rmSync(target, { recursive: true, force: true })
  execFileSync('mv', [tmp, target])
  writeFileSync(marker, meta.integrity)
  return join(target, 'package')
}

const IMPORT_FROM_RE = /(^\s*import\s+(type\s+)?[\s\S]*?\s+from\s+)['"]([^'"]+)['"]/gm

export function rewriteImportText(text: string, filePath: string, pkgRoot: string, spec: ExtraSource): string {
  return text.replace(IMPORT_FROM_RE, (whole, prefix: string, typeKw: string | undefined, specName: string) => {
    const rule = spec.renames.find(
      (r) => r.from === specName && (r.kind === undefined || (r.kind === 'type') === (typeKw !== undefined)),
    )
    if (!rule) return whole
    const relPath = relative(dirname(filePath), resolve(pkgRoot, rule.to)).replace(/\\/g, '/')
    const rel = relPath.startsWith('.') ? relPath : `./${relPath}`
    return `${prefix}'${rel}'`
  })
}

function rewriteExtraImports(file: string, spec: ExtraSource, pkgRoot: string, relInDest: string): void {
  let text = rewriteImportText(readFileSync(file, 'utf8'), file, pkgRoot, spec)
  for (const r of spec.replacements ?? []) {
    if (r.path !== relInDest) continue
    if (!text.includes(r.from))
      throw new Error(`extraSources replacement not found in ${relInDest}: ${r.from.slice(0, 80)}`)
    text = text.split(r.from).join(r.to)
  }
  writeFileSync(file, text)
}

/** Materialize the unpatched baseline (src/, locale/, README*, LICENSE) of one child package into destDir. */
export function materializeBaseline(root: string, spec: PackageSpec, destDir: string, cacheDir?: string): void {
  const upDir = upstreamDir(root, spec.upstream, cacheDir)
  mkdirSync(destDir, { recursive: true })
  for (const name of ['src', 'locale']) copyDir(join(upDir, name), join(destDir, name))
  for (const file of ['LICENSE', 'README.md', 'README.zh.md', 'README.i18n.yaml']) {
    if (existsSync(join(upDir, file))) copyDir(join(upDir, file), join(destDir, file))
  }
  for (const extra of spec.extraSources) {
    const extraDir = upstreamDir(root, extra.package, cacheDir)
    const toAbs = join(destDir, extra.to)
    copyDir(join(extraDir, extra.from), toAbs)
    for (const file of walkFiles(toAbs)) {
      if (file.endsWith('.ts') || file.endsWith('.tsx'))
        rewriteExtraImports(join(toAbs, file), extra, destDir, `${extra.to}/${file}`)
    }
  }
}

function patchFiles(root: string, dir: string): string[] {
  const pdir = join(root, 'patches', dir)
  if (!existsSync(pdir)) return []
  return readdirSync(pdir)
    .filter((f) => f.endsWith('.patch'))
    .sort()
    .map((f) => join(pdir, f))
}

function withTempDir(fn: (dir: string) => void): void {
  const tmp = mkdtempSync(join(tmpdir(), 'dpp-upstream-'))
  try {
    fn(tmp)
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

function applyRecordedPatches(pkgDir: string, patchFilesList: string[]): void {
  for (const pf of patchFilesList) {
    const res = spawnSync('git', ['apply', '--whitespace=nowarn', pf], { cwd: pkgDir, encoding: 'utf8' })
    if (res.status !== 0) throw new Error(`failed to apply ${pf}: ${res.stderr}`)
  }
}

function writeTsConfig(root: string, dir: string, isClient: boolean): void {
  const types = isClient ? ['node', 'react', 'react-dom'] : ['node']
  writeJson(join(root, 'packages', dir, 'tsconfig.json'), {
    extends: '../../tsconfig.json',
    compilerOptions: { types, typeRoots: ['../../node_modules/@types'] },
    include: ['src', 'tests', 'vite.config.ts'],
    exclude: ['lib'],
  })
}

function syncOne(root: string, dir: string, spec: PackageSpec, cacheDir?: string): void {
  const pkgDir = join(root, 'packages', dir)
  withTempDir((tmp) => {
    const base = join(tmp, 'base')
    materializeBaseline(root, spec, base, cacheDir)
    applyRecordedPatches(base, patchFiles(root, dir))

    rmSync(join(pkgDir, 'src'), { recursive: true, force: true })
    copyDir(join(base, 'src'), join(pkgDir, 'src'))
    for (const file of ['LICENSE', 'README.md', 'README.zh.md', 'README.i18n.yaml']) {
      rmSync(join(pkgDir, file), { force: true })
      if (existsSync(join(base, file))) copyDir(join(base, file), join(pkgDir, file))
    }
    rmSync(join(pkgDir, 'locale'), { recursive: true, force: true })
    copyDir(join(base, 'locale'), join(pkgDir, 'locale'))
  })

  const upDir = upstreamDir(root, spec.upstream, cacheDir)
  const extraManifests = spec.extraSources.map((e) =>
    readJson<ManifestJson>(join(upstreamDir(root, e.package, cacheDir), 'package.json')),
  )
  const patchText = readFileSync(join(pkgDir, 'cordis.patch.yml'), 'utf8')
  writeJson(
    join(pkgDir, 'package.json'),
    buildManifest({
      root,
      dir,
      spec,
      upstreamManifest: readJson<ManifestJson>(join(upDir, 'package.json')),
      extraManifests,
      patchText,
    }),
  )
  writeTsConfig(root, dir, spec.upstream !== '@deepseek-ai/dsh-exec-host')
  writeLocales(join(upDir, 'locale'), join(pkgDir, 'locale'), spec)
  for (const lang of ['en', 'zh'] as const) {
    const detailFile = join(pkgDir, 'docs', lang === 'en' ? 'DETAIL.md' : 'DETAIL.zh.md')
    if (existsSync(detailFile)) {
      writeFileSync(detailFile, upsertDetailGeneratedBlocks(readFileSync(detailFile, 'utf8'), spec, lang))
    }
  }
  // Keep generated manifest/config formatting aligned with vp check without touching src/ or README*.
  const fmtTargets = [
    join(pkgDir, 'package.json'),
    join(pkgDir, 'tsconfig.json'),
    join(pkgDir, 'docs', 'DETAIL.md'),
    join(pkgDir, 'docs', 'DETAIL.zh.md'),
  ].filter((f) => existsSync(f))
  const fmt = spawnSync('vp', ['fmt', ...fmtTargets], {
    cwd: root,
    encoding: 'utf8',
  })
  if (fmt.status !== 0) throw new Error(`vp fmt failed for packages/${dir}: ${fmt.stderr}`)
  console.log(`upstream: synced packages/${dir}`)
}

function captureOne(root: string, dir: string, spec: PackageSpec, cacheDir?: string): void {
  const pdir = join(root, 'patches', dir)
  withTempDir((tmp) => {
    git(tmp, ['init', '-q'])
    git(tmp, ['config', 'user.email', 'patch-pack@localhost'])
    git(tmp, ['config', 'user.name', 'patch-pack'])
    materializeBaseline(root, spec, tmp, cacheDir)
    // Apply every patch except 0001-feature.patch (for example 0002-build-compat.patch) before capturing 0001.
    for (const pf of patchFiles(root, dir).filter((f) => basename(f) !== '0001-feature.patch')) {
      execFileSync('git', ['apply', '--whitespace=nowarn', pf], { cwd: tmp, stdio: 'pipe' })
    }
    git(tmp, ['add', '-A'])
    git(tmp, ['commit', '-q', '-m', 'upstream baseline plus secondary patches'])

    mkdirSync(pdir, { recursive: true })

    // Copy current child src files into worktree (excluding local tests/).
    const childSrc = join(root, 'packages', dir, 'src')
    for (const rel of walkFiles(childSrc).filter((f) => !f.startsWith('tests/'))) {
      copyDir(join(childSrc, rel), join(tmp, 'src', rel))
    }
    for (const rel of walkFiles(join(tmp, 'src'))) {
      if (rel.startsWith('tests/')) continue
      if (!existsSync(join(childSrc, rel))) rmSync(join(tmp, 'src', rel), { force: true })
    }
    git(tmp, ['add', '-A', 'src'])
    const patch = git(tmp, ['diff', '--cached', '--no-color', '--src-prefix=a/', '--dst-prefix=b/'])
    if (patch.trim() === '') rmSync(join(pdir, '0001-feature.patch'), { force: true })
    else writeFileSync(join(pdir, '0001-feature.patch'), patch)
  })
  console.log(`upstream: captured patches/${dir}/`)
}

export function checkChildPackages(root: string, cacheDir?: string): string[] {
  const issues: string[] = []
  const cfg = loadConfig(root)
  const actualDirs = readdirSync(join(root, 'packages'), { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort()
  const expectedDirs = Object.keys(cfg.packages).sort()
  if (actualDirs.join(',') !== expectedDirs.join(',')) {
    issues.push(
      `packages/ contains [${actualDirs.join(', ')}], expected patches.json keys [${expectedDirs.join(', ')}]`,
    )
  }

  for (const dir of expectedDirs) {
    const spec = cfg.packages[dir]!
    const pkgDir = join(root, 'packages', dir)
    const pkg = readJson<{ name?: string; files?: string[]; dsh?: { patchPack?: unknown } }>(
      join(pkgDir, 'package.json'),
    )
    if (pkg.name !== `@dsh-patch-pack/${dir}`) issues.push(`${dir}: unexpected package name ${pkg.name}`)
    if (pkg.dsh?.patchPack !== undefined) issues.push(`${dir}: remove custom dsh.patchPack from package.json`)
    const patchParsed = parseDocument(readFileSync(join(pkgDir, 'cordis.patch.yml'), 'utf8')).toJS() as Array<{
      id?: string
      disabled?: boolean
    }>
    const disabledOfficialIds = new Set(
      patchParsed.filter((p) => p?.disabled === true && typeof p.id === 'string').map((p) => p.id!),
    )
    const declaredReplaceCount = 1 + (spec.alsoReplaces ?? []).length
    if (disabledOfficialIds.size !== declaredReplaceCount) {
      issues.push(
        `${dir}: cordis.patch.yml disables ${disabledOfficialIds.size} official row(s) ([${[...disabledOfficialIds].join(', ')}]) but patches.json declares ${declaredReplaceCount} (upstream + alsoReplaces)`,
      )
    }
    if (spec.alsoReplaces?.length && !spec.scopeNote) {
      issues.push(
        `${dir}: scopeNote is required when alsoReplaces is non-empty (explain why packages must be replaced together)`,
      )
    }
    for (const file of ['upstream.json', 'patch.json']) {
      if (existsSync(join(pkgDir, file))) issues.push(`${dir}: remove custom metadata file ${file}`)
      if (pkg.files?.includes(file)) issues.push(`${dir}: files[] must not include ${file}`)
    }

    withTempDir((tmp) => {
      materializeBaseline(root, spec, tmp, cacheDir)
      applyRecordedPatches(tmp, patchFiles(root, dir))

      const expectedSrc = walkFiles(join(tmp, 'src'))
      const actualSrc = walkFiles(join(pkgDir, 'src')).filter((f) => !f.startsWith('tests/'))
      for (const rel of expectedSrc) {
        const a = join(tmp, 'src', rel)
        const b = join(pkgDir, 'src', rel)
        if (!existsSync(b)) issues.push(`${dir}: missing src/${rel}`)
        else if (!readFileSync(a).equals(readFileSync(b)))
          issues.push(`${dir}: src/${rel} differs from upstream + patches (run vpx tools/upstream.ts capture)`)
      }
      for (const rel of actualSrc) {
        if (!existsSync(join(tmp, 'src', rel))) issues.push(`${dir}: untracked extra source src/${rel}`)
      }

      // README, LICENSE and non-en/zh locales must be byte-identical to upstream.
      const upDir = upstreamDir(root, spec.upstream, cacheDir)
      for (const file of ['LICENSE', 'README.md', 'README.zh.md', 'README.i18n.yaml']) {
        const u = join(upDir, file)
        if (!existsSync(u)) continue
        const local = join(pkgDir, file)
        if (!existsSync(local) || !readFileSync(u).equals(readFileSync(local))) {
          issues.push(`${dir}: ${file} must stay byte-identical to upstream (write notes in docs/DETAIL*.md)`)
        }
      }
      for (const file of readdirSync(join(upDir, 'locale'))) {
        if (file === 'en.json' || file === 'zh.json') continue
        const u = join(upDir, 'locale', file)
        const local = join(pkgDir, 'locale', file)
        if (!existsSync(local) || !readFileSync(u).equals(readFileSync(local))) {
          issues.push(`${dir}: locale/${file} must stay byte-identical to upstream`)
        }
      }

      // Also verify that git apply --check passes cleanly on fresh upstream (no drift).
      withTempDir((verifyTmp) => {
        materializeBaseline(root, spec, verifyTmp, cacheDir)
        for (const pf of patchFiles(root, dir)) {
          const res = spawnSync('git', ['apply', '--check', '--whitespace=nowarn', pf], {
            cwd: verifyTmp,
            encoding: 'utf8',
          })
          if (res.status !== 0)
            issues.push(`${dir}: patch ${basename(pf)} does not apply cleanly: ${res.stderr.trim()}`)
        }
      })
    })

    for (const lang of ['en', 'zh'] as const) {
      const loc = readJson<{ meta?: Record<string, string> }>(join(pkgDir, 'locale', `${lang}.json`))
      if (!loc.meta?.title || !loc.meta?.description)
        issues.push(`${dir}: locale/${lang}.json missing meta.title/description`)
      if (loc.meta?.detail && !existsSync(join(pkgDir, loc.meta.detail))) {
        issues.push(`${dir}: missing detail file ${loc.meta.detail}`)
      } else if (loc.meta?.detail) {
        for (const problem of checkDetailDocument(
          readFileSync(join(pkgDir, loc.meta.detail), 'utf8'),
          lang,
          `@dsh-patch-pack/${dir}`,
          spec,
        )) {
          issues.push(`${dir}: ${loc.meta.detail}: ${problem}`)
        }
      }
    }
  }
  return issues
}

function diffOne(root: string, dir: string, spec: PackageSpec, cacheDir?: string): void {
  withTempDir((tmp) => {
    materializeBaseline(root, spec, tmp, cacheDir)
    const out = spawnSync(
      'git',
      ['diff', '--no-index', '--no-color', join(tmp, 'src'), join(root, 'packages', dir, 'src')],
      {
        encoding: 'utf8',
      },
    ).stdout
    console.log(`=== ${dir} src/ vs upstream ===\n${out || '(no diff)'}`)
  })
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, ...args] = process.argv.slice(2)
  const cfg = loadConfig(ROOT)
  const dirs = args.length > 0 ? args : Object.keys(cfg.packages)
  if (cmd === 'sync') {
    for (const d of dirs) {
      const spec = cfg.packages[d]
      if (!spec) throw new Error(`unknown package dir ${d}`)
      syncOne(ROOT, d, spec)
    }
  } else if (cmd === 'capture') {
    for (const d of dirs) {
      const spec = cfg.packages[d]
      if (!spec) throw new Error(`unknown package dir ${d}`)
      captureOne(ROOT, d, spec)
    }
  } else if (cmd === 'diff') {
    for (const d of dirs) diffOne(ROOT, d, cfg.packages[d]!)
  } else if (cmd === 'check') {
    const issues = checkChildPackages(ROOT)
    if (issues.length > 0) {
      for (const issue of issues) console.error(`upstream: ${issue}`)
      process.exitCode = 1
    } else {
      console.log(`upstream: ${Object.keys(cfg.packages).length} child packages match upstream tarballs and patches`)
    }
  } else {
    console.log('Usage: vpx tools/upstream.ts <sync|capture|diff|check> [dir...]')
    process.exitCode = 1
  }
}
