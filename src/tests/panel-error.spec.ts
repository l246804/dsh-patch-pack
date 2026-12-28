import { describe, expect, it } from 'vite-plus/test'
import { asPanelError, classifyHttpError, fetchPanelJson } from '../client/panel-error.ts'
import { dictionaries } from '../client/locales.ts'

describe('panel error classification', () => {
  it('maps an empty-body framework 405 to stale-host so the user is told to restart DSH', () => {
    const error = classifyHttpError(405, '')
    expect(error.kind).toBe('stale-host')
    expect(error.status).toBe(405)
    expect(error.detail).toContain('405')
  })

  it('prefers actionable structured server codes over raw messages', () => {
    expect(classifyHttpError(400, JSON.stringify({ code: 'asar-read-only', error: 'inside app.asar' })).kind).toBe(
      'asar-read-only',
    )
    expect(classifyHttpError(401, 'unauthorized').kind).toBe('unauthorized')
    expect(classifyHttpError(400, JSON.stringify({ error: 'baseline hash mismatch for a' })).kind).toBe('hash-mismatch')
    expect(classifyHttpError(400, JSON.stringify({ error: 'demo: DSH version mismatch' })).kind).toBe(
      'version-mismatch',
    )
    expect(classifyHttpError(400, JSON.stringify({ error: 'a conflicts with b' })).kind).toBe('conflict')
    expect(classifyHttpError(400, JSON.stringify({ error: 'disk full' }))).toMatchObject({
      kind: 'unknown',
      detail: 'disk full',
    })
  })

  it('normalizes network failures from fetchPanelJson into unreachable errors', async () => {
    const original = globalThis.fetch
    globalThis.fetch = () => Promise.reject(new TypeError('fetch failed'))
    try {
      await expect(fetchPanelJson('/api/dsh-patch-pack/state')).rejects.toMatchObject({
        kind: 'unreachable',
        detail: 'fetch failed',
      })
    } finally {
      globalThis.fetch = original
    }
  })

  it('parses non-ok HTTP responses and valid JSON payloads through fetchPanelJson', async () => {
    const original = globalThis.fetch
    try {
      globalThis.fetch = () =>
        Promise.resolve(new Response('Method Not Allowed', { status: 405, headers: { allow: 'GET, HEAD' } }))
      await expect(fetchPanelJson('/api/dsh-patch-pack/install', { method: 'POST' })).rejects.toMatchObject({
        kind: 'stale-host',
        status: 405,
        detail: 'Method Not Allowed',
      })

      globalThis.fetch = () => Promise.resolve(new Response('[{"id":"demo"}]', { status: 200 }))
      await expect(fetchPanelJson('/api/dsh-patch-pack/state')).resolves.toEqual([{ id: 'demo' }])
    } finally {
      globalThis.fetch = original
    }
  })

  it('has a non-empty English and Chinese hint for every PanelError kind', () => {
    const hintKeys = {
      'stale-host': 'errorRestartHint',
      'asar-read-only': 'errorAsarHint',
      'hash-mismatch': 'errorHashHint',
      'version-mismatch': 'errorVersionHint',
      conflict: 'errorConflictHint',
      unauthorized: 'errorAuthHint',
      unreachable: 'errorNetworkHint',
      unknown: 'errorUnknownHint',
    } as const
    for (const key of Object.values(hintKeys)) {
      expect(dictionaries.en[key].length).toBeGreaterThan(0)
      expect(dictionaries.zh[key].length).toBeGreaterThan(0)
    }
    expect(dictionaries.zh[hintKeys['stale-host']]).toContain('重启')
    expect(asPanelError(new Error('boom'))).toEqual({ kind: 'unknown', detail: 'boom' })
  })
})
