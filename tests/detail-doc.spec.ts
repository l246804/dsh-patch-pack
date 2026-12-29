import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vite-plus/test'
import { buildFeatureTableBlock, checkDetailDocument, upsertFeatureTable } from '../tools/detail-doc.ts'
import { CATALOG } from '../src/catalog.ts'

describe('child package detail documents', () => {
  it('uses the package name as H1 and carries an exact generated feature table in both locales', () => {
    for (const entry of CATALOG) {
      const short = entry.packageName.replace('@dsh-patch-pack/', '')
      for (const lang of ['en', 'zh'] as const) {
        const suffix = lang === 'en' ? '' : `.${lang}`
        const content = readFileSync(`packages/${short}/docs/DETAIL${suffix}.md`, 'utf8')
        expect(
          checkDetailDocument(content, lang, entry.packageName, entry.features),
          `${short} DETAIL${suffix}.md`,
        ).toEqual([])
      }
    }
  })

  it('regenerates the feature table cleanly when features are added to patches.json', () => {
    const baseFeatures = [{ title: { en: 'One', zh: '一' }, description: { en: 'First.', zh: '第一项。' } }]
    const addedFeatures = [
      ...baseFeatures,
      { title: { en: 'Two', zh: '二' }, description: { en: 'Second.', zh: '第二项。' } },
    ]
    const template = [
      '# @dsh-patch-pack/demo',
      '',
      '<!-- i18n:switcher -->',
      '',
      '[中文](DETAIL.zh.md) | English',
      '<!-- /i18n:switcher -->',
      '',
      'Replaces `@deepseek-ai/demo` with improvements.',
      '',
      '## Features',
      buildFeatureTableBlock(baseFeatures, 'en'),
      '',
      '## Background',
      'Official behavior has a specific pain point users notice.',
      '',
      '## Limitations',
      '- One clear limitation for users.',
    ].join('\n')

    const updated = upsertFeatureTable(template, addedFeatures, 'en')
    expect(checkDetailDocument(updated, 'en', '@dsh-patch-pack/demo', addedFeatures)).toEqual([])
    expect(updated).toMatch(/\| \*\*Two\*\*\s+\| Second\.\s+\|/)
    // Stale table fails check until sync runs.
    expect(
      checkDetailDocument(template, 'en', '@dsh-patch-pack/demo', addedFeatures).some((i) =>
        i.includes('feature table rows'),
      ),
    ).toBe(true)
  })
})
