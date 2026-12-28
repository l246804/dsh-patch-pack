import type { Context } from '@deepseek-ai/cordis'
import { installPatch, patchStatuses, restorePatch } from './patch-store.ts'

/** The main package is the only DSH plugin; it renders the Plugins page patch list. */
export const name = 'dsh-patch-pack'
export const inject = ['webServer']

interface WebResourceRoute {
  kind: 'prefix'
  path: string
  auth: 'required'
  resource: (request: Request) => Promise<Response>
}

interface ControlServer {
  register(route: WebResourceRoute): () => void
}

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } })
}

export function apply(ctx: Context): void {
  const server = (ctx as unknown as { webServer: ControlServer }).webServer
  const resource = async (request: Request): Promise<Response> => {
    const url = new URL(request.url)
    try {
      if (url.pathname === '/api/dsh-patch-pack/state') return json(patchStatuses())
      if (url.pathname === '/api/dsh-patch-pack/install' || url.pathname === '/api/dsh-patch-pack/restore') {
        if (request.method !== 'POST') return json({ error: 'method not allowed' }, 405)
        const id = url.searchParams.get('id')
        if (id === null) return json({ error: 'missing patch id' }, 400)
        return json(url.pathname.endsWith('/install') ? installPatch(id) : restorePatch(id))
      }
      return new Response('not found', { status: 404 })
    } catch (error) {
      return json({ error: (error as Error).message }, 400)
    }
  }
  ctx.effect(
    () => server.register({ kind: 'prefix', path: '/api/dsh-patch-pack', auth: 'required', resource }),
    'dsh-patch-pack: Patch control routes',
  )
}
