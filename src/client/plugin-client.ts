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
import type { LocalizedText } from '../catalog.ts'

export interface PluginManagerRemote {
  listBundles(options?: { names?: readonly string[] }): Promise<RemoteResult<readonly BundleInfo[]>>
  installBundle(spec: string, options?: InstallBundleOptions): Promise<RemoteResult<ChangeResult>>
  cancelInstall(requestId: PluginInstallRequestId): Promise<RemoteResult<PluginInstallCancellation>>
  removeBundle(name: string): Promise<RemoteResult<ChangeResult>>
  setBundleEnabled(name: string, enabled: boolean): Promise<RemoteResult<ChangeResult>>
  listVersions(name: string, options?: { registry?: string | null }): Promise<RemoteResult<PluginVersionList>>
  updateBundle(
    name: string,
    version: string,
    options?: { registry?: string | null },
  ): Promise<RemoteResult<PluginUpdateResult>>
}

export type FeatureStatus = 'not-installed' | 'enabled' | 'disabled' | 'broken'

export interface VersionInfo {
  state: 'idle' | 'checking' | 'checked' | 'error'
  latest?: string
  registry?: string | null
  message?: string
}

export interface FeatureView {
  packageName: string
  title: LocalizedText
  description: LocalizedText
  icon?: string
  status: FeatureStatus
  enabled: boolean
  installedVersion?: string
  removable: boolean
  updateKind?: 'registry' | 'git'
  errorText?: string
  version: VersionInfo
}

export function isFailedChange(result: ChangeResult): boolean {
  return result.application === 'failed' || result.application === 'cancelled'
}

export function featureStatusOf(bundle: BundleInfo | undefined): FeatureStatus {
  if (bundle === undefined || !bundle.installed) return 'not-installed'
  if (bundle.error !== undefined) return 'broken'
  return bundle.enabled ? 'enabled' : 'disabled'
}

function localizedPair(value: unknown): LocalizedText | undefined {
  if (typeof value === 'string' && value.length > 0) return { en: value, zh: value }
  if (typeof value !== 'object' || value === null) return undefined
  const record = value as Record<string, unknown>
  const en = typeof record.en === 'string' && record.en.length > 0 ? record.en : undefined
  const zh = typeof record.zh === 'string' && record.zh.length > 0 ? record.zh : undefined
  if (en === undefined && zh === undefined) return undefined
  return { en: en ?? zh!, zh: zh ?? en! }
}

export function toFeatureView(
  entry: { packageName: string; title: LocalizedText; description: LocalizedText },
  bundle: BundleInfo | undefined,
  version: VersionInfo = { state: 'idle' },
): FeatureView {
  return {
    packageName: entry.packageName,
    title: localizedPair(bundle?.meta?.title) ?? entry.title,
    description: localizedPair(bundle?.meta?.description) ?? entry.description,
    ...(bundle?.meta?.icon === undefined ? {} : { icon: bundle.meta.icon }),
    status: featureStatusOf(bundle),
    enabled: bundle?.enabled === true,
    ...(bundle?.version === undefined ? {} : { installedVersion: bundle.version }),
    removable: bundle?.removable ?? true,
    ...(bundle?.update === undefined ? {} : { updateKind: bundle.update }),
    ...(bundle?.error !== undefined ? { errorText: bundle.error.diagnostic ?? bundle.error.code } : {}),
    version,
  }
}

export interface VersionTarget {
  version: string
  registry: string | null
}

export function newerTargetFrom(
  list: PluginVersionList,
  installedVersion: string | undefined,
): VersionTarget | undefined {
  if (list.status !== 'listed' || installedVersion === undefined) return undefined
  const first = list.versions.find((item) => item.bundle && item.incompatible === undefined)
  if (first === undefined) return undefined
  return { version: first.version, registry: list.registry }
}

export function failureMessage(error: {
  code: string
  diagnostic?: string
  message?: string
  incompatible?: readonly { name: string; version: string }[]
}): string {
  if (error.code === 'incompatible-version' && error.incompatible !== undefined && error.incompatible.length > 0) {
    return `incompatible-version: ${error.incompatible.map((item) => `${item.name}@${item.version}`).join(', ')}`
  }
  return error.diagnostic ?? error.message ?? error.code
}

export function changeErrorMessage(result: ChangeResult): string {
  const parts: string[] = []
  if (result.error !== undefined) parts.push(failureMessage(result.error))
  if (result.packageResult !== undefined && result.packageResult.exitCode !== 0) {
    parts.push(result.packageResult.output.trim())
  }
  return parts.filter((part) => part.length > 0).join('\n\n') || 'operation failed'
}
