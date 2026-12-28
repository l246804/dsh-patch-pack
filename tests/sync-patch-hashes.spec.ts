import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vite-plus/test'
import { computeSyncedFiles, syncPatchHashes } from '../tools/sync-patch-hashes.ts'
import { generate, renderPatchList } from '../tools/patch-list.ts'
import type { PatchManifest } from '../src/patch-types.ts'

describe('patch artifact hash sync', () => {
  it('recomputes artifact sha256 from current bytes and keeps baseline fields unchanged', () => {
    const artifact = Buffer.from('daemon with version 0.1.0-beta.1')
    const manifest: PatchManifest = {
      dsh: '0.4.0-rc.1',
      features: [
        {
          id: 'demo',
          title: { en: 'Demo', zh: '演示' },
          description: { en: 'Demo patch', zh: '演示补丁' },
          conflictsWith: [],
          edits: [
            {
              package: '@deepseek-ai/dsh-demo',
              path: 'lib/daemon.js',
              beforeSha256: 'before-hash',
              start: 0,
              end: 335700,
              artifact: 'lib/daemon.js',
              sha256: 'old-hash',
            },
          ],
        },
      ],
    }
    const { manifests, generated } = computeSyncedFiles(
      [{ dir: '/repo/packages/demo', packageName: '@dsh-patch-pack/demo', manifest }],
      () => artifact,
    )
    const expected = createHash('sha256').update(artifact).digest('hex')
    const written = JSON.parse(manifests.get('/repo/packages/demo/patch.json') ?? '{}') as PatchManifest
    expect(written.features[0]?.edits[0]).toEqual({
      package: '@deepseek-ai/dsh-demo',
      path: 'lib/daemon.js',
      beforeSha256: 'before-hash',
      start: 0,
      end: 335700,
      artifact: 'lib/daemon.js',
      sha256: expected,
    })
    expect(generated).toContain(`sha256: '${expected}'`)
    expect(generated).toContain("packageName: '@dsh-patch-pack/demo'")
  })

  it('is a no-op on built manifests and matches the patch-list generator byte for byte', () => {
    expect(syncPatchHashes()).toEqual([])
    const result = computeSyncedFiles([], () => Buffer.alloc(0))
    expect(result.generated).toBe(renderPatchList([]))
    expect(generate()).toContain('PATCH_LIST')
  })
})
