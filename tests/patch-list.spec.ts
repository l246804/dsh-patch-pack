import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vite-plus/test'
import { buildPatchList, generate, readPatchPackages } from '../tools/patch-list.ts'
import { PATCH_LIST } from '../src/patch-list.generated.ts'
import type { LocalizedText } from '../src/patch-types.ts'

function textLength(value: LocalizedText): number {
  return typeof value === 'string' ? value.length : Object.values(value).join('').length
}

describe('generated patch list', () => {
  it('contains one entry per manifest feature with complete metadata and unique ids', () => {
    const manifests = readPatchPackages().flatMap((pkg) => pkg.manifest.features)
    const entries = buildPatchList()
    expect(entries.length).toBe(manifests.length)
    expect(entries.length).toBeGreaterThan(0)
    expect(new Set(entries.map((entry) => entry.id)).size).toBe(entries.length)
    expect(new Set(entries.map((entry) => entry.id))).toEqual(new Set(manifests.map((feature) => feature.id)))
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
    expect(PATCH_LIST).toEqual(buildPatchList())
  })
})
