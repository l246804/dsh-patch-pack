import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vite-plus/test'
import { CATALOG } from '../catalog.ts'
import { dictionaries } from '../client/locales.ts'

describe('client locale dictionaries', () => {
  it('keeps the same non-empty keys for every configured locale', () => {
    const en = Object.keys(dictionaries.en).sort()
    const zh = Object.keys(dictionaries.zh).sort()
    expect(zh).toEqual(en)
    for (const dictionary of Object.values(dictionaries)) {
      for (const value of Object.values(dictionary)) expect(value.length).toBeGreaterThan(0)
    }
  })

  it('keeps plugin metadata localized and consistent with catalog fallbacks and meta.detail', () => {
    const readJson = (path: string) =>
      JSON.parse(readFileSync(path, 'utf8')) as { meta: { title: string; description: string; detail?: string } }
    const rootEn = readJson('locale/en.json').meta
    const rootZh = readJson('locale/zh.json').meta
    expect(rootEn.title.length).toBeGreaterThan(0)
    expect(rootZh.title.length).toBeGreaterThan(0)

    for (const entry of CATALOG) {
      const short = entry.packageName.replace('@dsh-patch-pack/', '')
      const en = readJson(`packages/${short}/locale/en.json`).meta
      const zh = readJson(`packages/${short}/locale/zh.json`).meta
      expect(en.title).toBe(entry.label.en)
      expect(zh.title).toBe(entry.label.zh)
      expect(en.description).toBe(entry.description.en)
      expect(zh.description).toBe(entry.description.zh)
      expect(en.detail).toBe('docs/DETAIL.md')
      expect(zh.detail).toBe('docs/DETAIL.zh.md')
    }
  })
})
