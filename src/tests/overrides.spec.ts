import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vite-plus/test'
import { applyManagedBlockText } from '../host/block.ts'
import {
  buildSystemPromptText,
  configKey,
  parseBundleOverrides,
  parseOverrideYaml,
  readPairOverridesFromPackage,
} from '../host/overrides.ts'

const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('override discovery', () => {
  it('derives pairs from each child bundle dsh.bundle.patch file without custom manifest fields', () => {
    for (const name of ['dsh-client-ui-workspace', 'dsh-client-ui-sidebar-files', 'dsh-exec-host']) {
      const pkgName = `@dsh-patch-pack/${name}`
      const manifest = JSON.parse(readFileSync(`packages/${name}/package.json`, 'utf8')) as {
        dsh: Record<string, unknown> & { bundle: { patch: string } }
      }
      expect(manifest.dsh.patchPack).toBeUndefined()
      const yaml = readFileSync(`packages/${name}/${manifest.dsh.bundle.patch.replace(/^\.\//, '')}`, 'utf8')
      const derived = parseOverrideYaml(pkgName, yaml)
      expect(derived.length).toBeGreaterThan(0)
      for (const pair of derived) expect(pair.target).not.toBe(pair.row)
    }
  })

  it('reads pairs from an installed package whose dsh.bundle.patch starts with ./', () => {
    const anchorDir = mkdtempSync(join(tmpdir(), 'dpp-overrides-'))
    tempDirs.push(anchorDir)
    const pkgDir = join(anchorDir, 'node_modules', '@dsh-patch-pack', 'demo')
    mkdirSync(pkgDir, { recursive: true })
    writeFileSync(
      join(pkgDir, 'package.json'),
      JSON.stringify({
        name: '@dsh-patch-pack/demo',
        version: '1.0.0',
        dsh: { bundle: { patch: './cordis.patch.yml' } },
      }),
    )
    writeFileSync(
      join(pkgDir, 'cordis.patch.yml'),
      "- id: demo-official\n  disabled: true\n- insert:\n    - id: patch-pack-demo\n      name: '@dsh-patch-pack/demo'\n",
    )
    writeFileSync(join(anchorDir, 'package.json'), JSON.stringify({ name: 'test-profile' }))

    expect(readPairOverridesFromPackage('@dsh-patch-pack/demo', anchorDir)).toEqual([
      { target: 'demo-official', row: 'patch-pack-demo' },
    ])
  })

  it('pairs disabled rows with inserted rows of this package only', () => {
    const pairs = parseBundleOverrides('@dsh-patch-pack/demo', [
      { id: 'other-plugin', disabled: true },
      { insert: [{ id: 'patch-pack-other', name: '@dsh-patch-pack/other' }] },
      { insert: [{ id: 'patch-pack-demo', name: '@dsh-patch-pack/demo/sub' }] },
    ])
    expect(pairs).toEqual([{ target: 'other-plugin', row: 'patch-pack-demo' }])
  })
})

describe('profile managed block text editing', () => {
  it('appends an isolated managed block without touching user lines or comments', () => {
    const original = `# user header comment
- id: exec-host-ssh-config
  config:
    handlePrefix: 'office-'
`
    const next = applyManagedBlockText(original, [{ target: 'exec-host', row: 'patch-pack-exec-host' }])
    expect(next).toContain('# user header comment')
    expect(next).toContain("handlePrefix: 'office-'")
    expect(next).toContain('dsh-patch-pack managed replacements')
    expect(next).toContain('id: exec-host')
    expect(next).toContain('disabled: true')
  })

  it('is idempotent and removes cleanly when all replacements turn off', () => {
    const original = `- id: foo\n  disabled: true\n`
    const once = applyManagedBlockText(original, [
      { target: 'exec-host', row: 'patch-pack-exec-host' },
      { target: 'exec-host', row: 'patch-pack-exec-host' },
    ])
    const twice = applyManagedBlockText(once, [{ target: 'exec-host', row: 'patch-pack-exec-host' }])
    expect(twice).toBe(once)
    expect(once.match(/id: exec-host/g)).toHaveLength(1)

    const cleared = applyManagedBlockText(once, [])
    expect(cleared).not.toContain('dsh-patch-pack managed replacements')
    expect(cleared).toContain('id: foo')
    expect(cleared).toBe(original)
  })

  it('replaces stale entries inside an existing managed block', () => {
    const once = applyManagedBlockText('', [{ target: 'old-row', row: 'patch-pack-old' }])
    const next = applyManagedBlockText(once, [{ target: 'new-row', row: 'patch-pack-new' }])
    expect(next).not.toContain('old-row')
    expect(next).toContain('new-row')
  })
})

describe('system prompt and config comparison', () => {
  it('names active row ids and synchronization rules in the prompt', () => {
    const text = buildSystemPromptText([
      { packageName: '@dsh-patch-pack/dsh-exec-host', target: 'exec-host', row: 'patch-pack-exec-host' },
    ])
    expect(text).toContain('exec-host')
    expect(text).toContain('patch-pack-exec-host')
    expect(text).toContain('@dsh-patch-pack/dsh-exec-host')
    expect(text).toContain('BOTH directions')
  })

  it('produces stable keys regardless of object key order', () => {
    expect(configKey({ b: 1, a: { d: 2, c: 3 } })).toBe(configKey({ a: { c: 3, d: 2 }, b: 1 }))
    expect(configKey({ a: 1 })).not.toBe(configKey({ a: 2 }))
  })
})
