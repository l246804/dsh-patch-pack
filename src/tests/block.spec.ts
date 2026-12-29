import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vite-plus/test'
import { parseEntryYaml } from '@deepseek-ai/cordis-plugin-include'
import { applyManagedBlockText, writeConfigToPatch } from '../host/block.ts'
import { configKey } from '../host/overrides.ts'

const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('writeConfigToPatch YAML fidelity', () => {
  it('preserves existing and new !!js expressions as Loader js tags rather than plain maps', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dpp-yaml-'))
    tempDirs.push(dir)
    const file = join(dir, 'cordis.patch.yml')
    writeFileSync(file, `- id: target\n  config:\n    workspaces: !!js dshPath('data', 'ws')\n`)
    const parsed = parseEntryYaml(readFileSync(file, 'utf8')) as Array<{ config: Record<string, unknown> }>
    const exprConfig = structuredClone(parsed[0]!.config)

    await writeConfigToPatch(file, 'row', { path: exprConfig.workspaces, items: [exprConfig.workspaces] })
    const written = readFileSync(file, 'utf8')
    const rows = parseEntryYaml(written) as Array<{ id: string; config: Record<string, unknown> }>
    const target = rows.find((r) => r.id === 'target')
    const row = rows.find((r) => r.id === 'row')
    expect(configKey(target!.config)).toBe(configKey({ workspaces: exprConfig.workspaces }))
    expect(configKey(row!.config.path)).toBe(configKey(exprConfig.workspaces))
    expect(configKey((row!.config.items as unknown[])[0])).toBe(configKey(exprConfig.workspaces))
  })
})

describe('applyManagedBlockText rescues non-managed items inside markers', () => {
  const pair = { target: 'ui-workspace', row: 'patch-pack-ui-workspace' }

  it('moves config items appended inside the markers above the block so rewrites never erase them', () => {
    const before = `- id: ui-workspace\n  config:\n    recentViewLimit: 15\n\n# >>> dsh-patch-pack managed replacements (auto-generated; do not edit) >>>\n- id: ui-workspace\n  disabled: true\n- id: patch-pack-ui-workspace\n  name: "@dsh-patch-pack/dsh-client-ui-workspace"\n  config:\n    recentViewLimit: 99\n    path: !!js dshPath('data')\n# <<< dsh-patch-pack managed replacements <<<\n`
    const next = applyManagedBlockText(before, [pair])
    expect(next).not.toContain('disabled: true\n- id: patch-pack-ui-workspace')
    const rows = parseEntryYaml(next) as Array<{ id?: string; config?: Record<string, unknown>; disabled?: boolean }>
    const row = rows.find((r) => r.id === 'patch-pack-ui-workspace')
    expect(row?.config?.recentViewLimit).toBe(99)
    expect(configKey(row?.config?.path)).toEqual(configKey({ __jsExpr: "dshPath('data')" }))
    expect(rows.at(-1)).toEqual({ id: 'ui-workspace', disabled: true })
    const nextRows = rows.filter((r) => r.id === 'ui-workspace')
    expect(nextRows).toHaveLength(2)
    expect(nextRows[0]).toEqual({ id: 'ui-workspace', config: { recentViewLimit: 15 } })
    expect(nextRows[1]).toEqual({ id: 'ui-workspace', disabled: true })
    expect(next.indexOf('patch-pack-ui-workspace')).toBeLessThan(next.indexOf('dsh-patch-pack managed replacements'))
    expect(applyManagedBlockText(next, [pair])).toBe(next)
  })

  it('keeps rescued items when all replacements are disabled', () => {
    const before = `# >>> dsh-patch-pack managed replacements (auto-generated; do not edit) >>>\n- id: ui-workspace\n  disabled: true\n- id: patch-pack-ui-workspace\n  config:\n    recentViewLimit: 42\n# <<< dsh-patch-pack managed replacements <<<\n`
    const next = applyManagedBlockText(before, [])
    expect(next).not.toContain('managed replacements')
    const rows = parseEntryYaml(next) as Array<{ id: string; config?: Record<string, unknown>; disabled?: boolean }>
    expect(rows).toEqual([{ id: 'patch-pack-ui-workspace', config: { recentViewLimit: 42 } }])
  })
})
