/**
 * Layout contract for child package docs/DETAIL.md and docs/DETAIL.zh.md.
 *
 * The primary audience reads these pages on GitHub, so they carry a normal H1
 * title and a working language switcher. Content answers three user questions:
 * what problem it fixes, what using it looks like, and what limits apply. Shared
 * host behavior (config sync, disable/uninstall restoring official rows) belongs
 * to the main package README, not repeated in every child document.
 */

export const DETAIL_HEADINGS = {
  en: ['The problem', 'What it does', 'Limitations'],
  zh: ['解决的问题', '使用效果', '注意事项'],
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
    reason: 'runtime reload details belong to the main bundle panel, not per-package docs',
  },
  {
    pattern: /cordis\.patch\.yml|pluginManager\.|internal\/service/i,
    reason: 'loader and host internals are not user-facing behavior',
  },
  {
    pattern: /\d+\.\d+\.\d+(?:-rc\.|-beta\.)\d*/,
    reason: 'hardcoded version numbers drift on every release; `engines.dsh` owns compatibility',
  },
]

export function checkDetailDocument(content: string, lang: keyof typeof DETAIL_HEADINGS): string[] {
  const issues: string[] = []
  const lines = content.split('\n')
  const h1Indexes = lines.map((l, i) => (/^# \S/.test(l) ? i : -1)).filter((i) => i >= 0)
  const switcherStart = lines.indexOf('<!-- i18n:switcher -->')
  const switcherEnd = lines.indexOf('<!-- /i18n:switcher -->')

  if (h1Indexes.length !== 1) {
    issues.push(`must have exactly one H1 heading (found ${h1Indexes.length})`)
  }

  if (lines[0]?.startsWith('# ') !== true || h1Indexes[0] !== 0) {
    issues.push('H1 heading must be the first line of the document')
  }
  if (switcherStart === -1 || switcherEnd === -1 || switcherEnd <= switcherStart) {
    issues.push(
      'must include a language switcher block (<!-- i18n:switcher --> ... <!-- /i18n:switcher -->) after the H1',
    )
  }
  if (content.includes('<!-- i18n:no-switcher -->')) {
    issues.push('must not include i18n:no-switcher; DETAIL documents target GitHub where relative links work')
  }
  if (switcherStart !== -1 && h1Indexes[0] !== undefined && switcherStart !== h1Indexes[0] + 2) {
    issues.push('language switcher block must sit two lines below the H1 heading (standard generated position)')
  }

  const headings = [...content.matchAll(/^## (.+)$/gm)].map((m) => m[1])
  const expected = [...DETAIL_HEADINGS[lang]]
  if (headings.join(' | ') !== expected.join(' | ')) {
    issues.push(
      `sections must be exactly: ${expected.map((h) => `## ${h}`).join(', ')} (found: ${headings.join(', ')})`,
    )
  }

  const bodyStart = switcherEnd !== -1 ? switcherEnd : 0
  const body = lines.slice(bodyStart).join('\n')
  const sections = body.split(/^## .+$/m).slice(1)
  const leadText = body.split(/^## .+$/m)[0]?.trim() ?? ''
  if (leadText.length < 20)
    issues.push('needs a short introductory paragraph between the switcher and the first section')
  for (let i = 0; i < expected.length; i += 1) {
    if ((sections[i] ?? '').trim().length < 20) {
      issues.push(`section "## ${expected[i]}" is empty or too short to be useful`)
    }
  }

  for (const rule of FORBIDDEN_PATTERNS) {
    const match = rule.pattern.exec(body)
    if (match) issues.push(`${rule.reason} (found "${match[0].trim()}")`)
  }
  return issues
}
