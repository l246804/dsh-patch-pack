import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { installDirFromProfile } from '../index.ts'
import { installPatch, restorePatch } from '../patch-store.ts'

vi.mock('../patch-store.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../patch-store.ts')>()
  return {
    ...actual,
    installPatch: vi.fn(actual.installPatch),
    restorePatch: vi.fn(actual.restorePatch),
  }
})

describe('patch control install directory', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.clearAllMocks()
  })

  it('derives the install directory from profileContext even when DSH_INSTALL_DIR is not set on the host process', () => {
    vi.stubEnv('DSH_INSTALL_DIR', undefined)
    const installDir = '/opt/dsh/lib/node_modules/@deepseek-ai/dsh'
    const anchor = join(installDir, 'package.json')
    expect(installDirFromProfile({ installAnchor: anchor })).toBe(installDir)
  })

  it('falls back to DSH_INSTALL_DIR when profileContext is absent', () => {
    vi.stubEnv('DSH_INSTALL_DIR', '/opt/from-env/@deepseek-ai/dsh')
    expect(installDirFromProfile(undefined)).toBe('/opt/from-env/@deepseek-ai/dsh')
    vi.stubEnv('DSH_INSTALL_DIR', '')
    expect(installDirFromProfile(undefined)).toBeUndefined()
  })

  it('rejects non-POST methods and missing ids on patch actions and returns 404 elsewhere', async () => {
    const { createPatchResource } = await import('../index.ts')
    const resource = createPatchResource(undefined)
    expect((await resource(new Request('http://localhost/api/dsh-patch-pack/install'))).status).toBe(405)
    const missingId = await resource(new Request('http://localhost/api/dsh-patch-pack/install', { method: 'POST' }))
    expect(missingId.status).toBe(400)
    expect(await missingId.json()).toEqual({ error: 'missing patch id' })
    expect((await resource(new Request('http://localhost/api/dsh-patch-pack/unknown'))).status).toBe(404)
  })

  it('returns patch list and installed state from state.json', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dsh-patch-state-'))
    try {
      const home = join(dir, 'home')
      mkdirSync(join(home, 'dsh-patch-pack'), { recursive: true })
      writeFileSync(join(home, 'dsh-patch-pack', 'state.json'), JSON.stringify({ installedPatches: ['dsh-exec-host'] }))
      vi.stubEnv('DSH_HOME', home)
      const { createPatchResource } = await import('../index.ts')
      const res = await createPatchResource(dir)(new Request('http://localhost/api/dsh-patch-pack/state'))
      expect(res.status).toBe(200)
      const body = (await res.json()) as { id: string; installed: boolean }[]
      expect(body.map((p) => p.id)).toEqual(['dsh-client-ui-sidebar-files', 'dsh-client-ui-workspace', 'dsh-exec-host'])
      expect(body.find((p) => p.id === 'dsh-exec-host')?.installed).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('passes the profile-derived installDir to installPatch and restorePatch', async () => {
    vi.mocked(installPatch).mockReturnValue([] as never)
    vi.mocked(restorePatch).mockReturnValue([] as never)
    const { createPatchResource } = await import('../index.ts')
    const resource = createPatchResource('/custom/dsh/install')
    await resource(new Request('http://localhost/api/dsh-patch-pack/install?id=dsh-exec-host', { method: 'POST' }))
    await resource(new Request('http://localhost/api/dsh-patch-pack/restore?id=dsh-exec-host', { method: 'POST' }))
    expect(installPatch).toHaveBeenCalledWith(
      'dsh-exec-host',
      expect.objectContaining({ installDir: '/custom/dsh/install' }),
    )
    expect(restorePatch).toHaveBeenCalledWith(
      'dsh-exec-host',
      expect.objectContaining({ installDir: '/custom/dsh/install' }),
    )
  })
})
