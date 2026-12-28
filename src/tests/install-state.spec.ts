import { describe, expect, it } from 'vite-plus/test'
import type { ChangeResult, PluginInstallRequestId } from '@deepseek-ai/dsh-plugin-manager/types'
import { INITIAL_INSTALL_STATE, isInstallPending, installSpecOf, reduceInstallState } from '../client/install-state.ts'
import { installFailureText, installPhaseTitle } from '../client/install-copy.ts'
import { dictionaries } from '../client/locales.ts'

const reqA = 'req-a' as PluginInstallRequestId
const reqB = 'req-b' as PluginInstallRequestId

const t = (key: string, params?: Record<string, unknown>) => {
  const raw = (dictionaries.zh as Record<string, string>)[key] ?? key
  return raw.replace(/\{(\w+)\}/g, (_m, name: string) => {
    const value = params?.[name]
    return typeof value === 'string' || typeof value === 'number' ? String(value) : ''
  })
}

describe('install dialog state machine', () => {
  it('pins installs to the main package exact version', () => {
    expect(installSpecOf('@dsh-patch-pack/dsh-exec-host', '0.2.0-beta.1')).toBe(
      '@dsh-patch-pack/dsh-exec-host@0.2.0-beta.1',
    )
  })

  it('tracks only its own request logs and moves starting -> running -> applying -> done', () => {
    let s = reduceInstallState(INITIAL_INSTALL_STATE, { type: 'open', requestId: reqA })
    expect(s.open).toBe(true)
    expect(s.phase).toBe('starting')
    expect(isInstallPending(s.phase)).toBe(true)

    s = reduceInstallState(s, {
      type: 'log',
      chunk: { requestId: reqB, jobId: 'other', argv: ['pnpm'], cwd: '/p', stream: 'stdout', text: 'other log' },
    })
    expect(s.runs).toHaveLength(0)

    s = reduceInstallState(s, {
      type: 'log',
      chunk: {
        requestId: reqA,
        jobId: 'job-1',
        argv: ['pnpm', 'add'],
        cwd: '/profile',
        stream: 'stdout',
        text: 'line1\n',
      },
    })
    expect(s.phase).toBe('running')
    expect(s.runs[0]?.command).toBe('pnpm add')
    expect(s.runs[0]?.output).toBe('line1\n')

    s = reduceInstallState(s, {
      type: 'log',
      chunk: {
        requestId: reqA,
        jobId: 'job-1',
        argv: ['pnpm', 'add'],
        cwd: '/profile',
        stream: 'stderr',
        text: 'line2',
        exitCode: 0,
      },
    })
    expect(s.runs[0]?.output).toBe('line1\nline2')
    expect(s.runs[0]?.exitCode).toBe(0)

    s = reduceInstallState(s, { type: 'progress', progress: { requestId: reqA, phase: 'applying' } })
    expect(s.phase).toBe('applying')

    const result: ChangeResult = {
      changed: true,
      application: 'applied',
      stage: 'enable',
      target: '@dsh-patch-pack/dsh-exec-host',
      version: '0.2.0-beta.1',
    }
    s = reduceInstallState(s, { type: 'settled', result })
    expect(s.phase).toBe('done')
    expect(s.installedVersion).toBe('0.2.0-beta.1')
    expect(installPhaseTitle(s, t)).toBe(dictionaries.zh.installDoneTitle)
  })

  it('surfaces a failed install with retry and cancel flows', () => {
    let s = reduceInstallState(INITIAL_INSTALL_STATE, { type: 'open', requestId: reqA })
    s = reduceInstallState(s, {
      type: 'settled',
      result: {
        changed: false,
        application: 'failed',
        stage: 'install',
        target: '@dsh-patch-pack/dsh-exec-host',
        error: { code: 'not-bundle', diagnostic: 'not a bundle' },
      },
    })
    expect(s.phase).toBe('failed')
    expect(installFailureText(s, t)).toBe(dictionaries.zh.installFailureVersionMismatch)

    s = reduceInstallState(s, { type: 'retry', requestId: reqB })
    expect(s.phase).toBe('starting')
    expect(s.failure).toBeNull()

    s = reduceInstallState(s, { type: 'cancelling' })
    expect(s.phase).toBe('cancelling')
    s = reduceInstallState(s, { type: 'cancel-note', status: 'too-late' })
    expect(s.cancelNote).toBe('too-late')

    s = reduceInstallState(s, {
      type: 'settled',
      result: { changed: false, application: 'cancelled', stage: 'install', target: 'x' },
    })
    expect(s.phase).toBe('cancelled')
    expect(isInstallPending(s.phase)).toBe(false)
    expect(installFailureText(s, t)).toBe(dictionaries.zh.installCancelledDetail)
  })
})
