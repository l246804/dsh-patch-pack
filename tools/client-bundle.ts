/**
 * Shared build adapter for DSH client module bundles.
 *
 * Wraps a CJS browser bundle into the `window.__ModuleLoader__.load({ id, factory, meta })`
 * registration the DSH Client module system expects, and moves the emitted CSS into the
 * deferred stylesheet metadata factory so the renderer installs it with the plugin.
 */
import type { Plugin } from 'vite-plus'

const META_PLACEHOLDER = '__DSH_CLIENT_STYLESHEETS__'
const MODULE_PATH_COMMENT = /^\/\/ (?:\.\.\/)+[^\n]*\.(?:[cm]?[jt]sx?|css)\r?\n/gm

/** Content-derived CSS Modules pattern: stable across checkout paths and unique per stylesheet. */
export const DSH_CSS_MODULES_PATTERN = 'dshp_[content-hash]_[local]'

/** Strip relative-path module headers so chunks do not depend on checkout depth. */
export function stripModulePathComments(code: string): string {
  return code.replace(MODULE_PATH_COMMENT, '')
}

/** Baseline modules the DSH Client module table provides to every plugin bundle. */
export const DSH_CLIENT_BASELINE_EXTERNALS = [
  'react',
  'react/jsx-runtime',
  'react-dom',
  'react-dom/client',
  '@deepseek-ai/cordis',
  'zod',
  '@tanstack/react-virtual',
  '@deepseek-ai/dsh-client-store',
  '@deepseek-ai/dsh-client-ui-slots',
  '@deepseek-ai/dsh-client-ui-primitives',
  '@deepseek-ai/dsh-client-ui-primitives/client',
  '@deepseek-ai/dsh-client-ui-dockkit',
] as const

export interface DshClientBundleOptions {
  /** Package name used as the client module registration id. */
  readonly id: string
  /** Package-relative stylesheet key used in the deferred metadata factory. */
  readonly stylesheetPath?: string
}

/**
 * Turn a CJS bundle into a DSH client module registration.
 * - `styles.css?inline` entry (main package): re-exports `stylesheets` through `meta()`.
 * - Extracted `.css` assets (subpackages with `.module.css`): embed the CSS text into `meta()`.
 */
export function dshClientBundle(options: DshClientBundleOptions) {
  const stylesheetPath = options.stylesheetPath ?? 'src/client/client.css'
  const plugin: Plugin = {
    name: 'dsh-client-bundle',
    generateBundle: {
      order: 'post',
      handler(_outputOptions, bundle) {
        let css = ''
        let hasCssAsset = false
        for (const [fileName, item] of Object.entries(bundle)) {
          if (item.type === 'asset' && fileName.endsWith('.css')) {
            hasCssAsset = true
            css += typeof item.source === 'string' ? item.source : Buffer.from(item.source).toString('utf8')
            delete bundle[fileName]
          } else if (item.type === 'chunk') {
            item.code = stripModulePathComments(item.code)
          }
        }
        const stylesheets = hasCssAsset
          ? css
            ? `{${JSON.stringify(stylesheetPath)}:{text:()=>${JSON.stringify(css)}}}`
            : '{}'
          : META_PLACEHOLDER
        for (const item of Object.values(bundle)) {
          if (item.type !== 'chunk' || !item.code.includes(META_PLACEHOLDER)) continue
          item.code = hasCssAsset
            ? item.code.replace(META_PLACEHOLDER, stylesheets)
            : item.code
                .replace(META_PLACEHOLDER, 'registeredStylesheets')
                .replace('window.__ModuleLoader__.load(', 'let registeredStylesheets;window.__ModuleLoader__.load(')
                .replace(
                  'return module.exports}',
                  'registeredStylesheets=module.exports.stylesheets;return module.exports}',
                )
          return
        }
        throw new Error('dsh-client-bundle: client chunk is missing the stylesheet metadata placeholder')
      },
    },
  }
  return {
    banner: `window.__ModuleLoader__.load({id:${JSON.stringify(options.id)},factory:require=>{var module={exports:{}};var exports=module.exports;`,
    footer: `return module.exports},meta:()=>({stylesheets:${META_PLACEHOLDER}})});`,
    css: { fileName: 'client.css', modules: { generateScopedName: DSH_CSS_MODULES_PATTERN } },
    plugins: [plugin],
  }
}
