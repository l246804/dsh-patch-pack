import { existsSync, readFileSync } from 'node:fs'
import { rename, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { AsyncResource } from 'node:async_hooks'
import { join } from 'node:path'
import { parseEntryYaml } from '@deepseek-ai/cordis-plugin-include'
import { isMap, isScalar, isSeq, parseDocument } from 'yaml'
import type { Context } from '@deepseek-ai/cordis'
import { CATALOG } from './catalog.ts'
import {
  applyManagedBlockText,
  buildSystemPromptText,
  configKey,
  parseBundleOverrides,
  type ActiveOverrideView,
  type OverridePair,
} from './overrides.ts'

// Root-bound AsyncResource escapes any HMR AsyncLocalStorage context inherited
// from `app-boot/config-reload` or `loader/config-update` callbacks. Without this,
// deferred timers scheduled inside a reload event still look like nested HMR
// transactions to `hmr.runExclusive` and `configEditor`.
const rootResource = new AsyncResource('dsh-patch-pack:root')

function runOutOfBand<T>(fn: () => T): T {
  return rootResource.runInAsyncScope(fn)
}

interface LoaderEntryLike {
  readonly options: { id?: string; name?: unknown; config?: unknown; disabled?: unknown }
}

interface SystemPromptLike {
  section(section: { name: string; order: number; text: () => string }): () => void
}

interface PluginManagerLike {
  listBundles(options?: {
    names?: string[]
  }): Promise<readonly { name: string; installed: boolean; enabled: boolean }[]>
}

interface ProfileContextLike {
  readonly dir: string
  readonly patchPath: string
  readonly home: string
}

async function writeFileAtomic(target: string, content: string): Promise<void> {
  const tmp = `${target}.dsh-patch-pack-${process.pid}.${Date.now()}.tmp`
  await writeFile(tmp, content, { encoding: 'utf8', mode: 0o600 })
  await rename(tmp, target)
}

function asConfigObject(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (structuredClone(value) as Record<string, unknown>)
    : {}
}

export function readPairOverridesFromPackage(packageName: string, anchorDir: string): OverridePair[] {
  try {
    const require = createRequire(join(anchorDir, 'package.json'))
    const patchPath = require.resolve(`${packageName}/cordis.patch.yml`)
    const pkgPath = require.resolve(`${packageName}/package.json`)
    if (!existsSync(patchPath) || !existsSync(pkgPath)) return []
    const manifest = JSON.parse(readFileSync(pkgPath, 'utf8')) as unknown
    const patches = parseEntryYaml(readFileSync(patchPath, 'utf8')) as Array<Record<string, unknown>>
    return parseBundleOverrides(packageName, patches, manifest)
  } catch {
    return []
  }
}

/**
 * Host-side manager for replacement overrides:
 * - Maintains `disabled: true` for each paired official row inside a marked block at
 *   the end of the profile `cordis.patch.yml` (applied after every bundle patch,
 *   so bundle ordering never matters).
 * - Keeps `options.config` of each official row and its replacement row synchronized
 *   in both directions via `configEditor`, persisted into the profile patch.
 * - Exposes the active mapping to every session's system prompt.
 */
export class OverrideRuntime {
  private readonly ctx: Context
  private readonly profile: ProfileContextLike
  private activeBundleNames = new Set<string>()
  private managedPairs: OverridePair[] = []
  private activeView: readonly ActiveOverrideView[] = []
  private readonly knownConfig = new Map<string, string>()
  private readonly runningPairs = new Set<string>()
  private configSyncBusy = false
  private disposed = false
  private blockWrite: Promise<void> = Promise.resolve()
  private reconcileBusy = false
  private reconcileAgain = false
  private refreshTimer: ReturnType<typeof setTimeout> | undefined
  private configTimer: ReturnType<typeof setTimeout> | undefined
  private readonly disposers: Array<() => void> = []

  constructor(ctx: Context) {
    this.ctx = ctx
    this.profile = (ctx as unknown as { profileContext: ProfileContextLike }).profileContext
  }

  start(): void {
    const ctx = this.ctx as Context & {
      on(event: string, listener: (...args: never[]) => unknown): () => void
    }

    // Schedule everything out-of-band (root ALS context). The official HMR file
    // watcher applies patch file changes itself and then emits `app-boot/config-reload`.
    this.disposers.push(
      ctx.on('plugin-manager/changed', () => runOutOfBand(() => this.scheduleRefresh(400))),
      ctx.on('app-boot/config-reload', () =>
        runOutOfBand(() => {
          this.scheduleRefresh(500)
          this.scheduleConfigCheck(300)
        }),
      ),
      ctx.on('loader/config-update', () => runOutOfBand(() => this.scheduleConfigCheck(300))),
      ctx.on('internal/commit', () => runOutOfBand(() => this.scheduleConfigCheck(300))),
    )

    ctx.inject(['systemPrompt'], (scope) => {
      const sp = (scope as unknown as { systemPrompt: SystemPromptLike }).systemPrompt
      return sp.section({
        name: 'dsh-patch-pack:replacements',
        order: 3050,
        text: () => buildSystemPromptText(this.activeView),
      })
    })

    runOutOfBand(() => {
      void this.initialRefresh()
    })
  }

  private async initialRefresh(): Promise<void> {
    await this.refreshActiveBundles()
    await this.reconcileManagedBlock()
    this.scheduleConfigCheck(1200)
  }

  dispose(): void {
    this.disposed = true
    for (const t of [this.refreshTimer, this.configTimer]) {
      if (t !== undefined) clearTimeout(t)
    }
    for (const dispose of this.disposers.splice(0).reverse()) {
      try {
        dispose()
      } catch {
        // Ignore teardown errors.
      }
    }
  }

  private scheduleRefresh(delayMs: number): void {
    if (this.disposed) return
    if (this.refreshTimer !== undefined) clearTimeout(this.refreshTimer)
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = undefined
      runOutOfBand(() => void this.runReconcileCycle())
    }, delayMs)
    this.refreshTimer.unref?.()
  }

  private async runReconcileCycle(): Promise<void> {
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
        await this.reconcileManagedBlock()
      } while (this.reconcileAgain && !this.disposed)
    } finally {
      this.reconcileBusy = false
    }
    this.scheduleConfigCheck(300)
  }

  private scheduleConfigCheck(delayMs: number): void {
    if (this.disposed) return
    if (this.configTimer !== undefined) clearTimeout(this.configTimer)
    this.configTimer = setTimeout(() => {
      this.configTimer = undefined
      runOutOfBand(() => void this.checkConfigSync())
    }, delayMs)
    this.configTimer.unref?.()
  }

  private async refreshActiveBundles(): Promise<void> {
    const pm = this.ctx.get('pluginManager', false) as PluginManagerLike | undefined
    const catalogNames = CATALOG.map((entry) => entry.packageName)
    const next = new Set<string>()
    let gotList = false
    if (pm !== undefined) {
      try {
        const list = await pm.listBundles({ names: catalogNames })
        gotList = true
        for (const item of list) {
          if (item.installed && item.enabled) next.add(item.name)
        }
      } catch {
        gotList = false
      }
    }
    if (!gotList) {
      try {
        const raw = JSON.parse(readFileSync(join(this.profile.dir, 'package.json'), 'utf8')) as {
          dsh?: { profile?: { bundles?: string[] } }
        }
        for (const name of raw.dsh?.profile?.bundles ?? []) {
          if (catalogNames.includes(name)) next.add(name)
        }
      } catch {
        return
      }
    }
    if (this.disposed) return
    this.activeBundleNames = next
  }

  private computeActiveView(): ActiveOverrideView[] {
    const result: ActiveOverrideView[] = []
    for (const packageName of this.activeBundleNames) {
      const pairs = readPairOverridesFromPackage(packageName, this.profile.dir)
      for (const pair of pairs) result.push({ packageName, target: pair.target, row: pair.row })
    }
    return result
  }

  private findEntry(id: string): LoaderEntryLike | undefined {
    const loader = (this.ctx as unknown as { loader: { entries(): Iterable<LoaderEntryLike> } }).loader
    if (!loader) return undefined
    for (const entry of loader.entries()) {
      if (entry.options.id === id) return entry
    }
    return undefined
  }

  private async reconcileManagedBlock(): Promise<void> {
    if (this.disposed) return
    this.activeView = this.computeActiveView()
    this.managedPairs = this.activeView.map(({ target, row }) => ({ target, row }))
    await this.writeManagedBlock(this.managedPairs)
    this.scheduleConfigCheck(1500)
  }

  private async writeManagedBlock(pairs: readonly OverridePair[]): Promise<void> {
    this.blockWrite = this.blockWrite.then(async () => {
      if (!this.profile?.patchPath) return
      const target = this.profile.patchPath
      const existing = await readFileText(target)
      const next = applyManagedBlockText(existing, pairs)
      if (next === existing) return
      await writeFileAtomic(target, next)
      // Official HMR watches profile cordis.patch.yml and reconciles automatically
      // outside any current transaction. Only fall back when HMR is absent.
      const hmr = this.ctx.get('hmr', false)
      if (hmr === undefined) await this.applyWithoutHmr()
    })
    await this.blockWrite.catch((error) => {
      this.ctx.logger?.warn?.('dsh-patch-pack: failed to update managed overrides block: %o', error)
    })
  }

  private async applyWithoutHmr(): Promise<void> {
    const loader = (this.ctx as unknown as { loader?: { entries(): Iterable<{ options: { id?: string } }> } }).loader
    if (!loader) return
    for (const entry of loader.entries()) {
      if (entry.options.id !== 'include') continue
      const include = (entry as unknown as { subtree?: { refresh(): Promise<void> } }).subtree
      if (include?.refresh) await include.refresh().catch(() => {})
      return
    }
  }

  private async checkConfigSync(): Promise<void> {
    if (this.disposed) return
    if (this.configSyncBusy) return
    this.configSyncBusy = true
    try {
      for (const pair of this.managedPairs) {
        await this.syncPair(pair)
      }
    } finally {
      this.configSyncBusy = false
    }
  }

  private readPairConfigFromLayer(entryId: string): Record<string, unknown> | undefined {
    const editor = this.ctx.get('configEditor', false) as
      | {
          configuration(): Array<{
            entry: LoaderEntryLike
            inherited: Record<string, unknown>
            override: Record<string, unknown>
          }>
        }
      | undefined
    if (editor === undefined) return undefined
    try {
      const found = editor.configuration().find((item) => item.entry.options.id === entryId)
      if (found === undefined) return undefined
      return { ...asConfigObject(found.inherited), ...asConfigObject(found.override) }
    } catch {
      return undefined
    }
  }

  private async syncPair(pair: OverridePair): Promise<void> {
    const key = `${pair.target}->${pair.row}`
    if (this.runningPairs.has(key)) return
    const tVal = this.readPairConfigFromLayer(pair.target)
    const rVal = this.readPairConfigFromLayer(pair.row)
    // Fallback if configEditor service is unavailable in this profile.
    if (tVal === undefined || rVal === undefined) {
      await this.syncPairFromLoaderOptions(pair)
      return
    }

    const tk = configKey(tVal)
    const rk = configKey(rVal)
    if (tk === rk) {
      this.knownConfig.set(pair.target, tk)
      this.knownConfig.set(pair.row, rk)
      return
    }

    const lastT = this.knownConfig.get(pair.target)
    const lastR = this.knownConfig.get(pair.row)
    const tChanged = lastT !== undefined && lastT !== tk
    const rChanged = lastR !== undefined && lastR !== rk

    let destId: string
    let nextConfig: Record<string, unknown>
    if (rChanged && !tChanged) {
      destId = pair.target
      nextConfig = structuredClone(rVal)
    } else if (!rChanged && tChanged) {
      destId = pair.row
      nextConfig = structuredClone(tVal)
    } else if (lastT === undefined && lastR === undefined) {
      // Initial pairing: adopt official row config merged over replacement row defaults.
      destId = pair.row
      nextConfig = { ...rVal, ...tVal }
    } else {
      // Both changed simultaneously: merge preferring the official row's values.
      destId = pair.row
      nextConfig = { ...rVal, ...tVal }
    }

    // Never clobber a non-empty config with an empty config object.
    if (
      Object.keys(nextConfig).length === 0 &&
      Object.keys(asConfigObject(this.readPairConfigFromLayer(destId))).length > 0
    ) {
      return
    }

    const nextKey = configKey(nextConfig)
    const destCurrent = this.readPairConfigFromLayer(destId) ?? {}
    if (configKey(destCurrent) === nextKey) {
      this.knownConfig.set(pair.target, tk)
      this.knownConfig.set(pair.row, rk)
      return
    }

    this.runningPairs.add(key)
    try {
      await runOutOfBand(() => this.writeConfigViaPatch(destId, nextConfig))
      // Mark BOTH sides with the new state we just persisted so the reloaded pair won't ping-pong.
      if (destId === pair.row) {
        this.knownConfig.set(pair.target, tk)
        this.knownConfig.set(pair.row, nextKey)
      } else {
        this.knownConfig.set(pair.target, nextKey)
        this.knownConfig.set(pair.row, tk)
      }
      this.scheduleConfigCheck(1500)
    } finally {
      this.runningPairs.delete(key)
    }
  }

  private async syncPairFromLoaderOptions(pair: OverridePair): Promise<void> {
    const tEntry = this.findEntry(pair.target)
    const rEntry = this.findEntry(pair.row)
    if (tEntry === undefined || rEntry === undefined) return
    const tk = configKey(asConfigObject(tEntry.options.config))
    const rk = configKey(asConfigObject(rEntry.options.config))
    if (tk === rk) {
      this.knownConfig.set(pair.target, tk)
      this.knownConfig.set(pair.row, rk)
      return
    }
    await runOutOfBand(() => this.writeConfigViaPatch(pair.row, asConfigObject(tEntry.options.config)))
  }

  private async writeConfigViaPatch(entryId: string, nextConfig: Record<string, unknown>): Promise<void> {
    if (!entryId || !this.profile?.patchPath) return
    const target = this.profile.patchPath
    const existing = await readFileText(target, '[]\n')
    const document = parseDocument(existing || '[]\n', {
      customTags: [{ tag: 'tag:yaml.org,2002:js', resolve: (value: string) => value }],
    })
    if (!isSeq(document.contents)) return
    const items = document.contents.items

    // Last matching override wins in applyEntryPatches, so always update the LAST
    // config-bearing item for this entry id (or append at the end) to guarantee the
    // value we persist is the one the Loader actually resolves.
    let hit = -1
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i]
      if (!isMap(item)) continue
      const idPair = item.items.find((pair) => isScalar(pair.key) && pair.key.value === 'id')
      const idNode = idPair?.value
      const idValue = isScalar(idNode) ? idNode.value : undefined
      if (idValue === entryId && item.has('config') && !item.has('disabled') && !item.has('insert')) hit = i
    }
    if (hit >= 0) {
      document.setIn([hit, 'config'], document.createNode(nextConfig))
    } else {
      document.add(document.createNode({ id: entryId, config: nextConfig }))
    }
    await writeFileAtomic(target, String(document))
    if (this.ctx.get('hmr', false) === undefined) await this.applyWithoutHmr()
  }
}

async function readFileText(path: string, fallback = ''): Promise<string> {
  try {
    const { readFile } = await import('node:fs/promises')
    return await readFile(path, 'utf8')
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return fallback
    throw err
  }
}
