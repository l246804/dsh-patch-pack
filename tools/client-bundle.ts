/**
 * Shared build adapter for DSH client plugin bundles.
 *
 * Wraps a CJS browser bundle into the `window.__ModuleLoader__.load({ id, factory, meta })`
 * registration the DSH Client module system expects, and moves the emitted CSS into the
 * deferred stylesheet metadata factory so the renderer installs it with the plugin.
 */
import { readFileSync } from 'node:fs'

/** Placeholder replaced in the emitted chunk by the generated stylesheet metadata. */
const META_PLACEHOLDER = '__DSH_CLIENT_STYLESHEETS__'

/** Baseline modules the DSH Client module table provides to every plugin bundle. */
export const DSH_CLIENT_BASELINE_EXTERNALS = [
  'react',
  'react/jsx-runtime',
  '@deepseek-ai/cordis',
  '@deepseek-ai/dsh-client-store',
  '@deepseek-ai/dsh-client-ui-primitives/client',
] as const

interface BundleChunk {
  type: 'chunk'
  code: string
}

interface BundleAsset {
  type: 'asset'
  source: string | Uint8Array
}

type BundleItem = BundleChunk | BundleAsset

/** Build input for one DSH client module registration. */
export interface DshClientBundleOptions {
  /** Package name used as the client module registration id. */
  readonly id: string
  /** Package-relative stylesheet key used in the deferred metadata factory. */
  readonly stylesheetPath?: string
}

/**
 * Read the package name from its manifest.
 * @param manifestUrl - `new URL('./package.json', import.meta.url)` of the package config.
 * @returns the package name stamped into the client module registration.
 */
export function packageNameOf(manifestUrl: URL): string {
  const manifest = JSON.parse(readFileSync(manifestUrl, 'utf8')) as { name?: unknown }
  if (typeof manifest.name !== 'string' || manifest.name === '') {
    throw new Error(`${manifestUrl.pathname}: package.json has no name`)
  }
  return manifest.name
}

/**
 * Create the Vite+ pack settings that turn a CJS bundle into a DSH client module.
 * @param options - registration id and stylesheet key.
 * @returns banner, footer, and the post-order plugin that injects stylesheet metadata.
 */
export function dshClientBundle(options: DshClientBundleOptions) {
  const stylesheetPath = options.stylesheetPath ?? 'src/client/client.css'
  const plugin = {
    name: 'dsh-client-bundle',
    generateBundle: {
      order: 'post' as const,
      handler(_outputOptions: unknown, bundle: Record<string, BundleItem>): void {
        let css = ''
        let replaced = false
        for (const [fileName, item] of Object.entries(bundle)) {
          if (item.type !== 'asset' || !fileName.endsWith('.css')) continue
          css += typeof item.source === 'string' ? item.source : Buffer.from(item.source).toString('utf8')
          delete bundle[fileName]
        }
        const stylesheets = css === '' ? '{}' : `{${JSON.stringify(stylesheetPath)}:{text:()=>${JSON.stringify(css)}}}`
        for (const item of Object.values(bundle)) {
          if (item.type !== 'chunk' || !item.code.includes(META_PLACEHOLDER)) continue
          item.code = item.code.replace(META_PLACEHOLDER, stylesheets)
          replaced = true
        }
        if (!replaced) {
          throw new Error('dsh-client-bundle: client chunk is missing the stylesheet metadata placeholder')
        }
      },
    },
  }
  return {
    banner: `window.__ModuleLoader__.load({id:${JSON.stringify(options.id)},factory:require=>{var module={exports:{}};var exports=module.exports;`,
    footer: `return module.exports},meta:()=>({stylesheets:${META_PLACEHOLDER}})});`,
    plugins: [plugin],
  }
}
