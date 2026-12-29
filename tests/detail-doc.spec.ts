import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vite-plus/test'
import { checkDetailDocument } from '../tools/detail-doc.ts'
import { CATALOG } from '../src/catalog.ts'

describe('child package detail documents', () => {
  it('passes the layout contract for every child package in both configured languages', () => {
    for (const entry of CATALOG) {
      const short = entry.packageName.replace('@dsh-patch-pack/', '')
      for (const lang of ['en', 'zh'] as const) {
        const suffix = lang === 'en' ? '' : `.${lang}`
        const content = readFileSync(`packages/${short}/docs/DETAIL${suffix}.md`, 'utf8')
        expect(checkDetailDocument(content, lang), `${short} DETAIL${suffix}.md`).toEqual([])
      }
    }
  })

  it('rejects source paths, HMR notes, version pins and missing switchers or H1 headings', () => {
    const broken = [
      '## The problem',
      'In src/client/store.ts with version 0.4.0-rc.1, HMR fails to reload the page after an edit.',
      '## What it does',
      '- Something changes in the sidebar for users.',
      '## Limitations',
      '- Limited to sidebar views.',
    ].join('\n')
    const issues = checkDetailDocument(broken, 'en')
    expect(issues.some((i) => i.includes('H1 heading'))).toBe(true)
    expect(issues.some((i) => i.includes('language switcher'))).toBe(true)
    expect(issues.some((i) => i.includes('source file names'))).toBe(true)
    expect(issues.some((i) => i.includes('HMR'))).toBe(true)
    expect(issues.some((i) => i.includes('version numbers'))).toBe(true)
  })
})
