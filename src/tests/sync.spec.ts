import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vite-plus/test'
import type { Context } from '@deepseek-ai/cordis'
import { parseEntryYaml } from '@deepseek-ai/cordis-plugin-include'
import { stringify } from 'yaml'
import { configKey } from '../host/overrides.ts'
import { ConfigSynchronizer } from '../host/sync.ts'

const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

interface MockState {
  configs: Record<string, Record<string, unknown>>
  writtenIds: string[]
  beforeWrite?: () => Promise<void>
}

function createHarness(initial: Record<string, Record<string, unknown>>): {
  ctx: Context
  state: MockState
  readConfigs: () => Record<string, Record<string, unknown> | null>
} {
  const dir = mkdtempSync(join(tmpdir(), 'dpp-sync-'))
  tempDirs.push(dir)
  const patchPath = join(dir, 'cordis.patch.yml')
  writeFileSync(
    patchPath,
    stringify(
      Object.entries(initial).map(([id, config]) => ({
        id,
        ...(config && Object.keys(config).length > 0 ? { config } : {}),
      })),
    ),
  )
  const state: MockState = {
    configs: Object.fromEntries(Object.entries(initial).map(([k, v]) => [k, structuredClone(v)])),
    writtenIds: [],
  }
  const readDisk = (id: string): Record<string, unknown> => {
    const rows = parseEntryYaml(readFileSync(patchPath, 'utf8')) as Array<{
      id?: string
      config?: Record<string, unknown>
    }>
    const merged: Record<string, unknown> = {}
    for (const row of rows) if (row?.id === id && row.config) Object.assign(merged, row.config)
    return merged
  }
  const syncDiskToMemory = () => {
    for (const id of Object.keys(state.configs)) state.configs[id] = readDisk(id)
  }
  const ctx = {
    logger: { warn: () => {} },
    hmr: { runExclusive: async (fn: () => Promise<unknown>) => fn() },
    get: (name: string) =>
      name === 'configEditor'
        ? {
            configuration: () =>
              Object.keys(state.configs).map((id) => ({
                entry: { options: { id } },
                inherited: {},
                override: structuredClone(readDisk(id)),
              })),
            editRow: async (
              entry: { options: { id: string } },
              change: (current: Record<string, unknown>) => Record<string, unknown>,
            ) => {
              if (state.beforeWrite) await state.beforeWrite()
              const next = structuredClone(change(structuredClone(state.configs[entry.options.id])))
              writeFileSync(
                patchPath,
                `${readFileSync(patchPath, 'utf8')}${stringify([{ id: entry.options.id, config: next }])}`,
              )
              state.configs[entry.options.id] = readDisk(entry.options.id)
              state.writtenIds.push(entry.options.id)
            },
          }
        : undefined,
    profileContext: { patchPath },
    loader: {
      entries: () =>
        Object.keys(state.configs).map((id) => ({
          options: {
            id,
            get config() {
              return readDisk(id)
            },
          },
        })),
    },
  }
  return {
    ctx: ctx as unknown as Context,
    state,
    readConfigs: () => {
      syncDiskToMemory()
      return Object.fromEntries(Object.entries(state.configs).map(([k, v]) => [k, { ...v }]))
    },
  }
}

function runSync(ctx: Context, pair = { target: 'ui-workspace', row: 'patch-pack-ui-workspace' }) {
  return new ConfigSynchronizer(ctx).runAll([pair])
}

describe('ConfigSynchronizer', () => {
  it('preserves keys from both sides on initial merge and converges without echo writes', async () => {
    const { ctx, readConfigs } = createHarness({
      'ui-workspace': { a: 1, officialOnly: true },
      'patch-pack-ui-workspace': { rowDefault: 'x' },
    })
    const sync = new ConfigSynchronizer(ctx)
    await sync.runAll([{ target: 'ui-workspace', row: 'patch-pack-ui-workspace' }])
    const expected = { a: 1, officialOnly: true, rowDefault: 'x' }
    expect(readConfigs()).toEqual({ 'ui-workspace': expected, 'patch-pack-ui-workspace': expected })

    await runSync(ctx)
    expect(readConfigs()).toEqual({ 'ui-workspace': expected, 'patch-pack-ui-workspace': expected })
  })

  it('writes official config outside the managed block without adding disabled: true to it', async () => {
    const { ctx, readConfigs } = createHarness({
      'ui-workspace': { v: 1 },
      'patch-pack-ui-workspace': { v: 2 },
    })
    const sync = new ConfigSynchronizer(ctx)
    // Initial convergence follows the official row (architecture contract).
    await sync.runAll([{ target: 'ui-workspace', row: 'patch-pack-ui-workspace' }])
    expect(readConfigs()).toEqual({ 'ui-workspace': { v: 1 }, 'patch-pack-ui-workspace': { v: 1 } })
  })

  it('retries and converges on a user edit that lands while a sync write is running', async () => {
    const { ctx, state, readConfigs } = createHarness({
      'ui-workspace': { v: 1 },
      'patch-pack-ui-workspace': { v: 1 },
    })
    const sync = new ConfigSynchronizer(ctx)
    await sync.runAll([{ target: 'ui-workspace', row: 'patch-pack-ui-workspace' }])

    let injected = false
    state.beforeWrite = async () => {
      if (!injected) {
        injected = true
        state.configs['ui-workspace'] = { v: 3 }
      }
    }

    state.configs['patch-pack-ui-workspace'] = { v: 2 }
    await sync.runAll([{ target: 'ui-workspace', row: 'patch-pack-ui-workspace' }])

    expect(configKey(readConfigs()['ui-workspace'])).toBe(configKey(readConfigs()['patch-pack-ui-workspace']))
  })

  it('never overwrites a non-empty config with an empty one and converges to the non-empty value', async () => {
    const { ctx, readConfigs } = createHarness({
      'ui-workspace': {},
      'patch-pack-ui-workspace': { keep: 1 },
    })
    await new ConfigSynchronizer(ctx).runAll([{ target: 'ui-workspace', row: 'patch-pack-ui-workspace' }])
    expect(readConfigs()).toEqual({
      'ui-workspace': { keep: 1 },
      'patch-pack-ui-workspace': { keep: 1 },
    })
  })
})
