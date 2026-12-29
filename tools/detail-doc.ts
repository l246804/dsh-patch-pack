/**
 * Layout contract for child package docs/DETAIL.md and docs/DETAIL.zh.md.
 *
 * These files render inside the official plugin detail page, below the host's own
 * title, icon, summary and version metadata. They describe user-observable behavior
 * only, never source file paths, build/runtime mechanics or repository internals.
 */

export const DETAIL_NO_SWITCHER = '<!-- i18n:no-switcher -->'

export const DETAIL_HEADINGS = {
  en: ['The problem', 'What changes', 'Configuration and restore', 'Scope and limitations'],
  zh: ['解决的问题', '改动后的效果', '配置与恢复', '适用范围与限制'],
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
  { pattern: /^#\s+/m, reason: 'the official detail page already renders the package title above the document body' },
]

export function checkDetailDocument(content: string, lang: keyof typeof DETAIL_HEADINGS): string[] {
  const issues: string[] = []
  const trimmed = content.trim()
  if (!trimmed.startsWith(DETAIL_NO_SWITCHER)) {
    issues.push(`must start with ${DETAIL_NO_SWITCHER} (relative switcher links are not clickable in the detail page)`)
  }
  if (content.includes('<!-- i18n:switcher -->')) {
    issues.push('must not include an i18n:switcher block')
  }

  const headings = [...content.matchAll(/^## (.+)$/gm)].map((m) => m[1])
  const expected = [...DETAIL_HEADINGS[lang]]
  if (headings.join(' | ') !== expected.join(' | ')) {
    issues.push(
      `headings must be exactly: ${expected.map((h) => `## ${h}`).join(', ')} (found: ${headings.join(', ')})`,
    )
  }

  const body = trimmed.slice(DETAIL_NO_SWITCHER.length)
  const sections = body.split(/^## .+$/m).slice(1)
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
