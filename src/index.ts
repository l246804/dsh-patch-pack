import type { Context } from '@deepseek-ai/cordis'
import { dirname } from 'node:path'
import { installPatch, PatchStoreError, patchStatuses, restorePatch } from './patch-store.ts'

/** The main package is the only DSH plugin; it renders the Plugins page patch list. */
export const name = 'dsh-patch-pack'
export const inject = ['connection', 'profileContext']

interface ProfileContext {
  readonly installAnchor: string
}

interface ConnectionFetchRoute {
  path: string
  methods: readonly string[]
  requestBody: 'buffered'
  fetch: (request: Request) => Promise<Response>
}

interface ConnectionHandle {
  fetch: {
    register(route: ConnectionFetchRoute): () => Promise<void>
  }
}

/** Derive the DSH installation directory from the profile's install anchor (same rule as shell-env). */
export function installDirFromProfile(profile: ProfileContext | undefined): string | undefined {
  if (profile?.installAnchor) return dirname(profile.installAnchor)
  const fromEnv = process.env.DSH_INSTALL_DIR
  return fromEnv === undefined || fromEnv === '' ? undefined : fromEnv
}

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

function methodNotAllowed(allow: string): Response {
  return new Response(JSON.stringify({ code: 'method-not-allowed', error: 'method not allowed' }), {
    status: 405,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', allow },
  })
}

export function createPatchHandler(installDir: string | undefined): (request: Request) => Promise<Response> {
  const options = installDir === undefined ? {} : { installDir }
  return async (request: Request): Promise<Response> => {
    const url = new URL(request.url)
    try {
      if (url.pathname === '/api/dsh-patch-pack/state') {
        if (request.method !== 'GET' && request.method !== 'HEAD') return methodNotAllowed('GET')
        return json(patchStatuses(options))
      }
      if (url.pathname === '/api/dsh-patch-pack/install' || url.pathname === '/api/dsh-patch-pack/restore') {
        if (request.method !== 'POST') return methodNotAllowed('POST')
        const id = url.searchParams.get('id')
        if (id === null) return json({ code: 'missing-id', error: 'missing patch id' }, 400)
        return json(url.pathname.endsWith('/install') ? installPatch(id, options) : restorePatch(id, options))
      }
      return new Response('not found', { status: 404 })
    } catch (error) {
      const code = error instanceof PatchStoreError ? error.code : 'patch-failed'
      return json({ code, error: (error as Error).message }, 400)
    }
  }
}

export function apply(ctx: Context): void {
  const profile = (ctx as unknown as { get(name: string): ProfileContext | undefined }).get('profileContext')
  const handle = createPatchHandler(installDirFromProfile(profile))
  const connection = (ctx as unknown as { connection: ConnectionHandle }).connection
  ctx.effect(
    () =>
      connection.fetch.register({
        path: '/api/dsh-patch-pack/state',
        methods: ['GET'],
        requestBody: 'buffered',
        fetch: handle,
      }),
    'dsh-patch-pack: state route',
  )
  for (const action of ['install', 'restore'] as const) {
    ctx.effect(
      () =>
        connection.fetch.register({
          path: `/api/dsh-patch-pack/${action}`,
          methods: ['GET', 'POST'],
          requestBody: 'buffered',
          fetch: handle,
        }),
      `dsh-patch-pack: ${action} route`,
    )
  }
}
