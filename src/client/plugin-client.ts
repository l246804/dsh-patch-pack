import type { BundleInfo, ChangeResult, PluginInstallRequestId, PluginVersionList } from '@deepseek-ai/dsh-plugin-manager/types'
import type { CatalogEntry, LocalizedText } from '../catalog.ts'

export interface VersionInfo {
  latest?: string
  registry?: string | null
}

function metaText(value: unknown, fallback: LocalizedText): LocalizedText {
  if (typeof value === 'string' && value) return { en: value, zh: value }
  if (value && typeof value === 'object') {
    const { en, zh } = value as { en?: unknown; zh?: unknown }
    const e = typeof en === 'string' && en ? en : undefined
    const z = typeof zh === 'string' && zh ? zh : undefined
    if (e || z) return { en: e ?? z!, zh: z ?? e! }
  }
  return fallback
}

export function matchCatalog(entry: CatalogEntry, b?: BundleInfo) {
  const label = metaText(b?.meta?.title, entry.label)
  return {
    ...entry,
    bundle: b,
    label,
    title: label,
    description: metaText(b?.meta?.description, entry.description),
  }
}

export type RowItem = ReturnType<typeof matchCatalog>

export function newerTargetFrom(list: PluginVersionList, current?: string) {
  if (list.status !== 'listed' || current === undefined) return undefined
  const hit = list.versions.find((v) => v.bundle && v.incompatible === undefined)
  return hit ? { version: hit.version, registry: list.registry } : undefined
}

export function failureMessage(error: {
  code: string
  diagnostic?: string
  message?: string
  incompatible?: readonly { name: string; version: string }[]
}): string {
  if (error.code === 'incompatible-version' && error.incompatible?.length) {
    return `incompatible-version: ${error.incompatible.map((i) => `${i.name}@${i.version}`).join(', ')}`
  }
  return error.diagnostic ?? error.message ?? error.code
}

export function changeErrorMessage(result: ChangeResult): string {
  const parts: string[] = []
  if (result.error) parts.push(failureMessage(result.error))
  if (result.packageResult && result.packageResult.exitCode !== 0) parts.push(result.packageResult.output.trim())
  return parts.filter(Boolean).join('\n\n') || 'operation failed'
}

export const isFailedChange = (result: ChangeResult) => result.application === 'failed' || result.application === 'cancelled'

export function localize(localeId: string, text: LocalizedText): string {
  return localeId.toLowerCase().startsWith('zh') ? text.zh : text.en
}

/** Generate a UUIDv4 even in non-secure HTTP contexts where `crypto.randomUUID` is absent. */
export function newRequestId(cryptoLike: Crypto | undefined = globalThis.crypto): PluginInstallRequestId {
  if (typeof cryptoLike?.randomUUID === 'function') {
    try {
      return cryptoLike.randomUUID() as PluginInstallRequestId
    } catch {
      /* Fall through to random bytes. */
    }
  }
  const bytes = new Uint8Array(16)
  if (typeof cryptoLike?.getRandomValues === 'function') cryptoLike.getRandomValues(bytes)
  else for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256)
  bytes[6] = (bytes[6]! & 0x0f) | 0x40
  bytes[8] = (bytes[8]! & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}` as PluginInstallRequestId
}
