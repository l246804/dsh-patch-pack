import type {
  ChangeResult,
  PluginInstallFailureKind,
  PluginInstallLogChunk,
  PluginInstallProgress,
  PluginInstallRequestId,
} from '@deepseek-ai/dsh-plugin-manager/types'

export type InstallPhase = 'starting' | 'running' | 'cancelling' | 'applying' | 'done' | 'failed' | 'cancelled'

export interface InstallRun {
  readonly jobId: string
  readonly command: string
  readonly cwd: string
  readonly output: string
  readonly exitCode?: number | null
}

export interface InstallDialogState {
  readonly open: boolean
  readonly requestId?: PluginInstallRequestId
  readonly phase: InstallPhase
  readonly runs: readonly InstallRun[]
  readonly detailsOpen: boolean
  readonly logPath: string | null
  readonly restartRequired: boolean
  readonly restartReason?: string
  readonly installedVersion: string | null
  readonly failure: {
    readonly kind?: PluginInstallFailureKind
    readonly code?: string
    readonly diagnostic: string
    readonly stage?: ChangeResult['stage']
    readonly pendingBuilds?: readonly string[]
  } | null
  readonly cancelNote?: 'too-late' | 'not-running' | 'cancelling'
}

export type InstallDialogEvent =
  | { type: 'open'; requestId: PluginInstallRequestId }
  | { type: 'open-done'; version?: string }
  | { type: 'close' }
  | { type: 'retry'; requestId: PluginInstallRequestId }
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
  logPath: null,
  restartRequired: false,
  installedVersion: null,
  failure: null,
}

export function isInstallPending(phase: InstallPhase): boolean {
  return phase === 'starting' || phase === 'running' || phase === 'cancelling' || phase === 'applying'
}

export function installSpecOf(packageName: string, version: string): string {
  return `${packageName}@${version}`
}

/**
 * Keep SGR color codes for TerminalBlock, drop cursor-motion and erase-in-line
 * sequences, and turn carriage returns into line breaks. pnpm redraws progress
 * lines with `\r` and `\x1b[2K`; TerminalBlock replays those controls against the
 * whole accumulated string, which otherwise erases error text sharing a line.
 */
