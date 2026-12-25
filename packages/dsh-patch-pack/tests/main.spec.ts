import { describe, expect, it } from 'vite-plus/test'
import { name } from '../src/index.ts'

describe('dsh-patch-pack main package', () => {
  it('exposes the plugin name', () => {
    expect(name).toBe('dsh-patch-pack')
  })
})
