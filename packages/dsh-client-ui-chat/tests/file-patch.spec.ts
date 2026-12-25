import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vite-plus/test'
import { composeEdits, disableFeature, enableFeature, type PatchEdit } from '../../../tools/file-patch.ts'

function sha(value: string | Buffer): string {
  return createHash('sha256').update(value).digest('hex')
}

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'dsh-file-patch-'))
  const install = join(root, 'install')
  const repo = join(root, 'repo')
  const state = join(root, 'state.json')
  mkdirSync(join(install, 'node_modules/@deepseek-ai/dsh-demo/lib'), { recursive: true })
  writeFileSync(join(install, 'package.json'), JSON.stringify({ name: '@deepseek-ai/dsh', version: '0.4.0-alpha.1' }))
  writeFileSync(join(install, 'node_modules/@deepseek-ai/dsh-demo/lib/index.js'), 'abcdef')
  mkdirSync(join(repo, 'packages/dsh-demo/lib'), { recursive: true })
  writeFileSync(join(repo, 'packages/dsh-demo/lib/index.js'), 'XYZ')
  writeFileSync(
    join(repo, 'packages/dsh-demo/patch.json'),
    JSON.stringify({
      dsh: '0.4.0-alpha.1',
      features: [
        {
          id: 'demo',
          edits: [
            {
              package: '@deepseek-ai/dsh-demo',
              path: 'lib/index.js',
              beforeSha256: sha('abcdef'),
              start: 0,
              end: 3,
              artifact: 'lib/index.js',
              sha256: sha('XYZ'),
            },
          ],
        },
      ],
    }),
  )
  return { install, repo, state, target: join(install, 'node_modules/@deepseek-ai/dsh-demo/lib/index.js') }
}

describe('file-patch feature controller', () => {
  it('enables and disables one feature by composing against the baseline', () => {
    const f = fixture()
    enableFeature('demo', { installDir: f.install, state: f.state, repoRoot: f.repo })
    expect(readFileSync(f.target, 'utf8')).toBe('XYZdef')
    disableFeature('demo', { installDir: f.install, state: f.state, repoRoot: f.repo })
    expect(readFileSync(f.target, 'utf8')).toBe('abcdef')
  })

  it('writes nothing when the baseline hash does not match', () => {
    const f = fixture()
    writeFileSync(f.target, 'changed')
    expect(() => enableFeature('demo', { installDir: f.install, state: f.state, repoRoot: f.repo })).toThrow(
      'baseline hash mismatch',
    )
    expect(readFileSync(f.target, 'utf8')).toBe('changed')
  })

  it('rejects a version mismatch before writing', () => {
    const f = fixture()
    writeFileSync(join(f.install, 'package.json'), JSON.stringify({ version: '9.9.9' }))
    expect(() => enableFeature('demo', { installDir: f.install, state: f.state, repoRoot: f.repo })).toThrow(
      'version mismatch',
    )
    expect(readFileSync(f.target, 'utf8')).toBe('abcdef')
  })

  it('composes disjoint edits and rejects overlap', () => {
    const edit = (start: number, end: number, replacement: string): PatchEdit => ({
      package: '@deepseek-ai/dsh-demo',
      path: 'lib/index.js',
      beforeSha256: sha('abcdef'),
      start,
      end,
      artifact: replacement,
      sha256: sha(replacement),
    })
    const read = (item: PatchEdit) => Buffer.from(item.artifact)
    expect(composeEdits(Buffer.from('abcdef'), [edit(4, 6, 'YZ'), edit(0, 1, 'X')], read).toString()).toBe('XbcdYZ')
    expect(() => composeEdits(Buffer.from('abcdef'), [edit(0, 3, 'X'), edit(2, 4, 'Y')], read)).toThrow('overlapping')
  })
})
