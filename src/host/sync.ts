import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-config-editor'
import { writeConfigToPatch } from './block.ts'
import { configKey, type OverridePair } from './overrides.ts'

export function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? structuredClone(value as Record<string, unknown>)
    : {}
}

class StaleWriteError extends Error {
  constructor() {
    super('config changed during sync write')
    this.name = 'StaleWriteError'
  }
}

/**
 * Mirrors persisted configs between an official row and its replacement row in both directions.
 * Concurrent edits on both sides are merged per changed key against the last converged snapshot.
 */
export class ConfigSynchronizer {
  private readonly lastConverged = new Map<string, Record<string, unknown>>()
  private queue: Promise<void> = Promise.resolve()

  constructor(private readonly ctx: Context) {}

  private readConfig(entryId: string): Record<string, unknown> | undefined {
    const editor = this.ctx.get('configEditor')
    if (editor) {
      const found = editor.configuration().find((item) => item.entry.options.id === entryId)
      if (found) return { ...asRecord(found.inherited), ...asRecord(found.override) }
    }
    const entry = [...this.ctx.loader.entries()].find((e) => e.options.id === entryId)
    return entry ? asRecord(entry.options.config) : undefined
  }

  private remember(entryId: string, value: Record<string, unknown>): void {
    this.lastConverged.set(entryId, structuredClone(value))
  }

  private async writeConfig(
    entryId: string,
    next: Record<string, unknown>,
    expectedCurrent: Record<string, unknown>,
  ): Promise<void> {
    const editor = this.ctx.get('configEditor')
    const entry = [...this.ctx.loader.entries()].find((e) => e.options.id === entryId)
    // Official `configEditor.editRow` targets the last matching id item, which is the managed
    // `disabled: true` row at the end of the profile patch; write official overrides directly instead.
    if (editor && entry && entryId.startsWith('patch-pack-')) {
      await editor.editRow(entry, () => {
        const diskNow = this.readConfig(entryId)
        if (configKey(diskNow ?? {}) !== configKey(expectedCurrent)) throw new StaleWriteError()
        return next
      })
      return
    }
    const run = async () => {
      if (configKey(this.readConfig(entryId) ?? {}) !== configKey(expectedCurrent)) throw new StaleWriteError()
      await writeConfigToPatch(this.ctx.profileContext.patchPath, entryId, next)
    }
    const hmr = this.ctx.get('hmr')
    await (hmr ? hmr.runExclusive(run) : run())
  }

  runAll(pairs: readonly OverridePair[]): Promise<void> {
    const snapshot = pairs.map(({ target, row }) => ({ target, row }))
    const next = this.queue.then(() => this.runPass(snapshot))
    this.queue = next.catch((err: unknown) => {
      if (!(err instanceof StaleWriteError)) {
        this.ctx.logger.warn('dsh-patch-pack: config sync failed: %o', err)
      }
    })
    return next.catch((err: unknown) => {
      if (!(err instanceof StaleWriteError)) throw err
    })
  }

  private async runPass(pairs: readonly OverridePair[]): Promise<void> {
    for (let round = 0; round < 5; round += 1) {
      try {
        for (const pair of pairs) await this.syncPair(pair)
      } catch (err) {
        if (err instanceof StaleWriteError) continue
        throw err
      }
      const converged = pairs.every((p) => {
        const t = this.readConfig(p.target)
        const r = this.readConfig(p.row)
        return t !== undefined && r !== undefined && configKey(t) === configKey(r)
      })
      if (converged) return
    }
  }

  private async syncPair(pair: OverridePair): Promise<void> {
    const tVal = this.readConfig(pair.target)
    const rVal = this.readConfig(pair.row)
    if (tVal === undefined || rVal === undefined) return

    const tk = configKey(tVal)
    const rk = configKey(rVal)
    if (tk === rk) {
      this.remember(pair.target, tVal)
      this.remember(pair.row, rVal)
      return
    }

    const baseT = this.lastConverged.get(pair.target)
    const baseR = this.lastConverged.get(pair.row)
    const tChanged = baseT !== undefined && configKey(baseT) !== tk
    const rChanged = baseR !== undefined && configKey(baseR) !== rk

    let next: Record<string, unknown>
    if (baseT === undefined || baseR === undefined) {
      next =
        Object.keys(tVal).length === 0
          ? structuredClone(rVal)
          : Object.keys(rVal).length === 0
            ? structuredClone(tVal)
            : { ...rVal, ...tVal }
    } else if (rChanged && !tChanged) {
      next = structuredClone(rVal)
    } else if (tChanged && !rChanged) {
      next = structuredClone(tVal)
    } else {
      next = mergeChangedKeys(baseR, rVal, tVal)
    }

    if (Object.keys(next).length === 0 && (Object.keys(tVal).length > 0 || Object.keys(rVal).length > 0)) return

    const destIds = [pair.target, pair.row].filter((id) => {
      const current = id === pair.target ? tVal : rVal
      return configKey(current) !== configKey(next)
    })
    for (const id of destIds) {
      await this.writeConfig(id, next, id === pair.target ? tVal : rVal)
    }
    this.remember(pair.target, next)
    this.remember(pair.row, next)
  }
}

/** Three-way merge of top-level keys: keep whichever side changed a key away from its base value. */
function mergeChangedKeys(
  base: Record<string, unknown>,
  rowSide: Record<string, unknown>,
  targetSide: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const key of new Set([...Object.keys(rowSide), ...Object.keys(targetSide)])) {
    const inR = Object.hasOwn(rowSide, key)
    const inT = Object.hasOwn(targetSide, key)
    const inB = Object.hasOwn(base, key)
    const rValChanged = inR !== inB || configKey(rowSide[key]) !== configKey(base[key])
    const tValChanged = inT !== inB || configKey(targetSide[key]) !== configKey(base[key])

    if (tValChanged && !rValChanged) {
      if (inT) out[key] = structuredClone(targetSide[key])
    } else if (rValChanged && !tValChanged) {
      if (inR) out[key] = structuredClone(rowSide[key])
    } else if (tValChanged && rValChanged) {
      if (inT) out[key] = structuredClone(targetSide[key])
      else if (inR) out[key] = structuredClone(rowSide[key])
    } else if (inR) {
      out[key] = structuredClone(rowSide[key])
    }
  }
  return out
}
