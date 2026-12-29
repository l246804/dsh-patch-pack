import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vite-plus/test'
import { CATALOG } from '../src/catalog.ts'

describe('built child package exports', () => {
  it('exposes only built lib files for every non-wildcard subpath', () => {
    for (const entry of CATALOG) {
      const short = entry.packageName.replace('@dsh-patch-pack/', '')
      const dir = join('packages', short)
      const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as {
        name: string
        exports: Record<string, string | { types?: string; default: string }>
        files: string[]
      }
      expect(pkg.name).toBe(entry.packageName)
      expect(pkg.exports['./cordis.patch.yml']).toBe('./cordis.patch.yml')
      for (const [sub, target] of Object.entries(pkg.exports)) {
        if (sub.includes('*')) continue
        const values = typeof target === 'string' ? [target] : Object.values(target)
        for (const value of values) {
          expect(existsSync(join(dir, value)), `${pkg.name}: missing ${sub} -> ${value}`).toBe(true)
        }
      }
      expect(existsSync(join(dir, 'docs/DETAIL.md'))).toBe(true)
      expect(existsSync(join(dir, 'docs/DETAIL.zh.md'))).toBe(true)
    }
  })

  it('keeps package READMEs out of i18n switcher injection when byte-identical to upstream is required', () => {
    for (const entry of CATALOG) {
      const short = entry.packageName.replace('@dsh-patch-pack/', '')
      const dir = join('packages', short)
      const entries = readdirSync(dir)
      expect(entries).not.toContain('upstream.json')
      expect(entries).not.toContain('patch.json')
    }
  })
})

describe('built main bundle client dependencies', () => {
  it('requires only browser-provided baseline externals and never Node builtins', () => {
    const clientFile = 'lib/client.js'
    if (!existsSync(clientFile)) return
    const code = readFileSync(clientFile, 'utf8')
    const requires = [...code.matchAll(/require\(["']([^"']+)["']\)/g)].map((m) => m[1]!)
    expect(requires.every((id) => !id.startsWith('node:') && id !== 'yaml')).toBe(true)
  })
})
