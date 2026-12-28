import { readFileSync } from 'node:fs'
import { join } from 'node:path'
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

  it('fills the localized title placeholder in status messages', () => {
    expect(dictionaries.en.installedStatus.replace('{title}', 'Demo')).toBe('Installed "Demo". Restart DSH to apply.')
    expect(dictionaries.zh.restoredStatus.replace('{title}', '演示')).toBe('已还原「演示」，重启 DSH 后加载原始文件。')
  })

  it('keeps the plugin page metadata localized in every locale file', () => {
    const read = (locale: string) =>
      JSON.parse(readFileSync(join(import.meta.dirname, `../../locale/${locale}.json`), 'utf8')) as {
        meta: { title: string; description: string }
      }
    const en = read('en')
    const zh = read('zh')
    expect(Object.keys(en.meta).sort()).toEqual(Object.keys(zh.meta).sort())
    expect(en.meta.title.length).toBeGreaterThan(0)
    expect(zh.meta.title.length).toBeGreaterThan(0)
    expect(en.meta.description.length).toBeGreaterThan(0)
    expect(zh.meta.description.length).toBeGreaterThan(0)
  })
})
