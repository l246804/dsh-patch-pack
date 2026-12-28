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
import type { LocalizedText } from '../catalog.ts'
import css from './install-modal.module.css'
import { failureDetailLines, installFailureText, installPhaseTitle, installRestartText } from './install-copy.ts'
import { isInstallPending, type InstallDialogState } from './install-state.ts'

type Translate = (key: string, params?: Record<string, unknown>) => string

function localizeText(localeId: string, text: LocalizedText): string {
  const short = localeId.toLowerCase().split('-')[0]
  return short === 'zh' ? text.zh : text.en
}

function terminalLabels(t: Translate): TerminalBlockLabels {
  return {
    commandLine: (line) => t('terminalCommandLine', { n: String(line) }),
    signal: (signal) => t('terminalSignal', { signal }),
    exitCode: (code) => t('terminalExitCode', { code: String(code) }),
    noExitCode: t('terminalNoExitCode'),
    running: t('terminalRunning'),
    failed: t('terminalFailed'),
    done: t('terminalDone'),
    copy: t('terminalCopy'),
    copied: t('terminalCopied'),
    noOutput: t('terminalNoOutput'),
    collapseAria: t('terminalCollapseAria'),
    collapse: t('terminalCollapse'),
    expandAria: (hidden) => t('terminalExpandAria', { n: String(hidden) }),
    expand: (hidden) => t('terminalExpand', { n: String(hidden) }),
  }
}

export function InstallPluginModal({
  state,
  title,
  description,
  spec,
  version,
  localeId,
  t,
  onClose,
  onCancel,
  onRetry,
  onToggleDetails,
}: {
  readonly state: InstallDialogState
  readonly title: LocalizedText
  readonly description: LocalizedText
  readonly spec: string
  readonly version: string
  readonly localeId: string
  readonly t: Translate
  readonly onClose: () => void
  readonly onCancel: () => void
  readonly onRetry: () => void
  readonly onToggleDetails: () => void
}) {
  const { phase } = state
  const pending = isInstallPending(phase)
  const cancellable = phase === 'starting' || phase === 'running' || phase === 'cancelling'
  const stoppable = cancellable || phase === 'failed'
  const settledDetails = phase === 'failed' || phase === 'done' || phase === 'cancelled'
  const heading = installPhaseTitle(state, t)
  const labels = {
    ...terminalLabels(t),
    ...(phase === 'cancelling' ? { failed: t('installCancelling') } : {}),
  }
  const iconState = pending ? 'ongoing' : phase === 'done' ? 'done' : 'error'

  return (
    <Modal open={state.open} onClose={onClose} title={heading} headless className={css.installDialog as string}>
      <div className={css.wizard} data-install-phase={phase}>
        <div className={css.wizardHead}>
          {phase === 'done' ? (
            <span className={css.wizardHeadSpacer} />
          ) : (
            <button type="button" className={css.wizardBack} disabled={!stoppable} onClick={onCancel}>
              <IconChevronLeftOutlineMedium aria-hidden="true" />
              <span>{t(cancellable ? 'installCancel' : 'close')}</span>
            </button>
          )}
          <button
            type="button"
            className={css.wizardClose}
            aria-label={t(cancellable ? 'installCloseCancels' : 'close')}
            onClick={onClose}
          >
            <IconCloseOutlineMedium size={14} />
          </button>
        </div>
        <div className={css.wizardScroll}>
          <div className={css.wizardHero}>
            <span className={css.wizardIcon} data-state={iconState} aria-hidden="true">
              {pending ? (
                <StateDot state="ongoing" size={28} />
              ) : phase === 'done' ? (
                <IconCheckCircleFillRegular size={28} />
              ) : (
                <IconWarningOutlineRegular size={28} />
              )}
            </span>
            <h2 className={css.wizardTitle} role={phase === 'failed' ? 'alert' : 'status'}>
              {heading}
            </h2>
            {phase === 'failed' || phase === 'cancelled' ? (
              <>
                <p className={css.wizardSub}>{installFailureText(state, t)}</p>
                {phase === 'failed' && state.failure !== null ? (
                  <ul className={css.errorLines}>
                    {failureDetailLines(state.failure.diagnostic).map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                ) : null}
              </>
            ) : null}
            {state.cancelNote === 'too-late' ? <p className={css.wizardSub}>{t('installCancelTooLate')}</p> : null}
            {state.cancelNote === 'not-running' ? (
              <p className={css.wizardSub}>{t('installCancelNotRunning')}</p>
            ) : null}
          </div>

          <div className={css.subject} data-install-subject={spec}>
            <p className={css.subjectName}>{localizeText(localeId, title)}</p>
            <p className={css.subjectDesc}>{localizeText(localeId, description)}</p>
            <p className={css.subjectMeta}>
              {t('installVersion', {
                version: phase === 'done' && state.installedVersion !== null ? state.installedVersion : version,
              })}
            </p>
            <p className={css.subjectSpec}>{spec}</p>
          </div>

          {phase === 'done' && state.restartRequired ? (
            <p className={css.wizardSub} role="status">
              {installRestartText(state, t)}
            </p>
          ) : null}

          <div className={css.wizardFoot}>
            <button
              type="button"
              className={css.detailsToggle}
              aria-expanded={state.detailsOpen}
              onClick={onToggleDetails}
            >
              <span>{t(state.detailsOpen ? 'installDetailsHide' : 'installDetailsShow')}</span>
              <IconChevronDownOutlineRegular className={css.detailsChevron} size={14} aria-hidden="true" />
            </button>
            {pending ? (
              <Button variant="outline" size="sm" className={css.footAction} disabled={!cancellable} onClick={onCancel}>
                {t('installCancel')}
              </Button>
            ) : null}
            {phase === 'failed' ? (
              <Button variant="primary" size="sm" className={css.footAction} onClick={onRetry}>
                {t('installRetry')}
              </Button>
            ) : null}
          </div>

          {state.detailsOpen ? (
            <div className={css.detailsBody}>
              {state.runs[0] !== undefined ? (
                <p className={css.installLocation}>{t('installLocation', { dir: state.runs[0].cwd })}</p>
              ) : settledDetails ? (
                <p className={css.installLocation}>{t('installDetailsNoOutput')}</p>
              ) : null}
              {state.runs.map((run) => (
                <div className={css.terminalWrap} key={run.jobId}>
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
          ) : null}
        </div>
        {phase === 'done' ? (
          <Button variant="primary" className={css.wide} onClick={onClose}>
            {t('installClose')}
          </Button>
        ) : null}
      </div>
    </Modal>
  )
}
