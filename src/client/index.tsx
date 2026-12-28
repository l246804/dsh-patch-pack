import {
  Button,
  IconPackageAddOutlineRegular,
  IconPluginPinwheelOutlineRegular,
  IconRefreshOutlineRegular,
  IconUnarchiveOutlineRegular,
  StateDot,
  Tag,
  TextShimmer,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { LocalizedText } from '../patch-types.ts'
import css from './patch-panel.module.css'
import { dictionaries } from './locales.ts'
import { asPanelError, fetchPanelJson, type PanelError, type PanelErrorKind, type PatchStatus } from './panel-error.ts'

const NS = 'dsh-patch-pack'

interface SlotsService {
  inject(name: string, callback: () => void): void
  register(
    options: { name: string; key: string; locale?: string },
    component: (props: { view?: string; t: Translate; locale?: LocaleFace }) => unknown,
  ): void
}

interface LocaleFace {
  getSnapshot(): { active: string; revision: number }
  subscribe(listener: () => void): () => void
}

interface LocaleService extends LocaleFace {
  register(
    namespace: string,
    localeOrDicts: string | Record<string, Record<string, string>>,
    dict?: Record<string, string>,
  ): () => void
  resolveText(text: LocalizedText): string
}

interface ClientContext {
  slots: SlotsService
  locale: LocaleService
  effect(callback: () => (() => void) | void, label?: string): void
}

type Translate = (key: string, params?: Record<string, unknown>) => string

const HINT_KEYS: Record<PanelErrorKind, string> = {
  'stale-host': 'errorRestartHint',
  'asar-read-only': 'errorAsarHint',
  'hash-mismatch': 'errorHashHint',
  'version-mismatch': 'errorVersionHint',
  conflict: 'errorConflictHint',
  unauthorized: 'errorAuthHint',
  unreachable: 'errorNetworkHint',
  unknown: 'errorUnknownHint',
}

function useLocaleSnapshot(locale: LocaleFace): { active: string } {
  const [snapshot, setSnapshot] = useState(() => ({ active: locale.getSnapshot().active }))
  useEffect(() => {
    const update = (): void => setSnapshot({ active: locale.getSnapshot().active })
    update()
    return locale.subscribe(update)
  }, [locale])
  return snapshot
}

function localizeFor(localeId: string, text: LocalizedText): string {
  if (typeof text === 'string') return text
  const short = localeId.toLowerCase().split('-')[0] ?? 'en'
  return text[localeId] ?? text[short] ?? text.en
}

export function PatchListPanel({ view, t, locale }: { view?: string; t: Translate; locale: LocaleFace }) {
  const { active: localeId } = useLocaleSnapshot(locale)
  const [patches, setPatches] = useState<PatchStatus[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<PanelError | null>(null)
  const [failedAction, setFailedAction] = useState<{ id: string } | null>(null)
  const [status, setStatus] = useState<{ text: string; needsRestart: boolean } | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const loadList = useCallback(async ({ clearError }: { clearError: boolean }): Promise<void> => {
    setLoading(true)
    try {
      const list = await fetchPanelJson<PatchStatus[]>('/api/dsh-patch-pack/state')
      if (!mounted.current) return
      setPatches(list)
      if (clearError) {
        setError(null)
        setFailedAction(null)
      }
    } catch (cause) {
      if (!mounted.current) return
      setError(asPanelError(cause))
    } finally {
      if (mounted.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (view === 'page') void loadList({ clearError: true })
  }, [view, loadList])

  const refresh = useCallback((): Promise<void> => loadList({ clearError: true }), [loadList])

  async function act(patch: PatchStatus): Promise<void> {
    const action = patch.installed ? 'restore' : 'install'
    const title = localizeFor(localeId, patch.title)
    setBusyId(patch.id)
    setStatus(null)
    setError(null)
    setFailedAction(null)
    try {
      const next = await fetchPanelJson<PatchStatus[]>(
        `/api/dsh-patch-pack/${action}?id=${encodeURIComponent(patch.id)}`,
        { method: 'POST' },
      )
      if (!mounted.current) return
      setPatches(next)
      setStatus({
        text: t(action === 'install' ? 'installedStatus' : 'restoredStatus', { title }),
        needsRestart: true,
      })
    } catch (cause) {
      if (!mounted.current) return
      setError(asPanelError(cause))
      setFailedAction({ id: patch.id })
      void loadList({ clearError: false })
    } finally {
      if (mounted.current) setBusyId(null)
    }
  }

  if (view !== 'page') return null

  const installedCount = patches?.filter((patch) => patch.installed).length ?? 0
  const totalCount = patches?.length ?? 0
  const errorHint = error === null ? '' : t(HINT_KEYS[error.kind])

  return (
    <section className={css.root} aria-label={t('title')} data-patch-panel="dsh-patch-pack">
      {error !== null ? (
        <div className={css.failureCard} role="alert" data-error-kind={error.kind}>
          <div className={css.failureMain}>
            <div className={css.failureHeadline}>
              <span className={css.failureTitle}>
                {failedAction === null
                  ? t('loadFailed')
                  : `${t('actionFailed')}${(() => {
                      const target = patches?.find((item) => item.id === failedAction.id)
                      return target === undefined ? '' : ` · ${localizeFor(localeId, target.title)}`
                    })()}`}
              </span>
              {error.status === undefined ? null : <Tag tone="danger">{`HTTP ${error.status}`}</Tag>}
            </div>
            <p className={css.errorHint}>{errorHint}</p>
          </div>
          <div className={css.failureActions}>
            {error.detail ? (
              <details className={css.details}>
                <summary className={css.detailsSummary}>{t('details')}</summary>
                <pre className={css.errorDetail}>{error.detail}</pre>
              </details>
            ) : null}
            {error.kind === 'stale-host' || error.kind === 'asar-read-only' ? null : (
              <Button
                variant="outline"
                size="sm"
                icon={<IconRefreshOutlineRegular size={14} />}
                disabled={loading || busyId !== null}
                onClick={() => {
                  if (failedAction !== null && patches !== null) {
                    const target = patches.find((item) => item.id === failedAction.id)
                    if (target !== undefined) {
                      void act(target)
                      return
                    }
                  }
                  void refresh()
                }}
              >
                {t('retry')}
              </Button>
            )}
          </div>
        </div>
      ) : null}

      {patches !== null && patches.length > 0 && patches.every((patch) => patch.readOnlyReason === 'asar') ? (
        <div className={css.statusBanner} data-pending="true" role="status">
          <span className={css.statusIcon} aria-hidden="true">
            <StateDot state="warning" size={12} />
          </span>
          <div className={css.statusContent}>
            <p className={css.statusBody}>{t('readOnlyAsarHint')}</p>
          </div>
        </div>
      ) : null}

      {status !== null ? (
        <div className={css.statusBanner} data-pending={status.needsRestart} role="status">
          <span className={css.statusIcon} aria-hidden="true">
            <StateDot state={status.needsRestart ? 'warning' : 'done'} size={12} />
          </span>
          <div className={css.statusContent}>
            <span className={css.statusTitle}>{status.text}</span>
            {status.needsRestart ? <p className={css.statusBody}>{t('restartBannerBody')}</p> : null}
          </div>
          <div className={css.bannerActions}>
            <Button variant="ghost" size="sm" onClick={() => setStatus(null)}>
              {t('dismissedRestart')}
            </Button>
          </div>
        </div>
      ) : null}

      <div className={css.sectionHead}>
        <div className={css.sectionHeadLeft}>
          <h4 className={css.sectionTitle}>{t('title')}</h4>
          {patches === null || patches.length === 0 ? null : (
            <span className={css.sectionCount}>{t('summary', { installed: installedCount, total: totalCount })}</span>
          )}
        </div>
        {patches === null && loading ? null : (
          <Button
            className={css.refreshButton}
            variant="ghost"
            size="sm"
            icon={<IconRefreshOutlineRegular size={14} />}
            disabled={loading || busyId !== null}
            onClick={() => void refresh()}
          >
            {t('refresh')}
          </Button>
        )}
      </div>

      {patches === null ? (
        loading ? (
          <div className={css.card}>
            <div className={css.loadingCard} role="status">
              <StateDot state="ongoing" size={14} />
              <TextShimmer active>{t('loading')}</TextShimmer>
            </div>
          </div>
        ) : null
      ) : patches.length === 0 ? (
        <div className={css.card}>
          <div className={css.emptyState}>{t('empty')}</div>
        </div>
      ) : (
        <div className={css.card}>
          <ul className={css.list}>
            {patches.map((patch) => {
              const title = localizeFor(localeId, patch.title)
              const description = localizeFor(localeId, patch.description)
              const readOnly = patch.readOnlyReason === 'asar'
              const isBusy = busyId === patch.id
              return (
                <li
                  className={css.item}
                  key={patch.id}
                  data-patch-id={patch.id}
                  data-installed={patch.installed}
                  data-busy={isBusy}
                >
                  <div className={css.rowLine}>
                    <span className={css.glyph} aria-hidden="true">
                      <IconPluginPinwheelOutlineRegular size={18} />
                    </span>
                    <div className={css.body}>
                      <div className={css.titleRow}>
                        <span className={css.name}>{title}</span>
                        {readOnly ? (
                          <span className={css.tags}>
                            <Tag tone="warning">{t('readOnlyAsarTag')}</Tag>
                          </span>
                        ) : null}
                      </div>
                      <p className={css.description}>{description}</p>
                      {patch.targets.length === 0 ? null : (
                        <div className={css.metaRow}>
                          <span className={css.metaLabel}>{t('appliesTo')}</span>
                          <span className={css.targets}>
                            {patch.targets.map((target) => (
                              <code className={css.target} key={target}>
                                {target}
                              </code>
                            ))}
                          </span>
                        </div>
                      )}
                    </div>
                    <div className={css.actionArea}>
                      <span className={css.stateText}>
                        <StateDot state={readOnly ? 'warning' : patch.installed ? 'done' : 'idle'} />
                        {readOnly ? t('readOnlyAsarTag') : patch.installed ? t('installed') : t('notInstalled')}
                      </span>
                      <Button
                        className={css.actionControl}
                        variant={patch.installed ? 'outline' : 'primary'}
                        size="sm"
                        icon={
                          patch.installed ? (
                            <IconUnarchiveOutlineRegular size={14} />
                          ) : (
                            <IconPackageAddOutlineRegular size={14} />
                          )
                        }
                        disabled={busyId !== null || readOnly}
                        aria-label={`${patch.installed ? t('restore') : t('install')}: ${title}`}
                        onClick={() => void act(patch)}
                      >
                        {patch.installed ? t('restore') : t('install')}
                      </Button>
                      {isBusy ? (
                        <span className={css.busyNote} role="status">
                          <StateDot state="ongoing" size={12} />
                          <TextShimmer active>{patch.installed ? t('restore') : t('install')}</TextShimmer>
                        </span>
                      ) : null}
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </section>
  )
}

export const name = 'dsh-patch-pack-client'
export const inject = ['slots', 'locale']

export function apply(ctx: unknown): void {
  const client = ctx as ClientContext
  client.effect(() => client.locale.register(NS, dictionaries), 'dsh-patch-pack: labels')
  client.slots.inject('plugins.bundle.config', () =>
    client.slots.register({ name: 'plugins.bundle.config', key: NS, locale: NS }, (props) => (
      <PatchListPanel view={props.view} t={props.t} locale={client.locale} />
    )),
  )
}
