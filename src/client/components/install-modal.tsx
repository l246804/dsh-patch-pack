import {
  Button,
  IconCheckCircleFillRegular,
  IconChevronDownOutlineRegular,
  IconChevronLeftOutlineMedium,
  IconCloseOutlineMedium,
  IconWarningOutlineRegular,
  Modal,
  StateDot,
  TerminalBlock,
  type TerminalBlockLabels,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { LocalizedText } from '../../catalog.ts'
import { failureDetailLines, installFailureText, installPhaseTitle, installRestartText, isInstallPending, type InstallDialogState } from '../install-state.ts'
import { localize } from '../plugin-client.ts'
import type { Translate } from '../types.ts'

export function InstallPluginModal({
  state,
  title,
  featureTitles,
  spec,
  version,
  localeId,
  t,
  onClose,
  onCancel,
  onRetry,
  onToggleDetails,
}: {
  state: InstallDialogState
  title: LocalizedText
  featureTitles: LocalizedText[]
  spec: string
  version: string
  localeId: string
  t: Translate
  onClose: () => void
  onCancel: () => void
  onRetry: () => void
  onToggleDetails: () => void
}) {
  const { phase } = state
  const pending = isInstallPending(phase)
  const cancellable = phase === 'starting' || phase === 'running' || phase === 'cancelling'
  const heading = installPhaseTitle(state, t)
  const shownVersion = phase === 'done' && state.result?.version ? state.result.version : version
  const icon = pending ? (
    <StateDot state="ongoing" size={28} />
  ) : phase === 'done' ? (
    <IconCheckCircleFillRegular size={28} />
  ) : (
    <IconWarningOutlineRegular size={28} />
  )
  const labels = buildLabels(t, phase === 'cancelling')
  const diagnostic = state.result?.error?.diagnostic || state.result?.packageResult?.output || state.transportError || ''
  return (
    <Modal open={state.open} onClose={onClose} title={heading} headless className="dpp-install-dialog">
      <div className="dpp-wizard" data-install-phase={phase}>
        <div className="dpp-wizard-head">
          {phase === 'done' ? (
            <span />
          ) : (
            <button type="button" className="dpp-wizard-back" disabled={!(cancellable || phase === 'failed' || phase === 'cancelled')} onClick={onCancel}>
              <IconChevronLeftOutlineMedium aria-hidden="true" />
              <span>{t(cancellable ? 'installCancel' : 'close')}</span>
            </button>
          )}
          <button type="button" className="dpp-wizard-close" aria-label={t(cancellable ? 'installCloseCancels' : 'close')} onClick={onClose}>
            <IconCloseOutlineMedium size={14} />
          </button>
        </div>
        <div className="dpp-wizard-scroll">
          <div className="dpp-hero">
            <span className="dpp-hero-icon" data-state={pending ? 'ongoing' : phase === 'done' ? 'done' : 'error'} aria-hidden="true">
              {icon}
            </span>
            <h2 className="dpp-hero-title" role={phase === 'failed' ? 'alert' : 'status'}>
              {heading}
            </h2>
            {(phase === 'failed' || phase === 'cancelled') && <p className="dpp-hero-sub">{installFailureText(state, t)}</p>}
            {state.cancelNote && <p className="dpp-hero-sub">{t(state.cancelNote === 'too-late' ? 'installCancelTooLate' : 'installCancelNotRunning')}</p>}
            {phase === 'failed' && diagnostic && (
              <ul className="dpp-err-lines">
                {failureDetailLines(diagnostic).map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            )}
          </div>
          <div className="dpp-subject" data-install-subject={spec}>
            <p className="dpp-subject-name">{localize(localeId, title)}</p>
            <ul className="dpp-subject-features" aria-label={t('featureListLabel')}>
              {featureTitles.map((ft) => (
                <li key={ft.en}>{localize(localeId, ft)}</li>
              ))}
            </ul>
            <p className="dpp-subject-meta">{t('installVersion', { version: shownVersion })}</p>
            <p className="dpp-subject-spec">{spec}</p>
          </div>
          {phase === 'done' && state.result?.application === 'restart-required' && (
            <p className="dpp-hero-sub" role="status">
              {installRestartText(state, t)}
            </p>
          )}
          <div className="dpp-wizard-foot">
            <button type="button" className="dpp-details-toggle" aria-expanded={state.detailsOpen} onClick={onToggleDetails}>
              <span>{t(state.detailsOpen ? 'installDetailsHide' : 'installDetailsShow')}</span>
              <IconChevronDownOutlineRegular size={14} aria-hidden="true" />
            </button>
            {pending && (
              <Button variant="outline" size="sm" disabled={!cancellable} onClick={onCancel}>
                {t('installCancel')}
              </Button>
            )}
            {phase === 'failed' && (
              <Button variant="primary" size="sm" onClick={onRetry}>
                {t('retry')}
              </Button>
            )}
          </div>
          {state.detailsOpen && (
            <div className="dpp-details-body">
              {state.runs[0]?.cwd && <p className="dpp-install-loc">{t('installLocation', { dir: state.runs[0].cwd })}</p>}
              {state.runs.length === 0 && !pending && <p className="dpp-install-loc">{t('installDetailsNoOutput')}</p>}
              {state.runs.map((run) => (
                <div className="dpp-terminal" key={run.jobId}>
                  <TerminalBlock
                    command={run.command}
                    cwd={run.cwd || undefined}
                    output={run.output}
                    running={run.exitCode === undefined}
                    exitCode={run.exitCode}
                    maxLines={20}
                    labels={labels}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
        {phase === 'done' && (
          <Button variant="primary" className="dpp-wide" onClick={onClose}>
            {t('installClose')}
          </Button>
        )}
      </div>
    </Modal>
  )
}

function buildLabels(t: Translate, cancelling: boolean): TerminalBlockLabels {
  return {
    noExitCode: t('terminalNoExitCode'),
    running: t('terminalRunning'),
    done: t('terminalDone'),
    copy: t('terminalCopy'),
    copied: t('terminalCopied'),
    noOutput: t('terminalNoOutput'),
    collapseAria: t('terminalCollapseAria'),
    collapse: t('terminalCollapse'),
    failed: t(cancelling ? 'installCancelling' : 'terminalFailed'),
    commandLine: (n) => t('terminalCommandLine', { n: String(n) }),
    signal: (s) => t('terminalSignal', { signal: s }),
    exitCode: (c) => t('terminalExitCode', { code: String(c) }),
    expandAria: (n) => t('terminalExpandAria', { n: String(n) }),
    expand: (n) => t('terminalExpand', { n: String(n) }),
  }
}
