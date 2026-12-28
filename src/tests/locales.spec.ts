import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vite-plus/test'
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

  it('keeps plugin metadata localized in every child package and root locale file', () => {
    const readMeta = (path: string) =>
      (JSON.parse(readFileSync(path, 'utf8')) as { meta: { title: string; description: string } }).meta
    const rootEn = readMeta('locale/en.json')
    const rootZh = readMeta('locale/zh.json')
    expect(Object.keys(rootEn).sort()).toEqual(Object.keys(rootZh).sort())
    expect(rootEn.title.length).toBeGreaterThan(0)
    expect(rootZh.title.length).toBeGreaterThan(0)

    for (const dir of ['dsh-client-ui-sidebar-files', 'dsh-client-ui-workspace', 'dsh-exec-host']) {
      const en = readMeta(`packages/${dir}/locale/en.json`)
      const zh = readMeta(`packages/${dir}/locale/zh.json`)
      expect(en.title.length).toBeGreaterThan(0)
      expect(zh.title.length).toBeGreaterThan(0)
      expect(en.description.length).toBeGreaterThan(0)
      expect(zh.description.length).toBeGreaterThan(0)
    }
  })
})
