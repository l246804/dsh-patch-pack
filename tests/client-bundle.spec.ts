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
      const css = `.${suffix}_root { color: red; } .other_${suffix} { color: blue; }`
      const chunk = `// ../../${suffix}/src/A.module.css\nvar A_module_default = {\n\t"root": "${suffix}_root",\n\t"other": "other_${suffix}"\n};`
      return stabilizeClientClasses(css, [chunk])
    }
    const one = buildWithSuffix('AbCdEf')
    const two = buildWithSuffix('987654')
    expect(one).toEqual(two)
    expect(one.css).not.toContain('AbCdEf')
    for (const className of one.chunks[0].match(/dshp_[a-f0-9]{10}/g) ?? []) {
      expect(one.css).toContain(`.${className}`)
    }
  })
})
