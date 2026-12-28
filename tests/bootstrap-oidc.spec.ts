import { describe, expect, it, vi } from 'vite-plus/test'
import { collectPackages, packageExistsOnNpm, placeholderManifest } from '../tools/bootstrap-oidc.ts'

describe('OIDC bootstrap', () => {
  it('collects all publishable workspace packages sorted by name', () => {
    const packages = collectPackages()
    expect(packages.map((entry) => entry.manifest.name)).toEqual([
      '@dsh-patch-pack/dsh-client-ui-sidebar-files',
      '@dsh-patch-pack/dsh-client-ui-workspace',
      '@dsh-patch-pack/dsh-exec-host',
      'dsh-patch-pack',
    ])
  })

  it('distinguishes existing packages from missing packages using registry status', async () => {
    const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }))
    expect(await packageExistsOnNpm('dsh-patch-pack', fetchMock as typeof fetch)).toBe(true)
    expect(fetchMock).toHaveBeenCalledWith(
      'https://registry.npmjs.org/dsh-patch-pack',
      expect.objectContaining({ method: 'HEAD' }),
    )

    const missingMock = vi.fn(async () => new Response('{}', { status: 404 }))
    expect(await packageExistsOnNpm('@dsh-patch-pack/dsh-exec-host', missingMock as unknown as typeof fetch)).toBe(
      false,
    )
    expect(missingMock).toHaveBeenCalledWith(
      'https://registry.npmjs.org/@dsh-patch-pack%2fdsh-exec-host',
      expect.objectContaining({ method: 'HEAD' }),
    )
  })

  it('builds a placeholder manifest pinned to the given bootstrap version and public access', () => {
    const entry = collectPackages()[0]
    const placeholder = placeholderManifest(entry, '0.0.0-bootstrap.12345')
    expect(placeholder).toMatchObject({
      name: entry.manifest.name,
      version: '0.0.0-bootstrap.12345',
      publishConfig: { access: 'public' },
    })
    expect(placeholder.dependencies).toBeUndefined()
  })

  it('creates placeholder manifests without dependencies so no unpublished package blocks placeholder publish', () => {
    for (const entry of collectPackages()) {
      const placeholder = placeholderManifest(entry, '0.0.0-bootstrap.12345')
      expect(placeholder.dependencies).toBeUndefined()
      expect(placeholder.version).toBe('0.0.0-bootstrap.12345')
    }
  })
})
