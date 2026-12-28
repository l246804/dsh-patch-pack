import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vite-plus/test'
import { composeEdits, installPatch, readPatchState, restorePatch, patchStatuses } from '../patch-store.ts'
import type { PatchEdit, PatchListEntry } from '../patch-types.ts'

function sha(value: string | Buffer): string {
  return createHash('sha256').update(value).digest('hex')
}

function edit(start: number, end: number, replacement: string): PatchEdit {
  return {
    package: '@deepseek-ai/dsh-demo',
    path: 'lib/index.js',
    beforeSha256: sha('abcdef'),
    start,
    end,
    artifact: replacement,
    sha256: sha(replacement),
  }
}

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'dsh-patch-pack-'))
  const install = join(root, 'install')
  const stateDir = join(root, 'home', 'dsh-patch-pack')
  mkdirSync(join(install, 'node_modules/@deepseek-ai/dsh-demo/lib'), { recursive: true })
  writeFileSync(join(install, 'package.json'), JSON.stringify({ name: '@deepseek-ai/dsh', version: '0.4.0-rc.1' }))
  writeFileSync(join(install, 'node_modules/@deepseek-ai/dsh-demo/lib/index.js'), 'abcdef')
  const patch: PatchListEntry = {
    id: 'demo',
    packageName: '@dsh-patch-pack/demo',
    dsh: '0.4.0-rc.1',
    title: 'Demo patch',
    description: 'Changes the demo file.',
    targets: ['@deepseek-ai/dsh-demo'],
    conflictsWith: [],
    edits: [edit(0, 3, 'XYZ')],
  }
  return {
    installDir: install,
    stateDir,
    patch,
    target: join(install, 'node_modules/@deepseek-ai/dsh-demo/lib/index.js'),
    readArtifact: (_patch: PatchListEntry, item: PatchEdit) => Buffer.from(item.artifact),
  }
}

