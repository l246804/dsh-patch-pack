import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-config-editor'
import type { OverridePair } from './overrides.ts'
import { configKey } from './overrides.ts'
import { writeConfigToPatch } from './block.ts'

export function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (structuredClone(value) as Record<string, unknown>)
    : {}
}

/** Reads disk-layer configs via official ConfigEditor and mirrors changes in both directions. */
export class ConfigSynchronizer {
  private readonly known = new Map<string, string>()
  private readonly running = new Set<string>()
  private busy = false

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

  private remember(target: string, row: string, tk: string, rk: string): void {
    this.known.set(target, tk)
    this.known.set(row, rk)
  }

  async runAll(pairs: readonly OverridePair[]): Promise<void> {
    if (this.busy) return
    this.busy = true
    try {
      for (const pair of pairs) await this.syncPair(pair)
    } finally {
      this.busy = false
    }
  }

  private async syncPair(pair: OverridePair): Promise<void> {
    const key = `${pair.target}->${pair.row}`
    if (this.running.has(key)) return
    const tVal = this.readConfig(pair.target)
    const rVal = this.readConfig(pair.row)
    if (tVal === undefined || rVal === undefined) return

    const tk = configKey(tVal)
    const rk = configKey(rVal)
    if (tk === rk) return this.remember(pair.target, pair.row, tk, rk)

    const lastT = this.known.get(pair.target)
    const lastR = this.known.get(pair.row)
    const tChanged = lastT !== undefined && lastT !== tk
    const rChanged = lastR !== undefined && lastR !== rk

    let destId = pair.row
    let next = structuredClone(tVal)
    if (rChanged && !tChanged) {
      destId = pair.target
      next = structuredClone(rVal)
    } else if (lastT === undefined || lastR === undefined || (tChanged && rChanged)) {
      next = { ...rVal, ...tVal }
    }

    if (Object.keys(next).length === 0) {
      const dest = this.readConfig(destId)
      if (dest && Object.keys(dest).length > 0) return
    }
    if (configKey(this.readConfig(destId) ?? {}) === configKey(next))
      return this.remember(pair.target, pair.row, tk, rk)

    this.running.add(key)
    try {
      await writeConfigToPatch(this.ctx.profileContext.patchPath, destId, next)
      const nextKey = configKey(next)
      if (destId === pair.row) this.remember(pair.target, pair.row, tk, nextKey)
      else this.remember(pair.target, pair.row, nextKey, tk)
    } finally {
      this.running.delete(key)
    }
  }
}
