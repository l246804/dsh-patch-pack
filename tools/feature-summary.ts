export interface Localized {
  en: string
  zh: string
}

export interface FeatureItem {
  title: { en: string; zh: string }
  description: { en: string; zh: string }
}

/** Browser-safe helper shared by catalog and manifest generator (no node imports). */
export function summarizeFeatures(features: readonly FeatureItem[], lang: 'en' | 'zh'): string {
  const sep = lang === 'zh' ? '；' : ', '
  const text = features.map((f) => f.title[lang]).join(sep)
  return lang === 'zh' ? `${text}。` : `${text}.`
}
