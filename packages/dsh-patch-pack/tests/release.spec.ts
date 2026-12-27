import { describe, expect, it } from 'vite-plus/test'
import { distTagForVersion, nextSharedVersion } from '../../../tools/release.ts'

describe('release version helpers', () => {
  it('maps prerelease identifiers to npm dist-tags', () => {
    expect(distTagForVersion('0.1.0')).toBeUndefined()
    expect(distTagForVersion('0.1.0-alpha.1')).toBe('alpha')
    expect(distTagForVersion('0.1.0-canary.2')).toBe('canary')
    expect(distTagForVersion('0.1.0-rc.1')).toBe('next')
    expect(distTagForVersion('0.1.0-beta.1')).toBe('next')
  })

  it('computes the next shared version from a release type or explicit version', () => {
    expect(nextSharedVersion('0.0.0', 'major')).toBe('1.0.0')
    expect(nextSharedVersion('1.2.3', 'minor')).toBe('1.3.0')
    expect(nextSharedVersion('1.2.3', 'patch')).toBe('1.2.4')
    expect(nextSharedVersion('1.2.3', '0.1.0-rc.1')).toBe('0.1.0-rc.1')
    expect(() => nextSharedVersion('1.2.3', 'next')).toThrow('version must be')
  })
})
