import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vite-plus/test'
import { definitionHash, RpcPeer, type RpcLimits } from '../src/protocol.ts'

/** The built standalone artifact, present after `vp pack`. */
const daemon = fileURLToPath(new URL('../lib/daemon.js', import.meta.url))

describe.skipIf(!existsSync(daemon))('built daemon artifact', () => {
  it('starts with the banner metadata of this package and protocol 2', async () => {
    const source = await readFile(daemon, 'utf8')
    const line = source.slice(0, source.indexOf('\n'))
    expect(line.startsWith('// dsh-exec-host-daemon ')).toBe(true)
    const metadata = JSON.parse(line.slice('// dsh-exec-host-daemon '.length)) as {
      version: string
      protocol: { major: number; minor: number }
      capabilities: unknown
      node: string
    }
    const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')) as {
      version: string
      engines: { node: string }
    }
    expect(metadata.version).toBe(manifest.version)
    expect(metadata.protocol).toEqual({ major: 2, minor: 0 })
    expect(Array.isArray(metadata.capabilities)).toBe(true)
    expect(metadata.node).toBe(manifest.engines.node)
    expect(source).not.toMatch(/from\s+['"]node:v8['"]/)
  })

  it('serves an authenticated run with binary data over stdio', async () => {
    const child = spawn(process.execPath, [daemon, 'serve', '--stdio', '--ripgrep', process.execPath], {
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    const stderr: Buffer[] = []
    child.stderr.on('data', (chunk: Buffer) => {
      stderr.push(chunk)
    })
    const limits: RpcLimits = {
      maxFrameBytes: 65536,
      maxMessageBytes: 1024 * 1024,
      maxPending: 4,
      cancelGraceMs: 10_000,
    }
    const peer = new RpcPeer(child.stdout, child.stdin, limits)
    try {
      const reply = await peer.request('auth', {
        protocol: { major: 2, minor: 0 },
        requires: [],
        host: { version: '0.1.0' },
        mechanisms: ['transport'],
        limits: { ...limits, killGraceMs: 2000 },
      })
      expect(reply).toMatchObject({ protocol: { major: 2, minor: 0 }, platform: process.platform })

      const definition = { source: '(bytes) => bytes.slice().reverse()', methods: [] }
      const bytes = new Uint8Array(200_000).map((_, index) => index % 251)
      const value = await peer.request('run', {
        run: 1,
        hash: definitionHash(definition),
        definition,
        args: bytes,
      })
      expect(value).toEqual(bytes.slice().reverse())

      // The daemon keeps the definition by hash after the first run that carried it.
      const again = await peer.request('run', {
        run: 2,
        hash: definitionHash(definition),
        args: new Uint8Array([1, 2, 3]),
      })
      expect(again).toEqual(new Uint8Array([3, 2, 1]))
    } catch (error) {
      throw new Error(`${(error as Error).message}\n${Buffer.concat(stderr).toString('utf8')}`, { cause: error })
    } finally {
      peer.close(new Error('test finished'))
      if (child.exitCode === null) child.kill()
    }
  })
})
