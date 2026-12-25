import { createRequire } from 'node:module'
import { dirname } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { disableFeature, enableFeature, featureStatuses, loadFeaturesFromDirs } from '../../../tools/file-patch.ts'

/** The main package is the only DSH plugin; it renders the Plugins page controls. */
export const name = 'dsh-patch-pack'
export const inject = ['webServer']

const FEATURE_PACKAGES = [
  '@dsh-patch-pack/dsh-client-ui-chat',
  '@dsh-patch-pack/dsh-client-ui-sidebar-files',
  '@dsh-patch-pack/dsh-client-ui-workspace',
  '@dsh-patch-pack/dsh-exec-host',
]
const require = createRequire(import.meta.url)

function featureDirs(): string[] {
  return FEATURE_PACKAGES.flatMap((name) => {
    try {
      return [dirname(require.resolve(`${name}/package.json`))]
    } catch {
      return []
    }
  })
}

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
    const features = loadFeaturesFromDirs(featureDirs())
    if (url.pathname === '/api/dsh-patch-pack/state') return json(featureStatuses(features))
    if (url.pathname === '/api/dsh-patch-pack/install') return json({ count: features.length })
    if (url.pathname === '/api/dsh-patch-pack/toggle') {
      const id = url.searchParams.get('id')
      const enabled = url.searchParams.get('enabled') === 'true'
      if (id === null) return json({ error: 'missing feature id' }, 400)
      try {
        if (enabled) enableFeature(id, { features })
        else disableFeature(id, { features })
        return json(featureStatuses(features))
      } catch (error) {
        return json({ error: (error as Error).message }, 400)
      }
    }
    return new Response('not found', { status: 404 })
  }
  ctx.effect(
    () => server.register({ kind: 'prefix', path: '/api/dsh-patch-pack', auth: 'required', resource }),
    'dsh-patch-pack: Feature control routes',
  )
}
