import { buildScopeSummary, type ScopeSpec } from './feature-summary.ts'
import type { FeatureItem, PackageSpec } from './upstream-manifest.ts'

export const SCOPE_SUMMARY_START = '<!-- scope:summary:start -->'
export const SCOPE_SUMMARY_END = '<!-- scope:summary:end -->'

export function buildScopeSummaryBlock(spec: ScopeSpec, lang: 'en' | 'zh'): string {
  return `${SCOPE_SUMMARY_START}\n${buildScopeSummary(spec, lang)}\n${SCOPE_SUMMARY_END}`
}

/**
 * Layout contract for child package docs/DETAIL.md and docs/DETAIL.zh.md.
 *
 * Primary audience: readers on GitHub. H1 is always the package name so adding
 * features never changes the page title. The feature table is generated from
 * patches.json between marker comments; only prose (background and limits) is
 * handwritten.
 */

export const FEATURE_TABLE_START = '<!-- features:table:start -->'
export const FEATURE_TABLE_END = '<!-- features:table:end -->'

export const DETAIL_H2 = {
  en: ['Features', 'Background', 'Limitations'],
  zh: ['功能一览', '背景与原因', '注意事项'],
} as const

const FORBIDDEN_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern: /(?:^|\s)(?:src|docs|patches|tools)\//m,
    reason: 'repository or source paths belong in patches, not user docs',
  },
  { pattern: /\.(?:ts|tsx|css)\b/, reason: 'source file names drift during refactors' },
  {
    pattern: /\bREADME\b|patches\.json|upstream\.json/i,
    reason: 'repository maintenance files are not user-facing content',
  },
  {
    pattern: /\bHMR\b|hot[- ]reload|热重载|热更新|重启/i,
    reason: 'runtime reload details belong to the main bundle, not per-package docs',
  },
  {
    pattern: /cordis\.patch\.yml|pluginManager\.|internal\/service/i,
    reason: 'loader internals are not user-facing behavior',
  },
  { pattern: /\d+\.\d+\.\d+(?:-rc\.|-beta\.)\d*/, reason: 'hardcoded version numbers drift on every release' },
]

function escapeCell(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim()
}

function featureRows(features: readonly FeatureItem[], lang: 'en' | 'zh'): string[][] {
  const header = lang === 'zh' ? ['功能', '说明'] : ['Feature', 'What it does']
  return [header, ...features.map((f) => [`**${escapeCell(f.title[lang])}**`, escapeCell(f.description[lang])])]
}

export function buildFeatureTableBlock(features: readonly FeatureItem[], lang: 'en' | 'zh'): string {
  const rows = featureRows(features, lang)
  // Pre-align columns like oxfmt does so sync output already passes `vp check`.
  const widths = [0, 1].map((col) => Math.max(...rows.map((r) => displayWidth(r[col]!)), 3))
  const line = (cells: string[]) => `| ${padDisplay(cells[0]!, widths[0]!)} | ${padDisplay(cells[1]!, widths[1]!)} |`
  const sep = `| ${'-'.repeat(widths[0]!)} | ${'-'.repeat(widths[1]!)} |`
  return `${FEATURE_TABLE_START}\n\n${line(rows[0]!)}\n${sep}\n${rows.slice(1).map(line).join('\n')}\n\n${FEATURE_TABLE_END}`
}

function displayWidth(text: string): number {
  let width = 0
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0
    const wide =
      code >= 0x1100 &&
      (code <= 0x115f ||
        code === 0x2329 ||
        code === 0x232a ||
        (code >= 0x2e80 && code <= 0xa4cf && code !== 0x303f) ||
        (code >= 0xac00 && code <= 0xd7a3) ||
        (code >= 0xf900 && code <= 0xfaff) ||
        (code >= 0xfe30 && code <= 0xfe6f) ||
        (code >= 0xff00 && code <= 0xff60) ||
        (code >= 0xffe0 && code <= 0xffe6) ||
        (code >= 0x1f300 && code <= 0x1faff))
    width += wide ? 2 : 1
  }
  return width
}

function padDisplay(text: string, target: number): string {
  return text + ' '.repeat(Math.max(0, target - displayWidth(text)))
}

