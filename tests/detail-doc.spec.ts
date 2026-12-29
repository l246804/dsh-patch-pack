import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vite-plus/test'
import { checkDetailDocument, upsertDetailGeneratedBlocks } from '../tools/detail-doc.ts'
import { CATALOG } from '../src/catalog.ts'
import { loadConfig, type PackageSpec } from '../tools/upstream-manifest.ts'

const cfg = loadConfig(process.cwd())

describe('child package detail documents', () => {
  it('uses the package name as H1 and carries generated scope summary and feature tables', () => {
    for (const entry of CATALOG) {
      const short = entry.packageName.replace('@dsh-patch-pack/', '')
      const spec = cfg.packages[short]!
      for (const lang of ['en', 'zh'] as const) {
        const suffix = lang === 'en' ? '' : `.${lang}`
        const content = readFileSync(`packages/${short}/docs/DETAIL${suffix}.md`, 'utf8')
        expect(checkDetailDocument(content, lang, entry.packageName, spec), `${short} DETAIL${suffix}.md`).toEqual([])
      }
      expect(entry.replaces).toEqual([spec.upstream, ...(spec.alsoReplaces ?? [])])
    }
  })

  it('regenerates both the scope summary and feature table when features or scopeNote change', () => {
    const spec: PackageSpec = {
      upstream: '@deepseek-ai/demo',
      alsoReplaces: [],
      extraSources: [],
      label: { en: 'Demo', zh: '演示' },
      features: [{ title: { en: 'One', zh: '一' }, description: { en: 'First.', zh: '第一项。' } }],
    }
    const template = [
      '# @dsh-patch-pack/demo',
      '',
      '<!-- i18n:switcher -->',
      '',
      'English | [中文](DETAIL.zh.md)',
      '<!-- /i18n:switcher -->',
      '',
      '## Features',
      '',
      '## Background',
      'Official behavior has a specific pain point users notice.',
      '',
      '## Limitations',
      '- One clear limitation for users.',
    ].join('\n')

    const initial = upsertDetailGeneratedBlocks(template, spec, 'en')
    expect(checkDetailDocument(initial, 'en', '@dsh-patch-pack/demo', spec)).toEqual([])

    const changed: PackageSpec = {
      ...spec,
      alsoReplaces: ['@deepseek-ai/demo-extra'],
      scopeNote: { en: 'Both share one wire protocol.', zh: '两端共享协议。' },
      features: [...spec.features, { title: { en: 'Two', zh: '二' }, description: { en: 'Second.', zh: '第二项。' } }],
    }
    const next = upsertDetailGeneratedBlocks(initial, changed, 'en')
    expect(checkDetailDocument(next, 'en', '@dsh-patch-pack/demo', changed)).toEqual([])
    expect(next).toContain('@deepseek-ai/demo-extra')
    expect(next).toMatch(/\| \*\*Two\*\*\s+\| Second\.\s+\|/)
    // Stale document fails check until sync runs.
    expect(checkDetailDocument(initial, 'en', '@dsh-patch-pack/demo', changed).length).toBeGreaterThan(0)
  })
})
