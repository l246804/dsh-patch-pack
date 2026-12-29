import { readFileSync } from 'node:fs'
import { AsyncResource } from 'node:async_hooks'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-app-boot'
import type {} from '@deepseek-ai/dsh-plugin-manager'
import type {} from '@deepseek-ai/dsh-hmr'
import type {} from '@deepseek-ai/dsh-system-prompt'
import { CATALOG } from '../catalog.ts'
import {
  readPairOverridesFromPackage,
  buildSystemPromptText,
  type ActiveOverride,
  type OverridePair,
} from './overrides.ts'
import { writeManagedBlockFile } from './block.ts'
import { ConfigSynchronizer } from './sync.ts'

const rootScope = new AsyncResource('dsh-patch-pack:root')
const outOfBand = (fn: () => void) => rootScope.runInAsyncScope(fn)

export class OverrideRuntime {
  private readonly ctx: Context
  private readonly syncer: ConfigSynchronizer
  private activeBundles = new Set<string>()
  private pairs: OverridePair[] = []
  private activeView: ActiveOverride[] = []
  private disposed = false
  private reconcileBusy = false
  private reconcileAgain = false
  private refreshTimer: ReturnType<typeof setTimeout> | undefined
  private configTimer: ReturnType<typeof setTimeout> | undefined
  private readonly disposers: Array<() => void> = []

  constructor(ctx: Context) {
    this.ctx = ctx
    this.syncer = new ConfigSynchronizer(ctx)
  }

  start(): void {
    this.disposers.push(
      this.ctx.on('plugin-manager/changed', () => outOfBand(() => this.scheduleRefresh(400))),
      this.ctx.on('app-boot/config-reload', () =>
        outOfBand(() => {
          this.scheduleRefresh(500)
          this.scheduleConfig(300)
        }),
      ),
      this.ctx.on('loader/config-update', () => outOfBand(() => this.scheduleConfig(300))),
      this.ctx.on('internal/commit', () => outOfBand(() => this.scheduleConfig(300))),
    )
    this.ctx.inject(['systemPrompt'], (scope) =>
      scope.systemPrompt.section({
        name: 'dsh-patch-pack:replacements',
        order: 3050,
        text: () => buildSystemPromptText(this.activeView),
      }),
    )
    outOfBand(() => {
      void (async () => {
        await this.refreshActiveBundles()
        await this.reconcileBlock()
        this.scheduleConfig(1200)
      })()
    })
  }

  dispose(): void {
    this.disposed = true
    if (this.refreshTimer) clearTimeout(this.refreshTimer)
    if (this.configTimer) clearTimeout(this.configTimer)
    for (const d of this.disposers.splice(0)) d()
  }

  private scheduleRefresh(delay: number): void {
    if (this.disposed) return
    if (this.refreshTimer) clearTimeout(this.refreshTimer)
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = undefined
      outOfBand(() => void this.reconcileCycle())
    }, delay)
    this.refreshTimer.unref?.()
  }

  private async reconcileCycle(): Promise<void> {
    if (this.disposed) return
    if (this.reconcileBusy) {
      this.reconcileAgain = true
      return
    }
    this.reconcileBusy = true
    try {
      do {
        this.reconcileAgain = false
        await this.refreshActiveBundles()
        await this.reconcileBlock()
      } while (this.reconcileAgain && !this.disposed)
    } finally {
      this.reconcileBusy = false
    }
    this.scheduleConfig(300)
  }

  private scheduleConfig(delay: number): void {
    if (this.disposed) return
    if (this.configTimer) clearTimeout(this.configTimer)
    this.configTimer = setTimeout(() => {
      this.configTimer = undefined
      outOfBand(() => {
        void this.syncer.runAll(this.pairs).catch(() => {})
      })
    }, delay)
    this.configTimer.unref?.()
  }

  private async refreshActiveBundles(): Promise<void> {
    const names = CATALOG.map((e) => e.packageName)
    const next = new Set<string>()
    try {
      const pm = this.ctx.get('pluginManager')
      if (pm) {
        const list = await pm.listBundles({ names })
        for (const item of list) if (item.installed && item.enabled) next.add(item.name)
        this.activeBundles = next
        return
      }
    } catch {
      /* Fall back to manifest. */
    }
    try {
      const raw = JSON.parse(readFileSync(join(this.ctx.profileContext.dir, 'package.json'), 'utf8')) as {
        dsh?: { profile?: { bundles?: string[] } }
      }
      for (const name of raw.dsh?.profile?.bundles ?? []) if (names.includes(name)) next.add(name)
      this.activeBundles = next
    } catch {
      /* Keep previous set. */
    }
  }

  private async reconcileBlock(): Promise<void> {
    if (this.disposed) return
    try {
      const view: ActiveOverride[] = []
      for (const packageName of this.activeBundles) {
        for (const pair of readPairOverridesFromPackage(packageName, this.ctx.profileContext.dir)) {
          view.push({ packageName, ...pair })
        }
      }
      this.activeView = view
      this.pairs = view.map(({ target, row }) => ({ target, row }))
      const hmr = this.ctx.get('hmr')
      const update = () => writeManagedBlockFile(this.ctx.profileContext.patchPath, this.pairs)
      // Serialize profile patch writes with official HMR exclusivity to avoid clobbering configEditor.
      const changed = await (hmr ? hmr.runExclusive(update) : update())
      if (changed && !hmr) await this.refreshInclude()
    } catch (err) {
      this.ctx.logger.warn('dsh-patch-pack: failed to update managed block: %o', err)
    }
    this.scheduleConfig(1500)
  }

  private async refreshInclude(): Promise<void> {
    const entry = [...this.ctx.loader.entries()].find((e) => e.options.id === 'include')
    const subtree = entry?.subtree as import('@deepseek-ai/cordis-plugin-include').Include | undefined
    await subtree?.refresh()
  }
}
