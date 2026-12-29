import manifest from '../package.json' with { type: 'json' }
import patchesConfig from '../patches.json' with { type: 'json' }
import { summarizeFeatures, type FeatureItem, type Localized } from '../tools/feature-summary.ts'

export const BUNDLE_VERSION: string = manifest.version
export const BUNDLE_PACKAGE = 'dsh-patch-pack'

export type { FeatureItem, Localized, Localized as LocalizedText }

/** Bundled display metadata for one replacement bundle, derived from root patches.json. */
export interface CatalogEntry {
  packageName: string
  upstream: string
  replaces: string[]
  label: Localized
  description: Localized
  features: FeatureItem[]
}

type PackageConfigSlice = {
  upstream: string
  alsoReplaces?: string[]
  label: Localized
  features: FeatureItem[]
}

const configPackages = patchesConfig.packages as Record<string, PackageConfigSlice>

export const CATALOG: readonly CatalogEntry[] = Object.keys(configPackages)
  .sort()
  .map((dir) => {
    const spec = configPackages[dir]!
    return {
      packageName: `@dsh-patch-pack/${dir}`,
      upstream: spec.upstream,
      replaces: [spec.upstream, ...(spec.alsoReplaces ?? [])],
      label: spec.label,
      description: {
        en: summarizeFeatures(spec.features, 'en'),
        zh: summarizeFeatures(spec.features, 'zh'),
      },
      features: spec.features,
    }
  })
