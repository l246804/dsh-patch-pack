export interface Localized {
  en: string
  zh: string
}

export interface FeatureItem {
  title: Localized
  description: Localized
}

/** Pure text helpers shared by catalog.ts (browser bundle) and tools scripts. No node imports. */

export function summarizeFeatures(features: readonly FeatureItem[], lang: 'en' | 'zh'): string {
  const sep = lang === 'zh' ? '；' : ', '
  const text = features.map((f) => f.title[lang]).join(sep)
  return lang === 'zh' ? `${text}。` : `${text}.`
}

export interface ScopeSpec {
  upstream: string
  alsoReplaces?: string[]
  scopeNote?: Localized
}

export function allReplaces(spec: ScopeSpec): string[] {
  return [spec.upstream, ...(spec.alsoReplaces ?? [])]
}

/** Intro paragraph for DETAIL pages describing which official plugins this bundle replaces and why. */
export function buildScopeSummary(spec: ScopeSpec, lang: 'en' | 'zh'): string {
  const pkgs = allReplaces(spec).map((p) => `\`${p}\``)
  const joined =
    pkgs.length === 1
      ? pkgs[0]!
      : lang === 'zh'
        ? `${pkgs.slice(0, -1).join('、')} 和 ${pkgs[pkgs.length - 1]}`
        : `${pkgs.slice(0, -1).join(', ')} and ${pkgs[pkgs.length - 1]}`
  let text =
    lang === 'zh'
      ? `本社区插件包同时接管官方 ${joined}，在此基础上增加以下改进，替换期间保持官方配置项与使用方式不变。`
      : `This community bundle replaces the official ${joined}, keeping their configuration fields and workflows unchanged while adding the improvements below.`
  if (spec.scopeNote) text += lang === 'zh' ? spec.scopeNote.zh : ` ${spec.scopeNote.en}`
  return text
}
