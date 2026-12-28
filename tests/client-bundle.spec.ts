import { describe, expect, it } from 'vite-plus/test'
import { stabilizeClientClasses, stripModulePathComments } from '../tools/client-bundle.ts'

describe('deterministic client bundle output', () => {
  it('strips checkout-relative module path comments while keeping package-relative headers', () => {
    const code = [
      '// src/client/index.ts',
      'const a = 1;',
      '// ../../node_modules/.pnpm/foo@1.0/node_modules/foo/index.js',
      'const b = 2;',
    ].join('\n')
    expect(stripModulePathComments(code)).toBe(['// src/client/index.ts', 'const a = 1;', 'const b = 2;'].join('\n'))
  })

  it('produces identical class maps and stylesheet selectors from different build paths', () => {
    const buildWithSuffix = (suffix: string) => {
      // Lightning CSS escapes selectors whose hash starts with a digit (e.g. \39 87654_root).
      const selector = (name: string) => (name.startsWith('9') ? '.\\39 ' : '.') + name.slice(1)
      const css = `${selector(`${suffix}_root`)} { color: red; } .other_${suffix} { color: blue; }`
      const chunk = `// ../../${suffix}/src/A.module.css\nvar A_module_default = {\n\t"root": "${suffix}_root",\n\t"other": "other_${suffix}"\n};`
      return stabilizeClientClasses(css, [chunk])
    }
    const one = buildWithSuffix('9AbCdEf')
    const two = buildWithSuffix('987654a')
    expect(one).toEqual(two)
    expect(one.css).not.toContain('AbCdEf')
    expect(one.css).not.toContain('987654a')
    for (const className of one.chunks[0].match(/dshp_[a-f0-9]{10}/g) ?? []) {
      expect(one.css).toContain(`.${className}`)
    }
  })

  it('keeps class names that share a prefix (such as sectionHead and sectionHeadLeft) distinct in CSS and JS maps', () => {
    const css =
      '.sectionHead_hash1 { display: flex; } .sectionHeadLeft_hash2 { display: flex; } .targets_hash3 { display: flex; }'
    const chunk = [
      'var EditProjectDialog_module_default = {',
      '"sectionHead": "sectionHead_hash1",',
      '"sectionHeadLeft": "sectionHeadLeft_hash2",',
      '"targets": "targets_hash3"',
      '};',
    ].join('\n')
    const result = stabilizeClientClasses(css, [chunk])
    const mapBody = /= (\{[^;]*\})/.exec(result.chunks[0] ?? '')?.[1] ?? '{}'
    const mapped = JSON.parse(mapBody) as Record<string, string>
    for (const local of ['sectionHead', 'sectionHeadLeft', 'targets'] as const) {
      expect(result.css).toContain(`.${mapped[local]} { display: flex; }`)
    }
  })

  it('produces identical keyframe names and animation references from different build paths', () => {
    const buildWithPrefix = (prefix: string) => {
      const css = [
        `.${prefix}_wide { animation: ${prefix}_wide-in .2s ease, 2s linear ${prefix}_pulse infinite; }`,
        `@keyframes ${prefix}_wide-in { from { opacity: 0; } }`,
        `@keyframes ${prefix}_pulse { from { opacity: .5; } }`,
      ].join('\n')
      const chunk = [
        'var Rows_module_default = {',
        `"wide": "${prefix}_wide",`,
        `"wide-in": "${prefix}_wide-in",`,
        `"pulse": "${prefix}_pulse"`,
        '};',
      ].join('\n')
      return stabilizeClientClasses(css, [chunk])
    }
    const one = buildWithPrefix('jBlF5W')
    const two = buildWithPrefix('D1pBDW')
    expect(one).toEqual(two)
    expect(one.css).not.toContain('jBlF5W')
    expect(one.css).not.toContain('D1pBDW')
    expect(one.css).toContain('@keyframes ')
    for (const value of Object.values(
      JSON.parse(/= (\{[^;]*\})/.exec(one.chunks[0])?.[1] ?? '{}') as Record<string, string>,
    )) {
      expect(one.css).toContain(value)
    }
  })

  it('matches the CSS escape produced by real Lightning CSS for leading-digit hashes', () => {
    const chunk = 'var EditProjectDialog_module_default = {\n\t"dialog": "2FE8W_dialog"\n};'
    // Real escaped selector captured from a non-deterministic build: .\32 FE8W_dialog
    const css = '.\\32 FE8W_dialog { width: 10px; }'
    const result = stabilizeClientClasses(css, [chunk])
    const mapped = /"dialog": "(dshp_[a-f0-9]{10})"/.exec(result.chunks[0])?.[1]
    expect(mapped).toBeDefined()
    expect(result.css).toBe(`.${mapped} { width: 10px; }`)
    expect(result.css).not.toContain('2FE8W')
    expect(result.css).not.toContain('\\32 ')
  })
})