export function sanitizeLogText(text: string): string {
  // eslint-disable-next-line no-control-regex -- strip terminal CSI cursor sequences
  const sgrOnly = text.replace(/\u001b\[[0-9;?]*[A-Za-su-z]/g, (seq) => (seq.endsWith('m') ? seq : ''))
  return sgrOnly.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
}

// eslint-disable-next-line no-control-regex -- strip terminal SGR color sequences
const SGR_PATTERN = /\u001b\[[0-9;]*m/g

function stripSgr(text: string): string {
  return text.replace(SGR_PATTERN, '')
}

function isProgressNoise(line: string): boolean {
  return stripSgr(line).trim().startsWith('Progress:')
}

function appendCleanLog(prev: string, incoming: string): string {
  const clean = sanitizeLogText(incoming)
  const merged = prev + clean
  const lines = merged.split('\n')
  if (lines.length > 4000) lines.splice(0, lines.length - 4000)
  const out: string[] = []
  for (const line of lines) {
    if (isProgressNoise(line)) {
      const idx = out.length - 1
      if (idx >= 0 && isProgressNoise(out[idx]!)) out[idx] = line
      else out.push(line)
      continue
    }
    out.push(line)
  }
  return out.join('\n').slice(-80_000)
}

function mergeRunsWithPackageResult(runs: readonly InstallRun[], result: ChangeResult): readonly InstallRun[] {
  const pkg = result.packageResult
  const fallbackExit = pkg?.exitCode ?? null
  if (runs.length === 0) {
    if (pkg === undefined || pkg.output.trim() === '') return []
    return [
      {
        jobId: 'settled-output',
        command: `pnpm add (${result.target})`,
        cwd: '',
        output: appendCleanLog('', pkg.output),
        exitCode: fallbackExit,
      },
    ]
  }
  return runs.map((run, index) => {
    const isLast = index === runs.length - 1
    let output = run.output
    if (isLast && pkg !== undefined && pkg.output.trim().length > 0) {
      // If the tail of packageResult did not reach our streamed log, append the missing part
      // so failure diagnostics are never lost to event ordering or chunk boundaries.
      const cleanPkg = appendCleanLog('', pkg.output)
      const probe = stripSgr(cleanPkg).trim().slice(-160)
      const plainRun = stripSgr(output)
      if (probe.length > 0 && !plainRun.includes(probe)) {
        output = appendCleanLog(output, pkg.output)
      }
    }
    return {
      ...run,
      output,
      ...(run.exitCode !== undefined ? {} : { exitCode: isLast ? fallbackExit : null }),
    }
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
        detailsOpen: state.open ? state.detailsOpen : false,
      }
    case 'open-done':
      return {
        ...INITIAL_INSTALL_STATE,
        open: true,
        phase: 'done',
        installedVersion: event.version ?? null,
      }
    case 'close':
      return { ...state, open: false }
    case 'progress': {
      if (state.phase !== 'starting' && state.phase !== 'running' && state.phase !== 'cancelling') return state
      if (state.requestId !== undefined && event.progress.requestId !== state.requestId) return state
      const nextPhase: InstallPhase =
        event.progress.phase === 'installing'
          ? 'running'
          : event.progress.phase === 'applying'
            ? 'applying'
            : 'cancelling'
      return { ...state, phase: nextPhase, ...(event.progress.phase === 'cancelling' ? { cancelNote: undefined } : {}) }
    }
    case 'log': {
      const { chunk } = event
      if (state.requestId === undefined || chunk.requestId !== state.requestId) return state
      if (chunk.text === '' && chunk.exitCode === undefined) return state
      const command = chunk.argv.join(' ')
      const existing = state.runs.find((run) => run.jobId === chunk.jobId)
      const runs: readonly InstallRun[] =
        existing === undefined
          ? [
              ...state.runs,
              {
                jobId: chunk.jobId,
                command,
                cwd: chunk.cwd,
                output: appendCleanLog('', chunk.text),
                ...(chunk.exitCode === undefined ? {} : { exitCode: chunk.exitCode }),
              },
            ]
          : state.runs.map((run) =>
              run.jobId !== chunk.jobId
                ? run
                : {
                    ...run,
                    output: appendCleanLog(run.output, chunk.text),
                    ...(chunk.exitCode === undefined ? {} : { exitCode: chunk.exitCode }),
                  },
            )
      const phase: InstallPhase = state.phase === 'starting' && chunk.exitCode === undefined ? 'running' : state.phase
      return { ...state, runs, phase }
    }
    case 'toggle-details':
      return { ...state, detailsOpen: !state.detailsOpen }
    case 'cancelling':
      if (!isInstallPending(state.phase) || state.phase === 'applying') return state
      return { ...state, phase: 'cancelling' }
    case 'cancel-note':
      return { ...state, cancelNote: event.status }
    case 'settled': {
      const { result } = event
      const logPath = result.packageResult?.logPath ?? null
      const runs = mergeRunsWithPackageResult(state.runs, result)
      if (result.application === 'cancelled') {
        return {
          ...state,
          phase: 'cancelled',
          runs,
          logPath,
          failure: null,
        }
      }
      if (result.application === 'failed') {
        const pkgDiag = result.packageResult?.output ?? ''
        const diagnostic = [result.error?.diagnostic ?? '', pkgDiag].filter((part) => part.trim().length > 0).join('\n')
        return {
          ...state,
          phase: 'failed',
          runs,
          logPath,
          failure: {
            ...(result.packageResult?.kind === undefined ? {} : { kind: result.packageResult.kind }),
            ...(result.error?.code === undefined ? {} : { code: result.error.code }),
            diagnostic: diagnostic || result.error?.code || 'operation failed',
            stage: result.stage,
            ...(result.pendingBuilds === undefined ? {} : { pendingBuilds: result.pendingBuilds }),
          },
        }
      }
      return {
        ...state,
        phase: 'done',
        runs,
        logPath,
        installedVersion: result.version ?? null,
        restartRequired: result.application === 'restart-required',
        ...(result.restartReason === undefined ? {} : { restartReason: result.restartReason }),
        failure: null,
      }
    }
    case 'transport-error':
      return {
        ...state,
        phase: 'failed',
        runs: mergeRunsWithPackageResult(state.runs, {
          changed: false,
          application: 'failed',
          stage: 'install',
          target: '',
        }),
        failure: { diagnostic: event.message },
      }
  }
}
