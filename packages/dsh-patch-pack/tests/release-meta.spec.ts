import { describe, expect, it } from 'vite-plus/test'
import { npmTagForVersion, prereleaseForVersion } from '../../../tools/release-meta.ts'

describe('release metadata', () => {
  it('maps a version suffix to the npm dist-tag and prerelease flag', () => {
    expect(npmTagForVersion('0.1.0')).toBe('latest')
    expect(prereleaseForVersion('0.1.0')).toBe(false)
    expect(npmTagForVersion('0.1.0-rc.1')).toBe('rc')
    expect(prereleaseForVersion('0.1.0-rc.1')).toBe(true)
    expect(npmTagForVersion('0.1.0-beta.2')).toBe('beta')
    expect(npmTagForVersion('0.1.0-alpha.1')).toBe('alpha')
  })
})
