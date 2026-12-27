import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vite-plus/test'
import { buildPatchList, generate } from '../../../tools/patch-list.ts'
import { PATCH_LIST } from '../src/patch-list.generated.ts'

describe('generated patch list', () => {
  it('covers every patch manifest in one list', () => {
    const entries = buildPatchList()
    expect(entries.map((entry) => entry.id)).toEqual([
      'dsh-client-ui-chat',
      'dsh-client-ui-sidebar-files',
      'dsh-client-ui-workspace',
      'dsh-exec-host',
    ])
    for (const entry of entries) {
      expect(entry.title.length).toBeGreaterThan(0)
      expect(entry.description.length).toBeGreaterThan(0)
      expect(entry.targets.length).toBeGreaterThan(0)
      expect(entry.edits.length).toBeGreaterThan(0)
    }
  })

  it('is written to the main package source by the generator', () => {
    expect(generate()).toBe(readFileSync(join(import.meta.dirname, '../src/patch-list.generated.ts'), 'utf8'))
    expect(PATCH_LIST.some((entry) => entry.id === 'dsh-client-ui-chat')).toBe(true)
  })
})
