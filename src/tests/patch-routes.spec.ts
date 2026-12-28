import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { apply, createPatchHandler, installDirFromProfile } from '../index.ts'
import { installPatch, restorePatch } from '../patch-store.ts'

vi.mock('../patch-store.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../patch-store.ts')>()
  return {
    ...actual,
    installPatch: vi.fn(actual.installPatch),
    restorePatch: vi.fn(actual.restorePatch),
  }
})

interface RegisteredFetchRoute {
  path: string
  methods: readonly string[]
  requestBody: 'buffered' | 'streaming'
  fetch: (request: Request) => Promise<Response>
}

function fakeContext(onRegister?: (route: RegisteredFetchRoute) => void) {
  const routes: RegisteredFetchRoute[] = []
  const ctx = {
    connection: {
      fetch: {
        register: (route: RegisteredFetchRoute) => {
          onRegister?.(route)
          routes.push(route)
          return Promise.resolve(() => Promise.resolve())
        },
      },
    },
    get: () => undefined,
    effect: (callback: () => unknown) => {
      callback()
    },
  }
  return { ctx, routes }
}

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

  it('rejects non-POST methods on patch actions with 405 JSON and an Allow header, and returns 404 elsewhere', async () => {
    const handle = createPatchHandler(undefined)
    const getInstall = await handle(new Request('http://localhost/api/dsh-patch-pack/install'))
    expect(getInstall.status).toBe(405)
    expect(getInstall.headers.get('allow')).toBe('POST')
    expect(await getInstall.json()).toMatchObject({ code: 'method-not-allowed' })

    const postState = await handle(new Request('http://localhost/api/dsh-patch-pack/state', { method: 'POST' }))
    expect(postState.status).toBe(405)
    expect(postState.headers.get('allow')).toBe('GET')

    const missingId = await handle(new Request('http://localhost/api/dsh-patch-pack/install', { method: 'POST' }))
    expect(missingId.status).toBe(400)
    expect(await missingId.json()).toMatchObject({ error: 'missing patch id' })
    expect((await handle(new Request('http://localhost/api/dsh-patch-pack/unknown'))).status).toBe(404)
  })

  it('registers state, install, and restore on connection.fetch so POST requests never hit webServer resource 405', async () => {
    vi.mocked(installPatch).mockReturnValue([] as never)
    vi.mocked(restorePatch).mockReturnValue([] as never)
    const webServerRegister = vi.fn()
    const { ctx, routes } = fakeContext()
    apply(Object.assign(ctx, { webServer: { register: webServerRegister } }) as never)

    expect(webServerRegister).not.toHaveBeenCalled()
    expect(routes.map((route) => [route.path, [...route.methods]])).toEqual([
      ['/api/dsh-patch-pack/state', ['GET']],
      ['/api/dsh-patch-pack/install', ['GET', 'POST']],
      ['/api/dsh-patch-pack/restore', ['GET', 'POST']],
    ])

    for (const route of routes) {
      const idPart = route.path.endsWith('/state') ? '' : '?id=dsh-exec-host'
      const method = route.path.endsWith('/state') ? 'GET' : 'POST'
      const response = await route.fetch(new Request(`http://dsh-app${route.path}${idPart}`, { method }))
      expect(response.status).toBe(200)
      expect(response.headers.get('content-type')).toContain('application/json')
      expect(Array.isArray(await response.json())).toBe(true)
    }
  })

  it('returns patch list and installed state from state.json', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dsh-patch-state-'))
    try {
      const home = join(dir, 'home')
      mkdirSync(join(home, 'dsh-patch-pack'), { recursive: true })
      writeFileSync(join(home, 'dsh-patch-pack', 'state.json'), JSON.stringify({ installedPatches: ['dsh-exec-host'] }))
      vi.stubEnv('DSH_HOME', home)
      const res = await createPatchHandler(dir)(new Request('http://localhost/api/dsh-patch-pack/state'))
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
    const handle = createPatchHandler('/custom/dsh/install')
    await handle(new Request('http://localhost/api/dsh-patch-pack/install?id=dsh-exec-host', { method: 'POST' }))
    await handle(new Request('http://localhost/api/dsh-patch-pack/restore?id=dsh-exec-host', { method: 'POST' }))
    expect(installPatch).toHaveBeenCalledWith(
      'dsh-exec-host',
      expect.objectContaining({ installDir: '/custom/dsh/install' }),
    )
    expect(restorePatch).toHaveBeenCalledWith(
      'dsh-exec-host',
      expect.objectContaining({ installDir: '/custom/dsh/install' }),
    )
  })

  it('returns machine-readable codes on unknown patch and install failures', async () => {
    const { installPatch: realInstall } = await vi.importActual<typeof import('../patch-store.ts')>('../patch-store.ts')
    vi.mocked(installPatch).mockImplementation(realInstall)
    const handle = createPatchHandler('/custom/dsh/install')
    const unknown = await handle(
      new Request('http://localhost/api/dsh-patch-pack/install?id=not-a-real-patch', { method: 'POST' }),
    )
    expect(unknown.status).toBe(400)
    expect((await unknown.json()).error).toBe('unknown patch: not-a-real-patch')

    vi.mocked(installPatch).mockImplementation(() => {
      throw new Error('baseline hash mismatch for @deepseek-ai/dsh-demo/lib/index.js')
    })
    const failed = await handle(
      new Request('http://localhost/api/dsh-patch-pack/install?id=dsh-exec-host', { method: 'POST' }),
    )
    expect(failed.status).toBe(400)
    expect(await failed.json()).toMatchObject({
      error: 'baseline hash mismatch for @deepseek-ai/dsh-demo/lib/index.js',
    })
  })
})