describe('patch store', () => {
  it('installs and restores one patch from the original baseline', () => {
    const f = fixture()
    const statuses = installPatch('demo', { ...f, patches: [f.patch] })
    expect(readFileSync(f.target, 'utf8')).toBe('XYZdef')
    expect(statuses[0]?.installed).toBe(true)
    expect(readPatchState(f.stateDir).installedPatches).toEqual(['demo'])

    restorePatch('demo', { ...f, patches: [f.patch] })
    expect(readFileSync(f.target, 'utf8')).toBe('abcdef')
    expect(readPatchState(f.stateDir).installedPatches).toEqual([])
  })

  it('writes nothing when the baseline hash does not match', () => {
    const f = fixture()
    writeFileSync(f.target, 'changed')
    expect(() => installPatch('demo', { ...f, patches: [f.patch] })).toThrow('baseline hash mismatch')
    expect(readFileSync(f.target, 'utf8')).toBe('changed')
    expect(readPatchState(f.stateDir).installedPatches).toEqual([])
  })

  it('removes a file whose baseline did not exist when the patch is restored', () => {
    const f = fixture()
    rmSync(f.target)
    const patch = {
      ...f.patch,
      edits: [{ ...f.patch.edits[0], beforeSha256: null, start: 0, end: 0 }],
    }
    installPatch('demo', { ...f, patches: [patch] })
    expect(readFileSync(f.target, 'utf8')).toBe('XYZ')

    restorePatch('demo', { ...f, patches: [patch] })
    expect(existsSync(f.target)).toBe(false)
  })

  it('rejects a DSH version mismatch before writing', () => {
    const f = fixture()
    writeFileSync(join(f.installDir, 'package.json'), JSON.stringify({ version: '9.9.9' }))
    expect(() => installPatch('demo', { ...f, patches: [f.patch] })).toThrow('version mismatch')
    expect(readFileSync(f.target, 'utf8')).toBe('abcdef')
  })

  it('is idempotent for repeated install and restore calls', () => {
    const f = fixture()
    installPatch('demo', { ...f, patches: [f.patch] })
    installPatch('demo', { ...f, patches: [f.patch] })
    expect(readFileSync(f.target, 'utf8')).toBe('XYZdef')
    restorePatch('demo', { ...f, patches: [f.patch] })
    restorePatch('demo', { ...f, patches: [f.patch] })
    expect(readFileSync(f.target, 'utf8')).toBe('abcdef')
  })

  it('composes disjoint edits and rejects overlap', () => {
    const read = (item: PatchEdit) => Buffer.from(item.artifact)
    expect(composeEdits(Buffer.from('abcdef'), [edit(4, 6, 'YZ'), edit(0, 1, 'X')], read).toString()).toBe('XbcdYZ')
    expect(() => composeEdits(Buffer.from('abcdef'), [edit(0, 3, 'X'), edit(2, 4, 'Y')], read)).toThrow('overlapping')
  })

  it('resolves official packages hoisted beside @deepseek-ai/dsh without touching nested node_modules', () => {
    const f = fixture()
    const runtimeRoot = f.installDir
    rmSync(runtimeRoot, { recursive: true, force: true })
    const hoistedInstall = join(runtimeRoot, 'node_modules/@deepseek-ai/dsh')
    const hoistedTarget = join(runtimeRoot, 'node_modules/@deepseek-ai/dsh-demo/lib/index.js')
    mkdirSync(join(hoistedInstall), { recursive: true })
    mkdirSync(join(hoistedTarget, '..'), { recursive: true })
    writeFileSync(
      join(hoistedInstall, 'package.json'),
      JSON.stringify({ name: '@deepseek-ai/dsh', version: '0.4.0-rc.1' }),
    )
    writeFileSync(join(hoistedTarget, '../../package.json'), JSON.stringify({ name: '@deepseek-ai/dsh-demo' }))
    writeFileSync(hoistedTarget, 'abcdef')

    const options = { ...f, installDir: hoistedInstall, patches: [f.patch] }
    installPatch('demo', options)
    expect(readFileSync(hoistedTarget, 'utf8')).toBe('XYZdef')
    expect(existsSync(join(hoistedInstall, 'node_modules'))).toBe(false)

    restorePatch('demo', options)
    expect(readFileSync(hoistedTarget, 'utf8')).toBe('abcdef')
  })

  it('refuses to write official files inside a packaged app.asar and flags them read-only in statuses', () => {
    const root = mkdtempSync(join(tmpdir(), 'dsh-patch-asar-'))
    try {
      const install = join(root, 'resources/app.asar/node_modules/@deepseek-ai/dsh')
      const target = join(install, 'node_modules/@deepseek-ai/dsh-demo/lib/index.js')
      const stateDir = join(root, 'state')
      mkdirSync(join(target, '..'), { recursive: true })
      writeFileSync(join(install, 'package.json'), JSON.stringify({ name: '@deepseek-ai/dsh', version: '0.4.0-rc.1' }))
      writeFileSync(target, 'abcdef')
      const base = fixture()
      const options = { ...base, installDir: install, stateDir, patches: [base.patch] }

      expect(() => installPatch('demo', options)).toThrow(/app\.asar/)
      expect(readFileSync(target, 'utf8')).toBe('abcdef')
      expect(existsSync(join(stateDir, 'state.json'))).toBe(false)
      expect(existsSync(join(stateDir, 'baseline'))).toBe(false)
      expect(patchStatuses(options)).toEqual([
        {
          id: 'demo',
          title: 'Demo patch',
          description: 'Changes the demo file.',
          dsh: '0.4.0-rc.1',
          targets: ['@deepseek-ai/dsh-demo'],
          installed: false,
          readOnlyReason: 'asar',
        },
      ])
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('reports the patch list and installed state together', () => {
    const f = fixture()
    installPatch('demo', { ...f, patches: [f.patch] })
    expect(patchStatuses({ ...f, patches: [f.patch] })).toEqual([
      {
        id: 'demo',
        title: 'Demo patch',
        description: 'Changes the demo file.',
        dsh: '0.4.0-rc.1',
        targets: ['@deepseek-ai/dsh-demo'],
        installed: true,
      },
    ])
  })
})
