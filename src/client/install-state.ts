import type { ChangeResult, PluginInstallLogChunk, PluginInstallProgress, PluginInstallRequestId } from '@deepseek-ai/dsh-plugin-manager/types'

export type InstallPhase = 'starting' | 'running' | 'cancelling' | 'applying' | 'done' | 'failed' | 'cancelled'
export interface InstallRun {
  jobId: string
  command: string
  cwd: string
  output: string
  exitCode?: number | null
}
export interface InstallDialogState {
  open: boolean
  requestId?: PluginInstallRequestId
  phase: InstallPhase
  runs: InstallRun[]
  detailsOpen: boolean
  result: ChangeResult | null
  transportError?: string
  cancelNote?: 'too-late' | 'not-running'
}
export type InstallDialogEvent =
  | { type: 'open' | 'retry'; requestId: PluginInstallRequestId }
  | { type: 'open-done'; version?: string }
  | { type: 'close' }
  | { type: 'progress'; progress: PluginInstallProgress }
  | { type: 'log'; chunk: PluginInstallLogChunk }
  | { type: 'toggle-details' }
  | { type: 'cancelling' }
  | { type: 'cancel-note'; status: 'too-late' | 'not-running' }
  | { type: 'settled'; result: ChangeResult }
  | { type: 'transport-error'; message: string }

export const INITIAL_INSTALL_STATE: InstallDialogState = {
  open: false,
  phase: 'starting',
  runs: [],
  detailsOpen: false,
  result: null,
}

export function isInstallPending(phase: InstallPhase): boolean {
  return phase === 'starting' || phase === 'running' || phase === 'cancelling' || phase === 'applying'
}

export const installSpecOf = (packageName: string, version: string) => `${packageName}@${version}`