function replaceMarkedBlock(content: string, block: string, startMarker: string, endMarker: string): string {
  const start = content.indexOf(startMarker)
  const end = content.indexOf(endMarker)
  if (start !== -1 && end > start) {
    return `${content.slice(0, start)}${block}${content.slice(end + endMarker.length)}`
  }
  const firstH2 = content.search(/^## /m)
  if (firstH2 === -1) throw new Error('DETAIL document must have H2 sections')
  return `${content.slice(0, firstH2)}${block}\n\n${content.slice(firstH2)}`
}

export function upsertDetailGeneratedBlocks(content: string, spec: PackageSpec, lang: 'en' | 'zh'): string {
  let next = replaceMarkedBlock(content, buildScopeSummaryBlock(spec, lang), SCOPE_SUMMARY_START, SCOPE_SUMMARY_END)
  next = replaceMarkedBlock(next, buildFeatureTableBlock(spec.features, lang), FEATURE_TABLE_START, FEATURE_TABLE_END)
  return next
}

export function checkDetailDocument(
  content: string,
  lang: 'en' | 'zh',
  expectedPackageName: string,
  spec: PackageSpec,
): string[] {
  const issues: string[] = []
  const lines = content.split('\n')
  const h1 = lines[0]?.trim()
  if (h1 !== `# ${expectedPackageName}`) {
    issues.push(`H1 on line 1 must be "# ${expectedPackageName}" (package name, not a feature list) — found "${h1}"`)
  }

  if (lines[2]?.trim() !== '<!-- i18n:switcher -->' || lines[5]?.trim() !== '<!-- /i18n:switcher -->') {
    issues.push('standard language switcher block must sit at lines 3–6 right below the H1 heading')
  }
  if (content.includes('<!-- i18n:no-switcher -->')) {
    issues.push('must not use i18n:no-switcher')
  }

  const headings = [...content.matchAll(/^## (.+)$/gm)].map((m) => m[1])
  const expected = [...DETAIL_H2[lang]]
  if (headings.join(' | ') !== expected.join(' | ')) {
    issues.push(
      `H2 sections must be exactly: ${expected.map((h) => `## ${h}`).join(', ')} (found: ${headings.join(', ')})`,
    )
  }

  const rowsOf = (text: string): string[][] => {
    const start = text.indexOf(FEATURE_TABLE_START)
    const end = text.indexOf(FEATURE_TABLE_END)
    if (start === -1 || end <= start) return []
    return text
      .slice(start + FEATURE_TABLE_START.length, end)
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.startsWith('|') && !/^\|[\s:|-]+$/.test(l))
      .map((l) =>
        l
          .split('|')
          .slice(1, -1)
          .map((c) => c.trim()),
      )
  }
  const expectedRows = featureRows(spec.features, lang)
  const actualRows = rowsOf(content)
  const formatRows = (rs: string[][]) => rs.map((r) => r.join(' || ')).join('\n')
  if (formatRows(actualRows) !== formatRows(expectedRows)) {
    issues.push('feature table rows do not match patches.json features (run vp run upstream:sync to regenerate)')
  }

  const sStart = content.indexOf(SCOPE_SUMMARY_START)
  const sEnd = content.indexOf(SCOPE_SUMMARY_END)
  const expectedScopeBlock = buildScopeSummaryBlock(spec, lang)
  const actualScopeInner =
    sStart !== -1 && sEnd > sStart ? content.slice(sStart + SCOPE_SUMMARY_START.length, sEnd).trim() : ''
  if (actualScopeInner !== buildScopeSummary(spec, lang)) {
    issues.push(
      `scope summary block is missing or stale (expected block "${expectedScopeBlock}"; run vp run upstream:sync)`,
    )
  }

  const bgIndex = content.indexOf(`## ${expected[1]}`)
  const limIndex = content.indexOf(`## ${expected[2]}`)
  if (bgIndex !== -1 && limIndex > bgIndex) {
    if (
      content
        .slice(bgIndex, limIndex)
        .replace(/^## .+$/, '')
        .trim().length < 20
    )
      issues.push(`"## ${expected[1]}" section needs prose`)
  }
  if (
    limIndex !== -1 &&
    content
      .slice(limIndex)
      .replace(/^## .+$/, '')
      .trim().length < 20
  ) {
    issues.push(`"## ${expected[2]}" section needs bullet items`)
  }

  for (const rule of FORBIDDEN_PATTERNS) {
    const match = rule.pattern.exec(content)
    if (match) issues.push(`${rule.reason} (found "${match[0].trim()}")`)
  }
  return issues
}
