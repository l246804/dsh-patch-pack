import type {
  BundleInfo,
  ChangeResult,
  InstallBundleOptions,
  PluginInstallCancellation,
  PluginInstallRequestId,
  PluginUpdateResult,
  PluginVersionList,
} from '@deepseek-ai/dsh-plugin-manager/types'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
export type { RemoteResult }
import type { CatalogEntry } from '../catalog.ts'

export interface PluginManagerRemote {
  listBundles(options?: { names?: readonly string[] }): Promise<RemoteResult<readonly BundleInfo[]>>
  installBundle(spec: string, options?: InstallBundleOptions): Promise<RemoteResult<ChangeResult>>
  cancelInstall(requestId: PluginInstallRequestId): Promise<RemoteResult<PluginInstallCancellation>>
  removeBundle(name: string): Promise<RemoteResult<ChangeResult>>
  setBundleEnabled(name: string, enabled: boolean): Promise<RemoteResult<ChangeResult>>
  listVersions(name: string, options?: { registry?: string | null }): Promise<RemoteResult<PluginVersionList>>
  updateBundle(name: string, version: string, options?: { registry?: string | null }): Promise<RemoteResult<PluginUpdateResult>>
}

export interface VersionInfo {
  latest?: string
  registry?: string | null
}

export function metaText(value: unknown, fallback: { en: string; zh: string }): { en: string; zh: string } {
  if (typeof value === 'string' && value) return { en: value, zh: value }
  if (typeof value !== 'object' || value === null) return fallback
  const r = value as Record<string, unknown>
  const en = typeof r.en === 'string' && r.en ? r.en : undefined
  const zh = typeof r.zh === 'string' && r.zh ? r.zh : undefined
  return en || zh ? { en: en ?? zh!, zh: zh ?? en! } : fallback
}

export function matchCatalog(entry: CatalogEntry, b?: BundleInfo) {
  return {
    ...entry,
    bundle: b,
    title: metaText(b?.meta?.title, entry.title),
    description: metaText(b?.meta?.description, entry.description),
  }
}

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

export function isFailedChange(result: ChangeResult): boolean {
  return result.application === 'failed' || result.application === 'cancelled'
}

/** Generate a UUIDv4 even in non-secure HTTP contexts where `crypto.randomUUID` is absent. */
export function newRequestId(cryptoLike: Crypto | undefined = globalThis.crypto): PluginInstallRequestId {
  if (typeof cryptoLike?.randomUUID === 'function') {
    try {
      return cryptoLike.randomUUID() as PluginInstallRequestId
    } catch {
      /* Fall through. */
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
