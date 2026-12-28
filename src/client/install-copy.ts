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

function plainText(value: string): string {
  return (
    value
      // eslint-disable-next-line no-control-regex -- strip OSC terminal sequences
      .replace(/\u001b\][^\u0007]*(\u0007|\u001b\\)/g, '')
      // eslint-disable-next-line no-control-regex -- strip CSI terminal sequences
      .replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '')
      .replace(/\r/g, '\n')
  )
}

/** Extract actionable error lines so the dialog states the real cause, not just a generic bucket. */
export function failureDetailLines(diagnostic: string): string[] {
  const lines = plainText(diagnostic)
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => {
      const t = line.trim()
      if (t === '') return false
      if (/^(Progress:|Packages:|\+|-|\[WARN\]|✓|√|⠋|⠙|⠹|⠸|⠼|⠴|⠦|⠧|⠇|⠏)/.test(t)) return false
      return true
    })
  const errorLines = lines.filter((line) =>
    /ERR_PNPM_|ERR!|Error:|error:|minimumReleaseAge|minimum-release-age|ETARGET|404|No matching version|not found|rejected|version/i.test(
      line,
    ),
  )
  const chosen = errorLines.length > 0 ? errorLines : lines
  return [...new Set(chosen.map((line) => line.trim()))].slice(0, 8)
}

export function installFailureText(state: InstallDialogState, t: Translate): string {
  const failure = state.failure
  if (state.phase === 'cancelled') return t('installCancelledDetail')
  if (failure === null) return t('installFailureGeneric')
  const raw = plainText(failure.diagnostic)
  if (/minimumReleaseAge|MINIMUM_RELEASE_AGE/i.test(raw)) {
    return t('installFailureCooldown')
  }
  if (failure.code === 'not-bundle' || failure.code === 'unexpected-package') {
    return t('installFailureVersionMismatch')
  }
  if (failure.code === 'incompatible-version') return t('installFailureIncompatible')
  if (failure.code === 'already-installed') {
    return t('installFailureAlreadyInstalled')
  }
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
