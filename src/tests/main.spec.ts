import { describe, expect, it } from 'vite-plus/test'
import { name, CATALOG, BUNDLE_PACKAGE } from '../index.ts'

describe('dsh-patch-pack main package', () => {
  it('exposes the plugin name and feature catalog', () => {
    expect(name).toBe('dsh-patch-pack')
    expect(BUNDLE_PACKAGE).toBe('dsh-patch-pack')
    expect(CATALOG.map((entry) => entry.packageName)).toEqual([
      '@dsh-patch-pack/dsh-client-ui-sidebar-files',
      '@dsh-patch-pack/dsh-client-ui-workspace',
      '@dsh-patch-pack/dsh-exec-host',
    ])
  })
})
