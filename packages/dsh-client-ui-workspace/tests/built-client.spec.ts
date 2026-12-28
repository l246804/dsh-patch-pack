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
        'window.__ModuleLoader__.load({id:"@dsh-patch-pack/dsh-client-ui-workspace",factory:require=>{',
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
    const match = /"projectRow":\s*"([^"]+)"/.exec(source)
    expect(match?.[1]).toBeDefined()
    expect(source).toContain(`.${match![1]}`)
    expect(source).not.toContain('<style>')
  })

  it('ships the Move to top action and its localized copy', async () => {
    const source = await readFile(clientBundle, 'utf8')
    expect(source).toContain('workspace.moveToTop')
    expect(source).toContain('menu.moveToTop')
    expect(source).toContain('移至顶部')
  })
})
