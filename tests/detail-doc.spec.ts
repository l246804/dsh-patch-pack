import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vite-plus/test'
import { checkDetailDocument, DETAIL_NO_SWITCHER } from '../tools/detail-doc.ts'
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

  it('rejects source paths, HMR chatter, version pins and broken heading layouts', () => {
    const broken = [
      DETAIL_NO_SWITCHER,
      'Community replacement.',
      '## The problem',
      'In src/client/store.ts with version 0.4.0-rc.1, HMR fails to reload the page after an edit.',
      '## What changes',
      '- Something changes in the sidebar for users.',
      '## Configuration and restore',
      'Disabling restores the official plugin without changing configuration fields.',
      '## Scope and limitations',
      '- Limited to sidebar views.',
    ].join('\n')
    const issues = checkDetailDocument(broken, 'en')
    expect(issues.some((i) => i.includes('source file names'))).toBe(true)
    expect(issues.some((i) => i.includes('HMR'))).toBe(true)
    expect(issues.some((i) => i.includes('version numbers'))).toBe(true)
  })
})
