import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import vm from 'node:vm'
import { afterEach, describe, expect, it } from 'vite-plus/test'
import { build } from 'vite-plus/pack'
import { dshClientBundle, stripModulePathComments } from '../tools/client-bundle.ts'

const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function loadClientMeta(code: string): Record<string, { text: () => string }> {
  let loaded:
    | {
        factory: (require: (id: string) => unknown) => unknown
        meta: () => { stylesheets: Record<string, { text: () => string }> }
      }
    | undefined
  vm.runInNewContext(code, {
    window: {
      __ModuleLoader__: {
        load(spec: typeof loaded) {
          loaded = spec
        },
      },
    },
  })
  if (!loaded) throw new Error('client bundle did not register with __ModuleLoader__')
  const stubRequire = new Proxy((..._args: unknown[]) => stubRequire, {
    get: (_target, prop) => (prop === 'default' ? stubRequire : stubRequire),
  })
  loaded.factory(() => stubRequire)
  return loaded.meta().stylesheets
}

describe('deterministic client bundle output', () => {
  it('strips checkout-relative module path comments while keeping package-relative headers', () => {
    const code = [
      '// src/client/index.ts',
      'const a = 1;',
      '// ../../node_modules/.pnpm/foo@1.0/node_modules/foo/index.js',
      'const b = 2;',
    ].join('\n')
    expect(stripModulePathComments(code)).toBe(['// src/client/index.ts', 'const a = 1;', 'const b = 2;'].join('\n'))
  })

  it('builds byte-identical client bundles with stable CSS Module classes and keyframes across checkout directories', async () => {
    const buildAt = async (relPrefix: string) => {
      const dir = mkdtempSync(join(tmpdir(), 'dsh-cb-'))
      tempDirs.push(dir)
      const root = join(dir, ...relPrefix.split('/'))
      mkdirSync(join(root, 'src'), { recursive: true })
      writeFileSync(
        join(root, 'src/a.module.css'),
        '.row { color: red; }\n@keyframes pulse { from { opacity: 0; } to { opacity: 1; } }\n.p { animation: pulse 1s; }\n',
      )
      writeFileSync(
        join(root, 'src/index.ts'),
        'import css from "./a.module.css"\nexport function apply() { return [css.row, css.p] }\n',
      )
      await build({
        cwd: root,
        logLevel: 'silent',
        entry: { client: 'src/index.ts' },
        outDir: 'lib',
        format: ['cjs'],
        platform: 'browser',
        target: 'es2022',
        fixedExtension: false,
        outExtensions: () => ({ js: '.js' }),
        dts: false,
        sourcemap: false,
        ...dshClientBundle({ id: '@test/pkg' }),
      })
      const code = readFileSync(join(root, 'lib/client.js'), 'utf8')
      return { code, sha: createHash('sha256').update(code).digest('hex') }
    }
    const one = await buildAt('one/deep')
    const two = await buildAt('two/other')
    expect(one.sha).toBe(two.sha)
    expect(one.code).toContain('dshp_')
    expect(one.code).toContain('@keyframes dshp_')
    expect(one.code).not.toContain('// ../')

    const sheets = loadClientMeta(one.code)
    const cssText = Object.values(sheets)[0]?.text() ?? ''
    expect(cssText).toContain('@keyframes dshp_')
    expect(cssText).toMatch(/animation:\s*1s dshp_/)
  })

  it('emits executable stylesheets metadata for inline styles.css entries', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dsh-cb-inline-'))
    tempDirs.push(dir)
    mkdirSync(join(dir, 'src/client'), { recursive: true })
    writeFileSync(join(dir, 'src/client/styles.css'), '.dpp-btn { color: blue; }\n')
    writeFileSync(
      join(dir, 'src/client/index.ts'),
      'import text from "./styles.css?inline"\nexport const stylesheets = { "src/client/styles.css": { text: () => text } }\nexport function apply() {}\n',
    )
    await build({
      cwd: dir,
      logLevel: 'silent',
      entry: { client: 'src/client/index.ts' },
      outDir: 'lib',
      format: ['cjs'],
      platform: 'browser',
      target: 'es2022',
      fixedExtension: false,
      outExtensions: () => ({ js: '.js' }),
      dts: false,
      sourcemap: false,
      ...dshClientBundle({ id: 'dsh-patch-pack' }),
    })
    const code = readFileSync(join(dir, 'lib/client.js'), 'utf8')
    expect(code.startsWith('let registeredStylesheets;window.__ModuleLoader__.load({id:"dsh-patch-pack"')).toBe(true)
    const sheets = loadClientMeta(code)
    expect(sheets['src/client/styles.css']?.text()).toContain('.dpp-btn {')
  })
})
