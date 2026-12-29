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
  label: Localized
  description: Localized
  features: FeatureItem[]
}

const configPackages: Record<string, { upstream: string; label: Localized; features: FeatureItem[] }> =
  Object.fromEntries(
    Object.entries(patchesConfig.packages).map(([dir, spec]) => [
      dir,
      { upstream: spec.upstream, label: spec.label, features: spec.features },
    ]),
  )

export const CATALOG: readonly CatalogEntry[] = Object.keys(configPackages)
  .sort()
  .map((dir) => {
    const spec = configPackages[dir]
    if (!spec) throw new Error(`patches.json: missing package spec for ${dir}`)
    return {
      packageName: `@dsh-patch-pack/${dir}`,
      upstream: spec.upstream,
      label: spec.label,
      description: { en: summarizeFeatures(spec.features, 'en'), zh: summarizeFeatures(spec.features, 'zh') },
      features: spec.features,
    }
  })
