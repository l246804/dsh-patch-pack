import {
  Button,
  FailureNotice,
  IconCheckCircleFillRegular,
  IconChevronDownOutlineRegular,
  IconChevronLeftOutlineMedium,
  IconCloseOutlineMedium,
  IconPackageAddOutlineRegular,
  IconPluginPinwheelOutlineRegular,
  IconRefreshOutlineRegular,
  IconSearchOutlineRegular,
  IconTrashOutlineRegular,
  IconWarningOutlineRegular,
  Input,
  Modal,
  StateDot,
  Switch,
  Tag,
  TerminalBlock,
  Toast,
  type TerminalBlockLabels,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react'
import type { ChangeResult, PluginInstallLogChunk, PluginInstallProgress, PluginInstallRequestId } from '@deepseek-ai/dsh-plugin-manager/types'
import { BUNDLE_VERSION, CATALOG, type LocalizedText } from '../catalog.ts'
import {
  failureDetailLines,
  INITIAL_INSTALL_STATE,
  installFailureText,
  installPhaseTitle,
  installRestartText,
  installSpecOf,
  isInstallPending,
  reduceInstallState,
  type InstallDialogState,
} from './install-state.ts'
import { dictionaries } from './locales.ts'
import {
  changeErrorMessage,
  failureMessage,
  isFailedChange,
  matchCatalog,
  newerTargetFrom,
  newRequestId,
  type PluginManagerRemote,
  type VersionInfo,
} from './plugin-client.ts'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import { stylesheets } from './styles.ts'

const NS = 'dsh-patch-pack'
export { stylesheets }

type Translate = (key: string, params?: Record<string, unknown>) => string
type RowItem = ReturnType<typeof matchCatalog>

interface ClientContext {
  slots: {
    inject(name: string, cb: () => void): void
    register(options: Record<string, unknown>, component: unknown): unknown
  }
  locale: {
    register(ns: string, dicts: Record<string, Record<string, string>>): () => void
    getSnapshot(): { active: string }
    subscribe(listener: () => void): () => void
  }
  remote: {
    pluginManager?: PluginManagerRemote
    $on(event: string, listener: (...args: unknown[]) => void): () => void
  }
  effect(callback: () => unknown, label?: string): void
}

const localize = (localeId: string, text: LocalizedText) => (localeId.toLowerCase().startsWith('zh') ? text.zh : text.en)

function Btn({
  v = 'primary',
  d,
  disabled,
  icon,
  onClick,
  className,
  children,
}: {
  v?: 'primary' | 'outline' | 'ghost'
  d?: boolean
  disabled?: boolean
  icon?: ReactNode
  onClick?: () => void
  className?: string
  children?: ReactNode
}) {
  return (
    <Button variant={v} size="sm" disabled={d || disabled} icon={icon} onClick={onClick} className={className}>
      {children}
    </Button>
  )
}

const ico = (Icon: (p: { size: number }) => ReactNode) => <Icon size={14} />

export function PluginListPanel({ view, t, ctx }: { view?: string; t: Translate; ctx: ClientContext }) {
  const { locale } = ctx
  const [localeId, setLocaleId] = useState(() => locale.getSnapshot().active)
  useEffect(() => locale.subscribe(() => setLocaleId(locale.getSnapshot().active)), [locale])

  const pm = ctx.remote.pluginManager
  const [items, setItems] = useState<RowItem[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [restart, setRestart] = useState(false)
  const [toast, setToast] = useState<{ seq: number; text: string; ok: boolean } | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [versions, setVersions] = useState<Record<string, VersionInfo>>({})
  const [busyPkg, setBusyPkg] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  const [query, setQuery] = useState('')
  const [confirmUninstall, setConfirmUninstall] = useState<{ packageName: string; title: string } | null>(null)
  const [installTarget, setInstallTarget] = useState<RowItem | null>(null)
  const [installState, dispatchInstall] = useReducer(reduceInstallState, INITIAL_INSTALL_STATE)
  const installRef = useRef(installState)
  installRef.current = installState
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const setRowError = (name: string, text?: string) =>
    setErrors((prev) => {
      const next = { ...prev }
      if (text === undefined) delete next[name]
      else next[name] = text
      return next
    })

  const load = useCallback(async () => {
    if (!pm) {
      setLoadError(t('pluginManagerUnavailable'))
      return setLoading(false)
    }
    setLoading(true)
    const res = await pm.listBundles({ names: CATALOG.map((e) => e.packageName) })
    if (!mounted.current) return
    if (!res.ok) {
      setLoadError(failureMessage(res.error))
      return setLoading(false)
    }
    const map = new Map(res.value.map((b) => [b.name, b]))
    setItems(CATALOG.map((entry) => matchCatalog(entry, map.get(entry.packageName))))
    setLoadError(null)
    setLoading(false)
  }, [pm, t])
  const loadRef = useRef(load)
  loadRef.current = load

  useEffect(() => {
    if (view !== 'page') return
    void loadRef.current()
    const subs = [
      ctx.remote.$on('plugin-manager/changed', () => void loadRef.current()),
      ctx.remote.$on('plugin-manager/install-log', (c) => mounted.current && dispatchInstall({ type: 'log', chunk: c as PluginInstallLogChunk })),
      ctx.remote.$on('plugin-manager/install-state', (p) => mounted.current && dispatchInstall({ type: 'progress', progress: p as PluginInstallProgress })),
    ]
    return () => subs.forEach((off) => off())
  }, [view, ctx])

  const runChange = async (pkg: string, title: string, p: Promise<RemoteResult<ChangeResult>>) => {
    setBusyPkg(pkg)
    try {
      const res = await p
      if (!mounted.current) return
      if (!res.ok) setRowError(pkg, failureMessage(res.error))
      else if (isFailedChange(res.value)) setRowError(pkg, `${t('operationFailed')}: ${changeErrorMessage(res.value)}`)
      else {
        const val = res.value
        setRowError(pkg)
        if (val?.application === 'restart-required') setRestart(true)
        else setToast({ seq: Date.now(), text: t('doneToast', { title }), ok: true })
      }
      await loadRef.current()
    } finally {
      if (mounted.current) setBusyPkg(null)
    }
  }

  const runInstall = async (f: RowItem, retry = false) => {
    if (!pm) return
    const requestId = newRequestId()
    dispatchInstall({ type: retry ? 'retry' : 'open', requestId })
    setBusyPkg(f.packageName)
    try {
      const listed = await pm.listBundles({ names: [f.packageName] })
      const ex = listed.ok ? listed.value.find((b) => b.name === f.packageName) : undefined
      if (ex?.installed && ex.enabled && !ex.error) {
        dispatchInstall({ type: 'open-done', ...(ex.version ? { version: ex.version } : {}) })
        return
      }
      const res = await pm.installBundle(installSpecOf(f.packageName, BUNDLE_VERSION), {
        saveExact: true,
        enabled: true,
        requestId,
        expected: { name: f.packageName, version: BUNDLE_VERSION },
      })
      if (mounted.current) dispatchInstall(res.ok ? { type: 'settled', result: res.value } : { type: 'transport-error', message: failureMessage(res.error) })
      await loadRef.current()
    } catch (err) {
      if (mounted.current) dispatchInstall({ type: 'transport-error', message: String(err) })
    } finally {
      if (mounted.current) setBusyPkg(null)
    }
  }

  const cancelRemoteInstall = async (requestId?: PluginInstallRequestId) => {
    if (!pm || !requestId) return
    const res = await pm.cancelInstall(requestId)
    if (mounted.current && res.ok && res.value.status !== 'cancelled') dispatchInstall({ type: 'cancel-note', status: res.value.status })
  }

  const closeInstall = (cancelRunning = true) => {
    const cur = installRef.current
    dispatchInstall({ type: 'close' })
    setInstallTarget(null)
    if (cancelRunning && isInstallPending(cur.phase) && cur.phase !== 'applying') void cancelRemoteInstall(cur.requestId)
    void loadRef.current()
  }

  const cancelInstallInDialog = () => {
    const cur = installRef.current
    if (cur.phase === 'failed' || cur.phase === 'cancelled') return closeInstall(false)
    if (cur.phase !== 'applying') {
      dispatchInstall({ type: 'cancelling' })
      void cancelRemoteInstall(cur.requestId)
    }
  }

  const checkUpdates = async () => {
    if (!pm || !items || checking) return
    setChecking(true)
    const next: Record<string, VersionInfo> = {}
    let found = 0
    for (const f of items) {
      if (!f.bundle?.installed || f.bundle.update !== 'registry') continue
      const res = await pm.listVersions(f.packageName, {})
      const target = res.ok ? newerTargetFrom(res.value, f.bundle.version) : undefined
      next[f.packageName] = target ? { latest: target.version, registry: target.registry } : {}
      if (target) found += 1
    }
    if (mounted.current) {
      setVersions((prev) => ({ ...prev, ...next }))
      setChecking(false)
      setToast({ seq: Date.now(), text: t(found ? 'foundToast' : 'upToDateToast', { count: found }), ok: found === 0 })
    }
  }

  const updateFeature = (f: RowItem) => {
    const info = versions[f.packageName]
    if (!pm || !info?.latest) return
    setVersions((prev) => ({ ...prev, [f.packageName]: {} }))
    void runChange(
      f.packageName,
      localize(localeId, f.title),
      pm
        .updateBundle(f.packageName, info.latest, info.registry ? { registry: info.registry } : {})
        .then((r) => (r.ok ? { ok: true, value: r.value.result } : r)),
    )
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q || !items) return items ?? []
    return items.filter((f) => [f.title.en, f.title.zh, f.description.en, f.description.zh, f.packageName].some((s) => s.toLowerCase().includes(q)))
  }, [items, query])

  const uninstallSelected = () => {
    if (!confirmUninstall || !pm) return
    const { packageName, title } = confirmUninstall
    setConfirmUninstall(null)
    void runChange(packageName, title, pm.removeBundle(packageName))
  }

  if (view !== 'page') return null
  const disabled = !pm || checking || busyPkg !== null
  const installedCount = items?.filter((f) => f.bundle?.installed).length ?? 0
  const notice = pm === undefined ? t('pluginManagerUnavailable') : loadError ? `${t('loadFailed')}: ${loadError}` : undefined

  const iconPkg = ico(IconPackageAddOutlineRegular)
  const iconTrash = ico(IconTrashOutlineRegular)
  const iconRefresh = ico(IconRefreshOutlineRegular)
  const iconSearch = ico(IconSearchOutlineRegular)
  const renderRow = (f: RowItem) => {
    const b = f.bundle
    const title = localize(localeId, f.title)
    const tag = b?.error ? (['danger', t('brokenTag')] as const) : b?.enabled ? (['success', t('enabled')] as const) : (['neutral', t('disabledTag')] as const)
    const newer = versions[f.packageName]?.latest
    const itemErr = installState.open
      ? undefined
      : (errors[f.packageName] ?? (b?.error ? t('loadFailed') + ': ' + (b.error.diagnostic ?? b.error.code) : undefined))
    return (
      // prettier-ignore
      <li key={f.packageName} className="dpp-item" data-patch-id={f.packageName} data-installed={!!b?.installed} data-enabled={!!b?.enabled} data-busy={busyPkg === f.packageName}><div className="dpp-main">{b?.meta?.icon ? <img className="dpp-icon" src={b.meta.icon} alt="" aria-hidden="true" /> : <span className="dpp-icon" aria-hidden="true"><IconPluginPinwheelOutlineRegular size={18} /></span>}<div className="dpp-body"><div className="dpp-title-row"><span className="dpp-name">{title}</span>{b?.installed && <Tag tone={tag[0]}>{tag[1]}</Tag>}</div><p className="dpp-desc">{localize(localeId, f.description)}</p><div className="dpp-meta">{b?.version && <span>{t("version", { version: b.version })}</span>}<code className="dpp-pkg">{f.packageName}</code></div></div>{b?.installed && <div className="dpp-switch"><Switch checked={!!b.enabled} label={title} title={b.enabled ? t("disabled") : t("enabled")} disabled={disabled} onChange={() => pm && void runChange(f.packageName, title, pm.setBundleEnabled(f.packageName, !b.enabled))} /></div>}</div><div className="dpp-foot"><div className="dpp-foot-left">{busyPkg === f.packageName && <StateDot state="ongoing" size={11} />}{newer && <span className="dpp-update-hint">{t("updateAvailable", { version: newer })}</span>}</div><div className="dpp-actions">{!b?.installed ? <Btn icon={iconPkg} disabled={disabled} onClick={() => { setInstallTarget(f); void runInstall(f) }}>{t("install")}</Btn> : <>{newer && <Btn disabled={disabled} onClick={() => updateFeature(f)}>{t("update", { version: newer })}</Btn>}<Btn v="outline" className="dpp-uninstall-btn" icon={iconTrash} disabled={disabled || b.removable === false} onClick={() => setConfirmUninstall({ packageName: f.packageName, title })}>{t("uninstall")}</Btn></>}</div></div>{itemErr && <div className="dpp-error-box" role="alert">{itemErr}</div>}</li>
    )
  }
  return (
    <section className="dpp-panel" aria-label={t('title')} data-patch-panel="dsh-patch-pack">
      {notice && (
        <FailureNotice
          message={notice}
          retryLabel={pm ? t('retry') : undefined}
          onRetry={pm ? () => void load() : undefined}
          retryDisabled={loading}
          role="alert"
        />
      )}
      {restart && <FailureNotice message={`${t('restartTitle')}: ${t('restartBody')}`} role="status" />}
      <div className="dpp-toolbar">
        <div className="dpp-toolbar-left">
          <Input
            className="dpp-search"
            icon={iconSearch}
            type="search"
            value={query}
            placeholder={t('searchPlaceholder')}
            aria-label={t('searchPlaceholder')}
            onChange={(e) => setQuery(e.currentTarget.value)}
          />
        </div>
        <div className="dpp-toolbar-right">
          {items && <span className="dpp-summary">{t('summary', { installed: installedCount, total: items.length })}</span>}
          <Btn v="outline" icon={iconRefresh} disabled={!items || disabled || installedCount === 0} onClick={() => void checkUpdates()}>
            {checking ? t('checkingUpdates') : t('checkUpdates')}
          </Btn>
          <Btn v="ghost" disabled={disabled || loading} onClick={() => void load()}>
            {t('refresh')}
          </Btn>
        </div>
      </div>
      {items === null ? (
        loading && !loadError ? (
          <div className="dpp-card dpp-loading">
            <StateDot state="ongoing" size={14} />
            <span>{t('loading')}</span>
          </div>
        ) : null
      ) : (
        <div className="dpp-card">
          {filtered.length === 0 ? <div className="dpp-empty">{t('emptySearch')}</div> : <ul className="dpp-list">{filtered.map(renderRow)}</ul>}
        </div>
      )}
      {toast && <Toast key={toast.seq} text={toast.text} holdMs={2200} {...(toast.ok ? { tone: 'success' as const } : {})} onDone={() => setToast(null)} />}
      <Modal
        open={confirmUninstall !== null}
        onClose={() => setConfirmUninstall(null)}
        closeLabel={t('close')}
        tone="warning"
        title={confirmUninstall ? t('uninstallTitle', { title: confirmUninstall.title }) : ''}
        footer={[
          <Btn key="c" v="ghost" onClick={() => setConfirmUninstall(null)}>
            {t('cancel')}
          </Btn>,
          <Btn key="ok" className="dpp-danger-primary" onClick={uninstallSelected}>
            {t('uninstallConfirm')}
          </Btn>,
        ]}
      >
        <p>{t('uninstallBody')}</p>
      </Modal>
      {installTarget && (
        <InstallPluginModal
          state={installState}
          title={installTarget.title}
          description={installTarget.description}
          spec={installSpecOf(installTarget.packageName, BUNDLE_VERSION)}
          version={BUNDLE_VERSION}
          localeId={localeId}
          t={t}
          onClose={() => closeInstall()}
          onCancel={cancelInstallInDialog}
          onRetry={() => void runInstall(installTarget, true)}
          onToggleDetails={() => dispatchInstall({ type: 'toggle-details' })}
        />
      )}
    </section>
  )
}

