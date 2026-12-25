import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vite-plus/test'

/** The built client bundle, present after `vp pack`. */
const clientBundle = fileURLToPath(new URL('../lib/client.js', import.meta.url))

const baselineExternals = new Set([
  '@deepseek-ai/dsh-client-store',
  '@deepseek-ai/dsh-client-ui-primitives/client',
  '@tanstack/react-virtual',
  'react',
  'react-dom',
  'react/jsx-runtime',
])

describe.skipIf(!existsSync(clientBundle))('built client bundle', () => {
  it('registers one DSH client module with the package id and baseline externals', async () => {
    const source = await readFile(clientBundle, 'utf8')
    expect(
      source.startsWith('window.__ModuleLoader__.load({id:"@deepseek-ai/dsh-client-ui-chat",factory:require=>{'),
    ).toBe(true)
    const externals = [...source.matchAll(/require\("([^"]+)"\)/g)].map((match) => match[1])
    expect(new Set(externals)).toEqual(baselineExternals)
    expect(source).toContain('exports.apply = apply;')
    expect(source).toContain('exports.inject = inject;')
  })

  it('carries the content marker used by text selection', async () => {
    const source = await readFile(clientBundle, 'utf8')
    expect(source).toContain('data-text-interaction-content')
  })
})
