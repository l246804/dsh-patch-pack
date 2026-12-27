import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vite-plus/test'
import { buildPatchList, generate } from '../../../tools/patch-list.ts'
import { PATCH_LIST } from '../src/patch-list.generated.ts'
import type { LocalizedText } from '../src/patch-types.ts'

function textLength(value: LocalizedText): number {
  return typeof value === 'string' ? value.length : Object.values(value).join('').length
}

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
      expect(textLength(entry.title)).toBeGreaterThan(0)
      expect(textLength(entry.description)).toBeGreaterThan(0)
      expect(typeof entry.title === 'string' ? '' : Object.keys(entry.title)).toEqual(['en', 'zh'])
      expect(typeof entry.description === 'string' ? '' : Object.keys(entry.description)).toEqual(['en', 'zh'])
      expect(entry.targets.length).toBeGreaterThan(0)
      expect(entry.edits.length).toBeGreaterThan(0)
    }
  })

  it('is written to the main package source by the generator', () => {
    expect(generate()).toBe(readFileSync(join(import.meta.dirname, '../src/patch-list.generated.ts'), 'utf8'))
    expect(PATCH_LIST.some((entry) => entry.id === 'dsh-client-ui-chat')).toBe(true)
  })
})
