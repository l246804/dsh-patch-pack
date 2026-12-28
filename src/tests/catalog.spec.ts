import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vite-plus/test'
import type { BundleInfo, ChangeResult } from '@deepseek-ai/dsh-plugin-manager/types'
import { CATALOG } from '../catalog.ts'
import {
  changeErrorMessage,
  featureStatusOf,
  isFailedChange,
  newerTargetFrom,
  toFeatureView,
} from '../client/plugin-client.ts'

const baseBundle: BundleInfo = {
  name: 'pkg',
  official: false,
  availability: 'profile',
  enabled: true,
  installed: true,
  optional: false,
  removable: true,
  rows: [],
  overrides: [],
}

describe('built-in plugin catalog', () => {
  it('lists workspace packages that exist on disk with a bundle patch and matching package name', () => {
    expect(CATALOG.length).toBeGreaterThan(0)
    const seen = new Set<string>()
    for (const entry of CATALOG) {
      expect(seen.has(entry.packageName)).toBe(false)
      seen.add(entry.packageName)
      const short = entry.packageName.replace('@dsh-patch-pack/', '')
      const dir = `packages/${short}`
      expect(existsSync(`${dir}/package.json`)).toBe(true)
      const pkg = JSON.parse(readFileSync(`${dir}/package.json`, 'utf8')) as {
        name: string
        dsh?: { bundle?: { patch?: string }; client?: { platform?: string } }
        engines?: { dsh?: string }
        exports?: Record<string, unknown>
      }
      expect(pkg.name).toBe(entry.packageName)
      expect(pkg.dsh?.bundle?.patch).toBe('./cordis.patch.yml')
      expect(existsSync(`${dir}/cordis.patch.yml`)).toBe(true)
      expect(pkg.engines?.dsh).toBeDefined()
      if (pkg.dsh?.client) {
        expect(pkg.dsh.client.platform).toBe('web')
        expect(pkg.exports?.['./client']).toBeDefined()
      }
    }
  })

  it('derives feature status and localized metadata from real bundle state', () => {
    expect(featureStatusOf(undefined)).toBe('not-installed')
    expect(featureStatusOf(baseBundle)).toBe('enabled')
    expect(featureStatusOf({ ...baseBundle, enabled: false })).toBe('disabled')
    expect(featureStatusOf({ ...baseBundle, error: { code: 'load-failed' } as never })).toBe('broken')
    expect(featureStatusOf({ ...baseBundle, installed: false, enabled: false })).toBe('not-installed')

    const entry = CATALOG[0]!
    const view = toFeatureView(entry, {
      ...baseBundle,
      version: '0.1.1',
      update: 'registry',
      meta: { title: { en: 'From meta', zh: '元数据标题' } },
    })
    expect(view.title).toEqual({ en: 'From meta', zh: '元数据标题' })
    expect(view.description).toEqual(entry.description)
    expect(view.installedVersion).toBe('0.1.1')
    expect(view.updateKind).toBe('registry')
    expect(toFeatureView(entry, undefined).status).toBe('not-installed')
  })

  it('finds the newest installable update version and formats change errors', () => {
    const target = newerTargetFrom(
      {
        status: 'listed',
        installed: '0.1.0',
        registry: 'https://registry.npmjs.org/',
        attempts: [],
        omitted: 0,
        versions: [
          {
            version: '0.2.0',
            tags: [],
            prerelease: true,
            bundle: true,
            incompatible: { name: 'a', version: '0.2.0', runtimeVersion: '0.4.0-rc.1', requirements: {} },
          },
          { version: '0.1.5', tags: ['latest'], prerelease: false, bundle: true },
        ],
      },
      '0.1.0',
    )
    expect(target).toEqual({ version: '0.1.5', registry: 'https://registry.npmjs.org/' })

    const refused = newerTargetFrom(
      {
        status: 'refused',
        problem: 'not-updatable',
        reason: 'not a registry dependency',
        attempts: [],
      },
      '0.1.0',
    )
    expect(refused).toBeUndefined()

    const failed: ChangeResult = {
      changed: false,
      application: 'failed',
      stage: 'install',
      target: 'pkg',
      error: { code: 'operation-error', diagnostic: 'pnpm failed' },
    }
    expect(isFailedChange(failed)).toBe(true)
    expect(changeErrorMessage(failed)).toContain('pnpm failed')
  })
})
