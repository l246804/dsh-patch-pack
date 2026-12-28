import { describe, expect, it, vi } from 'vite-plus/test'
import { collectPackages, packageExistsOnNpm, placeholderManifest, runNpm } from '../tools/bootstrap-oidc.ts'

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

  it('builds a placeholder manifest pinned to the bootstrap dist-tag version and public access', () => {
    const entry = collectPackages()[0]
    const placeholder = placeholderManifest(entry)
    expect(placeholder).toMatchObject({
      name: entry.manifest.name,
      version: '0.0.0-bootstrap',
      publishConfig: { access: 'public' },
    })
    expect(placeholder.dependencies).toBeUndefined()
  })

  it('passes npm flags in a form npm accepts for --version and --dry-run publish', async () => {
    const result = await runNpm(['publish', '--access=public', '--tag=bootstrap', '--dry-run=true'], {})
    expect(result.status).toBe(0)
    expect(`${result.stdout}${result.stderr}`).not.toContain('Unknown option')
    expect(`${result.stdout}${result.stderr}`).not.toContain('Unknown positional argument')
  })
})
