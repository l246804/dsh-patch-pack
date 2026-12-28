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
  | { type: 'close' }
  | { type: 'retry'; requestId: PluginInstallRequestId }
  | { type: 'progress'; progress: PluginInstallProgress }
  | { type: 'log'; chunk: PluginInstallLogChunk }
  | { type: 'toggle-details' }
  | { type: 'cancelling' }
  | { type: 'cancel-note'; status: 'too-late' | 'not-running' | 'cancelled' }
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

function settledRuns(runs: readonly InstallRun[], fallbackExit: number | null): readonly InstallRun[] {
  return runs.map((run) => (run.exitCode === undefined ? { ...run, exitCode: fallbackExit } : run))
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
                output: chunk.text,
                ...(chunk.exitCode === undefined ? {} : { exitCode: chunk.exitCode }),
              },
            ]
          : state.runs.map((run) =>
              run.jobId !== chunk.jobId
                ? run
                : {
                    ...run,
                    output: (run.output + chunk.text).slice(-64_000),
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
      if (event.status === 'cancelled') return state
      return { ...state, cancelNote: event.status }
    case 'settled': {
      const { result } = event
      const logPath = result.packageResult?.logPath ?? null
      if (result.application === 'cancelled') {
        return {
          ...state,
          phase: 'cancelled',
          runs: settledRuns(state.runs, result.packageResult?.exitCode ?? null),
          logPath,
          failure: null,
        }
      }
      if (result.application === 'failed') {
        return {
          ...state,
          phase: 'failed',
          runs: settledRuns(state.runs, result.packageResult?.exitCode ?? null),
          logPath,
          failure: {
            ...(result.packageResult?.kind === undefined ? {} : { kind: result.packageResult.kind }),
            ...(result.error?.code === undefined ? {} : { code: result.error.code }),
            diagnostic: result.error?.diagnostic ?? result.packageResult?.output ?? result.error?.code ?? '',
            stage: result.stage,
            ...(result.pendingBuilds === undefined ? {} : { pendingBuilds: result.pendingBuilds }),
          },
        }
      }
      return {
        ...state,
        phase: 'done',
        runs: settledRuns(state.runs, 0),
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
        runs: settledRuns(state.runs, null),
        failure: { diagnostic: event.message },
      }
  }
}
