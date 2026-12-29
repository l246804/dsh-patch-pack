/**
 * Shared build adapter for DSH client module bundles.
 *
 * Wraps a CJS browser bundle into the `window.__ModuleLoader__.load({ id, factory, meta })`
 * registration the DSH Client module system expects, and moves the emitted CSS into the
 * deferred stylesheet metadata factory so the renderer installs it with the plugin.
 */
/** Placeholder replaced in the emitted chunk by the generated stylesheet metadata. */
const META_PLACEHOLDER = '__DSH_CLIENT_STYLESHEETS__'

import { createHash } from 'node:crypto'

const MODULE_PATH_COMMENT = /^\/\/ (?:\.\.\/)+[^\n]*\.(?:[cm]?[jt]sx?|css)\n/gm

/** Strip relative-path module headers so chunks do not depend on checkout depth. */
export function stripModulePathComments(code: string): string {
  return code.replace(MODULE_PATH_COMMENT, '')
}

/** Escape a class name for use after `.` in a CSS selector per the CSS Syntax Module. */
function escapeCssIdentifier(value: string): string {
  let out = ''
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index)
    const char = value[index]
    if (code === 0) {
      out += '\uFFFD'
      continue
    }
    if ((code >= 0x1 && code <= 0x1f) || code === 0x7f || (index === 0 && code >= 0x30 && code <= 0x39)) {
      out += `\\${code.toString(16)} `
      continue
    }
    if (char === '\\') {
      out += '\\\\'
      continue
    }
    if (
      code >= 0x80 ||
      char === '-' ||
      char === '_' ||
      (code >= 0x30 && code <= 0x39) ||
      (code >= 0x41 && code <= 0x5a) ||
      (code >= 0x61 && code <= 0x7a)
    ) {
      out += char
    } else {
      out += `\\${char}`
    }
  }
  return out
}

/**
 * Replace path-derived CSS Modules hashes with hashes of the module and local class names.
 * Updates both the class maps in JavaScript and the matching selectors in the extracted CSS.
 */
export function stabilizeClientClasses(css: string, chunks: string[]): { css: string; chunks: string[] } {
  const renames = new Map<string, string>()
  const nextChunks = chunks.map((code) =>
    stripModulePathComments(code).replace(
      /var (\w+)_module_default = \{([\s\S]*?)\}/g,
      (_full, modVar: string, body: string) => {
        const nextBody = body.replace(/"([^"]+)":\s*"([^"]+)"/g, (_m, localKey: string, scopedName: string) => {
          const nextName = `dshp_${createHash('sha256').update(`${modVar}:${localKey}`).digest('hex').slice(0, 10)}`
          renames.set(scopedName, nextName)
          return `${JSON.stringify(localKey)}: ${JSON.stringify(nextName)}`
        })
        return `var ${modVar}_module_default = {${nextBody}}`
      },
    ),
  )
  if (renames.size === 0) return { css, chunks: nextChunks }
  const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const codeNames = [...renames.keys()].sort((a, b) => b.length - a.length)
  const codePattern = new RegExp(codeNames.map(escapeRegExp).join('|'), 'g')
  const renamedChunks = nextChunks.map((code) => code.replace(codePattern, (name) => renames.get(name) ?? name))

  const cssNames = [
    ...new Set(
      codeNames.flatMap((name) => {
        const escaped = escapeCssIdentifier(name)
        return escaped === name ? [name] : [escaped, name]
      }),
    ),
  ].sort((a, b) => b.length - a.length)
  const cssLookup = new Map<string, string>()
  for (const [from, to] of renames) {
    cssLookup.set(from, to)
    cssLookup.set(escapeCssIdentifier(from), escapeCssIdentifier(to))
  }
  const classCss = css.replace(
    new RegExp(`\\.(${cssNames.map(escapeRegExp).join('|')})(?![\\w-]|\\\\[0-9a-fA-F]{1,6}[ \\t]?|\\\\[^\\s])`, 'g'),
    (_full, name: string) => `.${cssLookup.get(name) ?? name}`,
  )
  // Lightning CSS also scopes @keyframes names into the CSS module exports; rewrite both declarations and references.
  const scopedNames = [...renames.keys()].sort((a, b) => b.length - a.length)
  const scopedPattern = new RegExp(`\\b(${scopedNames.map(escapeRegExp).join('|')})(?![\\w-])`, 'g')
  const replaceScoped = (text: string): string => text.replace(scopedPattern, (name) => renames.get(name) ?? name)
  const nextCss = classCss.replace(
    /(@keyframes\s+)([a-zA-Z0-9_-]+)|((?:animation(?:-name)?\s*:[^;{}]*))/g,
    (full, prefix: string | undefined, keyframesName: string | undefined, decl: string | undefined) => {
      if (prefix !== undefined && keyframesName !== undefined) return `${prefix}${replaceScoped(keyframesName)}`
      if (decl !== undefined) return replaceScoped(decl)
      return full
    },
  )
  for (const from of cssNames) {
    if (nextCss.includes(`.${from}`)) throw new Error(`client-bundle: unreplaced CSS module class ${from}`)
  }
  return { css: nextCss, chunks: renamedChunks }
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
        let hasCssAsset = false
        for (const [fileName, item] of Object.entries(bundle)) {
          if (item.type !== 'asset' || !fileName.endsWith('.css')) continue
          hasCssAsset = true
          css += typeof item.source === 'string' ? item.source : Buffer.from(item.source).toString('utf8')
          delete bundle[fileName]
        }
        const chunkItems = Object.values(bundle).filter((item): item is BundleChunk => item.type === 'chunk')
        const stabilized = stabilizeClientClasses(
          css,
          chunkItems.map((item) => item.code),
        )
        chunkItems.forEach((item, index) => {
          item.code = stabilized.chunks[index] ?? item.code
        })
        const inlineEntry = !hasCssAsset
        const stylesheets = hasCssAsset
          ? css === ''
            ? '{}'
            : `{${JSON.stringify(stylesheetPath)}:{text:()=>${JSON.stringify(stabilized.css)}}}`
          : META_PLACEHOLDER
        let replaced = false
        for (const item of Object.values(bundle)) {
          if (item.type !== 'chunk' || !item.code.includes(META_PLACEHOLDER)) continue
          if (inlineEntry) {
            item.code = item.code
              .replace(META_PLACEHOLDER, 'registeredStylesheets')
              .replace('window.__ModuleLoader__.load(', 'let registeredStylesheets;window.__ModuleLoader__.load(')
              .replace(
                'return module.exports}',
                'registeredStylesheets=module.exports.stylesheets;return module.exports}',
              )
          } else {
            item.code = item.code.replace(META_PLACEHOLDER, stylesheets)
          }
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
