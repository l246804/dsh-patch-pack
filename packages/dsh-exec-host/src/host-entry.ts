import type { Context } from '@deepseek-ai/cordis'
import { ExecHostRegistry } from './index.ts'
import type { Config as ExecHostConfig } from './index.ts'

export const name = 'exec-host'
export const Config = ExecHostRegistry.Config

/**
 * Mount ExecHostRegistry once any previous provider of `execHosts` has finished
 * unregistering. Loader `Group.update` starts replacement rows concurrently with
 * disposing the rows they replace, while Cordis keeps a stopped service in its
 * registry until its dependents release it; waiting on `internal/service` keeps
 * the two providers from ever registering `execHosts` at the same time.
 */
export function apply(ctx: Context, config: ExecHostConfig): void {
  if (ctx.get('execHosts', false) === undefined) {
    ctx.plugin(ExecHostRegistry, config)
    return
  }
  ctx.effect(() => {
    const disposeListener = ctx.on('internal/service', (service: string) => {
      if (service !== 'execHosts') return
      if (ctx.get('execHosts', false) !== undefined) return
      disposeListener()
      ctx.plugin(ExecHostRegistry, config)
    })
    return () => {
      disposeListener()
    }
  }, 'dsh-patch-pack.exec-host-handoff')
}