// eslint-disable-next-line no-control-regex -- strip terminal SGR colors
const SGR_RE = /\u001b\[[0-9;]*m/g

export function sanitizeLogText(text: string): string {
  // eslint-disable-next-line no-control-regex -- strip non-SGR CSI sequences
  return text.replace(/\u001b\[[0-9;?]*[A-Za-z]/g, (s) => (s.endsWith('m') ? s : '')).replace(/\r\n?/g, '\n')
}

function appendCleanLog(prev: string, incoming: string): string {
  const lines = (prev + sanitizeLogText(incoming)).split('\n')
  if (lines.length > 4000) lines.splice(0, lines.length - 4000)
  const isProg = (l: string) => l.replace(SGR_RE, '').trim().startsWith('Progress:')
  const out: string[] = []
  for (const line of lines) {
    if (isProg(line) && out.length && isProg(out[out.length - 1]!)) out[out.length - 1] = line
    else out.push(line)
  }
  return out.join('\n').slice(-80_000)
}

function mergeRuns(runs: InstallRun[], result: ChangeResult): InstallRun[] {
  const pkg = result.packageResult
  const fallbackExit = pkg?.exitCode ?? null
  if (runs.length === 0) {
    return pkg?.output.trim()
      ? [
          {
            jobId: 'settled',
            command: `pnpm add (${result.target})`,
            cwd: '',
            output: appendCleanLog('', pkg.output),
            exitCode: fallbackExit,
          },
        ]
      : []
  }
  return runs.map((run, i) => {
    const last = i === runs.length - 1
    let output = run.output
    if (last && pkg?.output.trim()) {
      const probe = appendCleanLog('', pkg.output).replace(SGR_RE, '').trim().slice(-160)
      if (probe && !output.replace(SGR_RE, '').includes(probe)) output = appendCleanLog(output, pkg.output)
    }
    return { ...run, output, exitCode: run.exitCode !== undefined ? run.exitCode : last ? fallbackExit : null }
  })
}

export function reduceInstallState(state: InstallDialogState, event: InstallDialogEvent): InstallDialogState {
  switch (event.type) {
    case 'open':
    case 'retry':
      return {
        ...INITIAL_INSTALL_STATE,
        open: true,
        requestId: event.requestId,
        detailsOpen: state.open && state.detailsOpen,
      }
    case 'open-done':
      return {
        ...INITIAL_INSTALL_STATE,
        open: true,
        phase: 'done',
        result: { changed: true, application: 'applied', stage: 'install', target: '', version: event.version },
      }
    case 'close':
      return { ...state, open: false }
    case 'progress': {
      if (!isInstallPending(state.phase)) return state
      if (state.requestId !== undefined && event.progress.requestId !== state.requestId) return state
      const p = event.progress.phase
      const phase: InstallPhase = p === 'installing' ? 'running' : p === 'applying' ? 'applying' : 'cancelling'
      return { ...state, phase, cancelNote: undefined }
    }
    case 'log': {
      const { chunk } = event
      if (state.requestId === undefined || chunk.requestId !== state.requestId || (!chunk.text && chunk.exitCode === undefined)) return state
      const item: InstallRun = {
        jobId: chunk.jobId,
        command: chunk.argv.join(' '),
        cwd: chunk.cwd,
        output: appendCleanLog('', chunk.text),
        ...(chunk.exitCode !== undefined ? { exitCode: chunk.exitCode } : {}),
      }
      const runs = state.runs.some((r) => r.jobId === chunk.jobId)
        ? state.runs.map((r) =>
            r.jobId !== chunk.jobId
              ? r
              : {
                  ...r,
                  output: appendCleanLog(r.output, chunk.text),
                  ...(chunk.exitCode !== undefined ? { exitCode: chunk.exitCode } : {}),
                },
          )
        : [...state.runs, item]
      return {
        ...state,
        runs,
        phase: state.phase === 'starting' && chunk.exitCode === undefined ? 'running' : state.phase,
      }
    }
    case 'toggle-details':
      return { ...state, detailsOpen: !state.detailsOpen }
    case 'cancelling':
      return !isInstallPending(state.phase) || state.phase === 'applying' ? state : { ...state, phase: 'cancelling' }
    case 'cancel-note':
      return { ...state, cancelNote: event.status }
    case 'settled': {
      const { result } = event
      const phase: InstallPhase = result.application === 'cancelled' ? 'cancelled' : result.application === 'failed' ? 'failed' : 'done'
      return { ...state, phase, runs: mergeRuns(state.runs, result), result }
    }
    case 'transport-error':
      return { ...state, phase: 'failed', transportError: event.message }
  }
}

type Translate = (key: string, params?: Record<string, unknown>) => string
const PHASE_TITLE_KEYS: Record<InstallPhase, string> = {
  done: 'installDoneTitle',
  failed: 'installFailedTitle',
  cancelled: 'installCancelledTitle',
  running: 'installingTitle',
  cancelling: 'installCancelling',
  applying: 'installApplying',
  starting: 'installStarting',
}
export const installPhaseTitle = (s: InstallDialogState, t: Translate) => t(PHASE_TITLE_KEYS[s.phase])

export function failureDetailLines(diagnostic: string): string[] {
  // eslint-disable-next-line no-control-regex -- strip OSC terminal sequences
  const lines = sanitizeLogText(diagnostic.replace(/\u001b\][^\u0007]*(\u0007|\u001b\\)/g, ''))
    .split('\n')
    .map((l) => l.replace(SGR_RE, '').trim())
    .filter((l) => l && !/^(Progress:|Packages:|\+|-|\[WARN\]|✓|√)/.test(l))
  const errs = lines.filter((l) => /ERR_PNPM_|ERR!|Error:|error:|minimumReleaseAge|ETARGET|404|No matching version|rejected/i.test(l))
  return [...new Set(errs.length ? errs : lines)].slice(0, 8)
}

const FAILURE_KIND_COPY: Record<string, string> = {
  'pnpm-missing': 'installFailurePnpmMissing',
  timeout: 'installFailureTimeout',
  'not-found': 'installFailureNotFound',
  'no-matching-version': 'installFailureNoMatchingVersion',
  network: 'installFailureNetwork',
  'disk-full': 'installFailureDiskFull',
  permission: 'installFailurePermission',
  'build-blocked': 'installFailureBuildBlocked',
  integrity: 'installFailureIntegrity',
}
export function installFailureText(s: InstallDialogState, t: Translate): string {
  if (s.phase === 'cancelled') return t('installCancelledDetail')
  const f = s.result
  const diag = `${f?.error?.diagnostic ?? ''}\n${f?.packageResult?.output ?? ''}\n${s.transportError ?? ''}`
  const code = f?.error?.code
  if (/minimumReleaseAge|MINIMUM_RELEASE_AGE/i.test(diag)) return t('installFailureCooldown')
  if (code === 'not-bundle' || code === 'unexpected-package') return t('installFailureVersionMismatch')
  if (code === 'incompatible-version') return t('installFailureIncompatible')
  const kind = f?.packageResult?.kind
  return t((kind && FAILURE_KIND_COPY[kind]) || 'installFailureGeneric')
}

const RESTART_REASON_COPY: Record<string, string> = {
  'no-hmr': 'restartReasonNoHmr',
  'package-moved': 'restartReasonPackageMoved',
  'host-module': 'restartReasonHostModule',
  'unmanaged-plugin': 'restartReasonUnmanagedPlugin',
  'module-comparison': 'restartReasonModuleComparison',
}
export function installRestartText(s: InstallDialogState, t: Translate): string {
  const reason = s.result?.restartReason
  const key = reason ? RESTART_REASON_COPY[reason] : undefined
  return t('installDoneRestart', { reason: key ? t(key) : '' }).trim()
}
