import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vite-plus/test'
import { composeEdits, installPatch, readPatchState, restorePatch, patchStatuses } from '../src/patch-store.ts'
import type { PatchEdit, PatchListEntry } from '../src/patch-types.ts'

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
