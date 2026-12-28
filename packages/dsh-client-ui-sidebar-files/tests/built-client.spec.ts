import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vite-plus/test'

/** The built client bundle, present after `vp pack`. */
const clientBundle = fileURLToPath(new URL('../lib/client.js', import.meta.url))

const baselineExternals = new Set([
  '@deepseek-ai/cordis',
  '@deepseek-ai/dsh-client-store',
  '@deepseek-ai/dsh-client-ui-primitives/client',
  'react',
  'react/jsx-runtime',
])

describe.skipIf(!existsSync(clientBundle))('built client bundle', () => {
  it('registers one DSH client module with the package id and baseline externals', async () => {
    const source = await readFile(clientBundle, 'utf8')
    expect(
      source.startsWith(
        'window.__ModuleLoader__.load({id:"@dsh-patch-pack/dsh-client-ui-sidebar-files",factory:require=>{',
      ),
    ).toBe(true)
    const externals = [...source.matchAll(/require\("([^"]+)"\)/g)].map((match) => match[1])
    expect(new Set(externals)).toEqual(baselineExternals)
    expect(source).toContain('exports.apply = apply;')
    expect(source).toContain('exports.inject = inject;')
  })

  it('carries compiled stylesheets in the deferred metadata factory', async () => {
    const source = await readFile(clientBundle, 'utf8')
    expect(source).toContain('},meta:()=>({stylesheets:{"src/client/client.css":{text:()=>"')
    expect(source).toContain('data-files-page')
    expect(source).not.toContain('<style>')
  })

  it('ships both files page defaults', async () => {
    const source = await readFile(clientBundle, 'utf8')
    expect(source).toContain('replaceTab')
    expect(source).toContain('searchBarOpen')
  })
})