function InstallPluginModal({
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
  state: InstallDialogState
  title: LocalizedText
  description: LocalizedText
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
  const loc = (text: LocalizedText) => localize(localeId, text)
  const shownVersion = phase === 'done' && state.result?.version ? state.result.version : version
  const icon = pending ? (
    <StateDot state="ongoing" size={28} />
  ) : phase === 'done' ? (
    <IconCheckCircleFillRegular size={28} />
  ) : (
    <IconWarningOutlineRegular size={28} />
  )
  const simple = ['noExitCode', 'running', 'done', 'copy', 'copied', 'noOutput', 'collapseAria', 'collapse'] as const
  const labels = {
    ...Object.fromEntries(simple.map((k) => [k, t('terminal' + k[0]!.toUpperCase() + k.slice(1))])),
    failed: t(phase === 'cancelling' ? 'installCancelling' : 'terminalFailed'),
    commandLine: (n: number) => t('terminalCommandLine', { n: String(n) }),
    signal: (s: string) => t('terminalSignal', { signal: s }),
    exitCode: (c: number) => t('terminalExitCode', { code: String(c) }),
    expandAria: (n: number) => t('terminalExpandAria', { n: String(n) }),
    expand: (n: number) => t('terminalExpand', { n: String(n) }),
  } as TerminalBlockLabels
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
            <p className="dpp-subject-name">{loc(title)}</p>
            <p className="dpp-subject-desc">{loc(description)}</p>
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

export const name = 'dsh-patch-pack-client'
export const inject = ['slots', 'locale', 'remote', 'remote:pluginManager']

export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, dictionaries), 'dsh-patch-pack: dictionaries')
  ctx.slots.inject('plugins.bundle.config', () => {
    ctx.slots.register({ name: 'plugins.bundle.config', key: NS, locale: NS }, (props: { view?: string; t: Translate }) => (
      <PluginListPanel view={props.view} t={props.t} ctx={ctx} />
    ))
  })
}
