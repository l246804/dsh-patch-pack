import type { InstallDialogState } from './install-state.ts'

type Translate = (key: string, params?: Record<string, unknown>) => string

const FAILURE_KIND_KEYS: Record<string, string> = {
  'pnpm-missing': 'installFailurePnpmMissing',
  timeout: 'installFailureTimeout',
  'not-found': 'installFailureNotFound',
  'no-matching-version': 'installFailureNoMatchingVersion',
  network: 'installFailureNetwork',
  'disk-full': 'installFailureDiskFull',
  permission: 'installFailurePermission',
  'build-blocked': 'installFailureBuildBlocked',
  integrity: 'installFailureIntegrity',
  unknown: 'installFailureGeneric',
}

const RESTART_REASON_KEYS: Record<string, string> = {
  'no-hmr': 'restartReasonNoHmr',
  'package-moved': 'restartReasonPackageMoved',
  'host-module': 'restartReasonHostModule',
  'unmanaged-plugin': 'restartReasonUnmanagedPlugin',
  'module-comparison': 'restartReasonModuleComparison',
}

export function installPhaseTitle(state: InstallDialogState, t: Translate): string {
  if (state.phase === 'done') return t('installDoneTitle')
  if (state.phase === 'failed') return t('installFailedTitle')
  if (state.phase === 'cancelled') return t('installCancelledTitle')
  if (state.phase === 'running') return t('installingTitle')
  if (state.phase === 'cancelling') return t('installCancelling')
  if (state.phase === 'applying') return t('installApplying')
  return t('installStarting')
}

export function installFailureText(state: InstallDialogState, t: Translate): string {
  const failure = state.failure
  if (state.phase === 'cancelled') return t('installCancelledDetail')
  if (failure === null) return t('installFailureGeneric')
  if (failure.code === 'not-bundle' || failure.code === 'unexpected-package') {
    return t('installFailureVersionMismatch')
  }
  if (failure.code === 'incompatible-version') return t('installFailureIncompatible')
  if (failure.kind !== undefined) {
    const key = FAILURE_KIND_KEYS[failure.kind]
    if (key !== undefined) return t(key)
  }
  return t('installFailureGeneric')
}

export function installRestartText(state: InstallDialogState, t: Translate): string {
  const reason = state.restartReason
  const suffix =
    reason !== undefined && RESTART_REASON_KEYS[reason] !== undefined ? t(RESTART_REASON_KEYS[reason]!) : ''
  return t('installDoneRestart', { reason: suffix }).trim()
}
