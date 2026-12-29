import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vite-plus/test'
import { buildManifest, type PackageSpec } from '../tools/upstream-manifest.ts'
import { rewriteImportText } from '../tools/upstream.ts'

const tempDirs: string[] = []

function tempRoot(): string {
  const dir = mkdtempSync(join(tmpdir(), 'dpp-manifest-test-'))
  tempDirs.push(dir)
  writeFileSync(
    join(dir, 'package.json'),
    JSON.stringify({
      version: '9.9.9',
      repository: { url: 'https://example.test/repo' },
      engines: { dsh: '0.4.0-rc.1' },
    }),
  )
  writeFileSync(
    join(dir, 'pnpm-workspace.yaml'),
    'catalogs:\n  deepseek-ai:\n    "@deepseek-ai/cordis": ~4.3.0\n  runtime:\n    zod: 4.6.6\n',
  )
  return dir
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('upstream child manifest generation', () => {
  const spec: PackageSpec = {
    upstream: '@deepseek-ai/demo',
    alsoReplaces: [],
    extraSources: [],
    label: { en: 'Demo domain', zh: '演示领域' },
    features: [
      {
        title: { en: 'Demo shortcut', zh: '演示快捷操作' },
        description: { en: 'Adds a shortcut.', zh: '增加快捷操作。' },
      },
    ],
  }

  it('rewrites dependencies to repository catalogs and omits custom patchPack fields', () => {
    const root = tempRoot()
    const pkg = buildManifest({
      root,
      dir: 'demo',
      spec,
      upstreamManifest: {
        name: '@deepseek-ai/demo',
        dependencies: { '@deepseek-ai/cordis': '~4.3.0', zod: '4.6.6' },
        dsh: { client: { platform: 'web', inject: ['@deepseek-ai/dsh-client-locale'] } },
      },
      extraManifests: [],
      patchText:
        "- id: demo\n  disabled: true\n- insert:\n    - id: patch-pack-demo\n      name: '@dsh-patch-pack/demo/sub'\n",
    }) as {
      name: string
      version: string
      engines: { dsh: string }
      dependencies: Record<string, string>
      dsh: Record<string, unknown>
      exports: Record<string, unknown>
    }

    expect(pkg.name).toBe('@dsh-patch-pack/demo')
    expect(pkg.version).toBe('9.9.9')
    expect(pkg.engines.dsh).toBe('0.4.0-rc.1')
    expect(pkg.dependencies).toEqual({ zod: 'catalog:runtime' })
    expect(pkg.dsh.patchPack).toBeUndefined()
    expect(pkg.dsh.bundle).toEqual({ patch: './cordis.patch.yml' })
    expect(pkg.exports['./sub']).toEqual({ types: './lib/sub.d.ts', default: './lib/sub.js' })
  })

  it('rewrites extra-source imports relative to target depth and distinguishes type-only imports', () => {
    const extra: PackageSpec['extraSources'][number] = {
      package: '@deepseek-ai/dsh-exec-host-ssh',
      from: 'src',
      to: 'src/ssh',
      renames: [
        { from: '@deepseek-ai/dsh-exec-host', to: 'src/types.ts', kind: 'type' },
        { from: '@deepseek-ai/dsh-exec-host', to: 'src/protocol.ts', kind: 'value' },
      ],
      replacements: [
        {
          path: 'src/ssh/bootstrap/daemon.ts',
          from: '@deepseek-ai/dsh-exec-host/daemon.js',
          to: '@dsh-patch-pack/dsh-exec-host/daemon.js',
        },
      ],
    }
    const input = [
      "import { A } from '@deepseek-ai/dsh-exec-host'",
      "import type { B } from '@deepseek-ai/dsh-exec-host'",
      "const p = import.meta.resolve('@deepseek-ai/dsh-exec-host/daemon.js')",
    ].join('\n')
    const out = rewriteImportText(input, '/pkg/src/ssh/bootstrap/daemon.ts', '/pkg', extra)
    expect(out.split('\n')[0]).toBe("import { A } from '../../protocol.ts'")
    expect(out.split('\n')[1]).toBe("import type { B } from '../../types.ts'")
    expect(out.split('\n')[2]).toContain('@deepseek-ai/dsh-exec-host/daemon.js')
  })

  it('has real patches.json schema coverage for every child package on disk', () => {
    const cfg = JSON.parse(readFileSync(join(process.cwd(), 'patches.json'), 'utf8'))
    for (const [dir, entry] of Object.entries(cfg.packages) as Array<
      [
        string,
        {
          upstream: string
          label: { en: string; zh: string }
          features: Array<{ title: { en: string } }>
          extraSources: Array<{ package: string }>
        },
      ]
    >) {
      expect(cfg.upstream[entry.upstream]).toBeDefined()
      expect(entry.label.en.length).toBeGreaterThan(0)
      expect(entry.label.zh.length).toBeGreaterThan(0)
      expect(entry.features.length).toBeGreaterThan(0)
      for (const extra of entry.extraSources) expect(cfg.upstream[extra.package]).toBeDefined()
      expect(existsSync(join(process.cwd(), 'packages', dir))).toBe(true)
    }
  })
})
