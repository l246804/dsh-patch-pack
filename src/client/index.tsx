import {
  Button,
  IconPackageAddOutlineRegular,
  IconPluginPinwheelOutlineRegular,
  IconRefreshOutlineRegular,
  IconTrashOutlineRegular,
  Modal,
  StateDot,
  Switch,
  Tag,
  TextShimmer,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import type {
  BundleInfo,
  ChangeResult,
  PluginInstallLogChunk,
  PluginInstallProgress,
  PluginInstallRequestId,
} from '@deepseek-ai/dsh-plugin-manager/types'
import type { LocalizedText } from '../catalog.ts'
import { BUNDLE_VERSION, CATALOG } from '../catalog.ts'
import css from './plugin-panel.module.css'
import { dictionaries } from './locales.ts'
import { InstallPluginModal } from './install-modal.tsx'
import { INITIAL_INSTALL_STATE, installSpecOf, isInstallPending, reduceInstallState } from './install-state.ts'
import {
  changeErrorMessage,
  failureMessage,
  isFailedChange,
  newerTargetFrom,
  toFeatureView,
  type FeatureView,
  type PluginManagerRemote,
  type VersionInfo,
} from './plugin-client.ts'

const NS = 'dsh-patch-pack'

type Translate = (key: string, params?: Record<string, unknown>) => string

interface ClientContext {
  slots: {
    inject(name: string, callback: () => void): void
    register(options: Record<string, unknown>, component: unknown): unknown
  }
  locale: {
    register(namespace: string, dicts: Record<string, Record<string, string>>): () => void
    getSnapshot(): { active: string }
    subscribe(listener: () => void): () => void
  }
  remote: {
    pluginManager?: PluginManagerRemote
    $on(event: string, listener: (...args: unknown[]) => void): () => void
  }
  effect(callback: () => unknown, label?: string): void
}

interface PanelError {
  title: string
  detail: string
  hint: string
}

interface FeatureError {
  text: string
  hint: string
  detail: string
}

interface ConfirmUninstallState {
  packageName: string
  title: string
}

interface InstallTarget {
  feature: FeatureView
}

function localizeText(localeId: string, text: LocalizedText): string {
  const short = localeId.toLowerCase().split('-')[0]
  return short === 'zh' ? text.zh : text.en
}

function errorHintFor(code: string | undefined, t: Translate): string {
  switch (code) {
    case 'incompatible-version':
      return t('errorIncompatible')
    case 'forbidden':
    case 'unauthorized':
    case 'management-required':
      return t('errorAccess')
    case 'busy':
      return t('errorBusy')
    default:
      return t('errorGenericHint')
  }
}

export function PluginListPanel({ view, t, ctx }: { view?: string; t: Translate; ctx: ClientContext }) {
  const { locale } = ctx
  const [localeId, setLocaleId] = useState(() => locale.getSnapshot().active)
  useEffect(() => locale.subscribe(() => setLocaleId(locale.getSnapshot().active)), [locale])

  const pm = ctx.remote.pluginManager
  const [items, setItems] = useState<FeatureView[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<PanelError | null>(null)
  const [restartNeeded, setRestartNeeded] = useState(false)
  const [successText, setSuccessText] = useState<string | null>(null)
  const [featureErrors, setFeatureErrors] = useState<Record<string, FeatureError>>({})
  const [versions, setVersions] = useState<Record<string, VersionInfo>>({})
  const [busyMap, setBusyMap] = useState<Record<string, string>>({})
  const [checkingUpdates, setCheckingUpdates] = useState(false)
  const [confirmUninstall, setConfirmUninstall] = useState<ConfirmUninstallState | null>(null)
  const [installTarget, setInstallTarget] = useState<InstallTarget | null>(null)
  const [installState, dispatchInstall] = useReducer(reduceInstallState, INITIAL_INSTALL_STATE)
  const installStateRef = useRef(installState)
  installStateRef.current = installState
  const mounted = useRef(true)
  const versionsRef = useRef(versions)
  versionsRef.current = versions

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const setBusy = useCallback((name: string, label: string | null) => {
    if (!mounted.current) return
    setBusyMap((prev) => {
      const next = { ...prev }
      if (label === null) delete next[name]
      else next[name] = label
      return next
    })
  }, [])

  const mergeItems = useCallback((bundles: readonly BundleInfo[]) => {
    const byName = new Map<string, BundleInfo>(bundles.map((item) => [item.name, item]))
    return CATALOG.map((entry) =>
      toFeatureView(entry, byName.get(entry.packageName), versionsRef.current[entry.packageName] ?? { state: 'idle' }),
    )
  }, [])

  const load = useCallback(async (): Promise<void> => {
    if (pm === undefined) {
      setLoadError({ title: t('loadFailed'), detail: '', hint: t('pluginManagerUnavailable') })
      setLoading(false)
      return
    }
    setLoading(true)
    const answer = await pm.listBundles({ names: CATALOG.map((entry) => entry.packageName) })
    if (!mounted.current) return
    if (!answer.ok) {
      setLoadError({
        title: t('loadFailed'),
        detail: failureMessage(answer.error),
        hint: errorHintFor(answer.error.code, t),
      })
      setLoading(false)
      return
    }
    setItems(mergeItems(answer.value))
    setLoadError(null)
    setLoading(false)
  }, [pm, t, mergeItems])

  const loadRef = useRef(load)
  loadRef.current = load

  useEffect(() => {
    if (view !== 'page') return
    void loadRef.current()
    const offChanged = ctx.remote.$on('plugin-manager/changed', () => {
      void loadRef.current()
    })
    const offLog = ctx.remote.$on('plugin-manager/install-log', (chunk: unknown) => {
      if (mounted.current) dispatchInstall({ type: 'log', chunk: chunk as PluginInstallLogChunk })
    })
    const offState = ctx.remote.$on('plugin-manager/install-state', (progress: unknown) => {
      if (mounted.current) dispatchInstall({ type: 'progress', progress: progress as PluginInstallProgress })
    })
    return () => {
      offChanged()
      offLog()
      offState()
    }
  }, [view, ctx])

  const recordFailure = (name: string, title: string, hint: string, detail: string): void => {
    setFeatureErrors((prev) => ({
      ...prev,
      [name]: { text: `${t('operationFailed')} · ${title}`, hint, detail },
    }))
  }

  const applyChangeResult = (name: string, title: string, result: ChangeResult, successMessage?: string): boolean => {
    if (isFailedChange(result)) {
      recordFailure(name, title, errorHintFor(result.error?.code, t), changeErrorMessage(result))
      return false
    }
    setFeatureErrors((prev) => {
      const next = { ...prev }
      delete next[name]
      return next
    })
    if (result.application === 'restart-required') {
      setRestartNeeded(true)
    } else if (successMessage !== undefined) {
      setSuccessText(successMessage)
    }
    return true
  }

  const runRemote = async (
    name: string,
    title: string,
    label: string,
    call: () => Promise<
      { ok: true; value: ChangeResult } | { ok: false; error: { code: string; diagnostic?: string; message?: string } }
    >,
    successMessage?: string,
  ): Promise<boolean> => {
    setBusy(name, label)
    setSuccessText(null)
    try {
      const answer = await call()
      if (!mounted.current) return false
      const ok = answer.ok
        ? applyChangeResult(name, title, answer.value, successMessage)
        : (recordFailure(name, title, errorHintFor(answer.error.code, t), failureMessage(answer.error)), false)
      await loadRef.current()
      return ok
    } finally {
      setBusy(name, null)
    }
  }

  const runInstall = async (feature: FeatureView, retry = false): Promise<void> => {
    if (pm === undefined) return
    const requestId = crypto.randomUUID() as PluginInstallRequestId
    const spec = installSpecOf(feature.packageName, BUNDLE_VERSION)
    dispatchInstall({ type: retry ? 'retry' : 'open', requestId })
    setFeatureErrors((prev) => {
      if (!(feature.packageName in prev)) return prev
      const next = { ...prev }
      delete next[feature.packageName]
      return next
    })
    try {
      const listed = await pm.listBundles({ names: [feature.packageName] })
      if (!mounted.current) return
      if (listed.ok) {
        const existing = listed.value.find((item) => item.name === feature.packageName)
        if (existing?.installed && existing.enabled && existing.error === undefined) {
          dispatchInstall({
            type: 'open-done',
            ...(existing.version === undefined ? {} : { version: existing.version }),
          })
          await loadRef.current()
          return
        }
      }

      setBusy(feature.packageName, `${t('install')}…`)
      const answer = await pm.installBundle(spec, {
        saveExact: true,
        enabled: true,
        requestId,
        expected: { name: feature.packageName, version: BUNDLE_VERSION },
      })
      if (!mounted.current) return
      if (answer.ok) {
        dispatchInstall({ type: 'settled', result: answer.value })
      } else {
        dispatchInstall({ type: 'transport-error', message: failureMessage(answer.error) })
      }
      await loadRef.current()
    } finally {
      if (mounted.current) setBusy(feature.packageName, null)
    }
  }

  const openInstall = (feature: FeatureView): void => {
    setSuccessText(null)
    setInstallTarget({ feature })
    void runInstall(feature)
  }

  const closeInstall = (): void => {
    const current = installStateRef.current
    dispatchInstall({ type: 'close' })
    setInstallTarget(null)
    void loadRef.current()
    if (!current.open || !isInstallPending(current.phase) || current.phase === 'applying') return
    if (pm === undefined || current.requestId === undefined) return
    void pm.cancelInstall(current.requestId).then((answer) => {
      if (!mounted.current || answer.ok !== true) return
      if (answer.value.status !== 'cancelled') {
        dispatchInstall({
          type: 'cancel-note',
          status: answer.value.status === 'too-late' ? 'too-late' : 'not-running',
        })
      }
      void loadRef.current()
    })
  }

  const cancelInstallInDialog = (): void => {
    const current = installStateRef.current
    if (current.phase === 'failed' || current.phase === 'cancelled') {
      closeInstall()
      return
    }
    if (pm === undefined || current.requestId === undefined || current.phase === 'applying') return
    dispatchInstall({ type: 'cancelling' })
    void pm.cancelInstall(current.requestId).then((answer) => {
      if (!mounted.current || !answer.ok) return
      if (answer.value.status !== 'cancelled') {
        dispatchInstall({
          type: 'cancel-note',
          status: answer.value.status === 'too-late' ? 'too-late' : 'not-running',
        })
      }
      void loadRef.current()
    })
  }

  const toggleFeature = async (feature: FeatureView): Promise<void> => {
    if (pm === undefined) return
    const nextEnabled = !feature.enabled
    const title = localizeText(localeId, feature.title)
    await runRemote(
      feature.packageName,
      title,
      nextEnabled ? t('enabled') : t('disabled'),
      () => pm.setBundleEnabled(feature.packageName, nextEnabled),
      t('operationDoneApplied', { title }),
    )
  }

  const uninstallFeature = async (state: ConfirmUninstallState): Promise<void> => {
    if (pm === undefined) return
    setConfirmUninstall(null)
    await runRemote(
      state.packageName,
      state.title,
      `${t('uninstall')}…`,
      () => pm.removeBundle(state.packageName),
      t('operationDoneApplied', { title: state.title }),
    )
  }

  const updateFeature = async (feature: FeatureView): Promise<void> => {
    if (pm === undefined) return
    const target = versions[feature.packageName]?.latest
    if (target === undefined) return
    const title = localizeText(localeId, feature.title)
    setBusy(feature.packageName, `${t('update')} ${target}…`)
    setSuccessText(null)
    try {
      const registry = versions[feature.packageName]?.registry
      const answer = await pm.updateBundle(
        feature.packageName,
        target,
        registry === undefined || registry === null ? {} : { registry },
      )
      if (!mounted.current) return
      if (!answer.ok) {
        recordFailure(feature.packageName, title, errorHintFor(answer.error.code, t), failureMessage(answer.error))
      } else {
        const result = answer.value.result
        const ok = applyChangeResult(feature.packageName, title, result, t('updateDone', { title, version: target }))
        if (ok && result.application === 'applied') {
          setVersions((prev) => {
            const next = { ...prev, [feature.packageName]: { state: 'checked' as const } }
            versionsRef.current = next
            return next
          })
        }
      }
      await loadRef.current()
    } finally {
      setBusy(feature.packageName, null)
    }
  }

  const checkOneVersion = async (feature: FeatureView): Promise<VersionInfo> => {
    if (pm === undefined || feature.installedVersion === undefined || feature.updateKind === 'git') {
      return { state: 'idle' }
    }
    setVersions((prev) => {
      const next = { ...prev, [feature.packageName]: { state: 'checking' as const } }
      versionsRef.current = next
      return next
    })
    const answer = await pm.listVersions(feature.packageName, {})
    let next: VersionInfo
    if (!answer.ok) next = { state: 'error', message: failureMessage(answer.error) }
    else if (answer.value.status === 'refused') {
      next =
        answer.value.problem === 'not-updatable' ? { state: 'idle' } : { state: 'error', message: answer.value.reason }
    } else {
      const target = newerTargetFrom(answer.value, feature.installedVersion)
      next =
        target === undefined
          ? { state: 'checked' }
          : { state: 'checked', latest: target.version, registry: target.registry }
    }
    if (mounted.current) {
      setVersions((prev) => {
        const updated = { ...prev, [feature.packageName]: next }
        versionsRef.current = updated
        return updated
      })
    }
    return next
  }

  const checkAllUpdates = async (): Promise<void> => {
    if (items === null || checkingUpdates) return
    setCheckingUpdates(true)
    setRestartNeeded(false)
    setSuccessText(null)
    try {
      const installed = items.filter((item) => item.installedVersion !== undefined && item.updateKind !== 'git')
      let found = 0
      let failed = 0
      for (const item of installed) {
        const info = await checkOneVersion(item)
        if (info.latest !== undefined) found += 1
        if (info.state === 'error') {
          failed += 1
          setFeatureErrors((prev) => ({
            ...prev,
            [item.packageName]: { text: t('updateCheckFailed'), hint: '', detail: info.message ?? '' },
          }))
        } else {
          setFeatureErrors((prev) => {
            if (!(item.packageName in prev)) return prev
            const next = { ...prev }
            delete next[item.packageName]
            return next
          })
        }
      }
      if (!mounted.current || failed > 0) return
      if (found === 0) setSuccessText(t('upToDateToast'))
      else setSuccessText(t('newVersionsFound', { count: found }))
    } finally {
      setCheckingUpdates(false)
    }
  }

  if (view !== 'page') return null

  const installedCount = items?.filter((item) => item.installedVersion !== undefined).length ?? 0
  const totalCount = items?.length ?? CATALOG.length
  const anyBusy = Object.keys(busyMap).length > 0

  return (
    <section className={css.root} aria-label={t('title')} data-patch-panel="dsh-patch-pack">
      <p className={css.intro}>{t('intro')}</p>

      {pm === undefined || loadError !== null ? (
        <div className={css.failureCard} role="alert">
          <div className={css.failureMain}>
            <div className={css.failureHeadline}>
              <span className={css.failureTitle}>{loadError?.title ?? t('loadFailed')}</span>
            </div>
            <p className={css.errorHint}>{pm === undefined ? t('pluginManagerUnavailable') : loadError?.hint}</p>
            {loadError?.detail ? (
              <details className={css.detailsBox}>
                <summary>{t('details')}</summary>
                <pre className={css.errorDetail}>{loadError.detail}</pre>
              </details>
            ) : null}
          </div>
          {pm !== undefined ? (
            <div className={css.failureActions}>
              <Button
                variant="outline"
                size="sm"
                icon={<IconRefreshOutlineRegular size={14} />}
                disabled={loading}
                onClick={() => void load()}
              >
                {t('retry')}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {restartNeeded ? (
        <div className={css.statusBanner} role="status" data-restart-banner>
          <span className={css.statusIcon} aria-hidden="true">
            <StateDot state="warning" size={12} />
          </span>
          <div className={css.statusContent}>
            <span className={css.statusTitle}>{t('restartBannerTitle')}</span>
            <p className={css.statusBody}>{t('restartBannerBody')}</p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => setRestartNeeded(false)}>
            {t('dismissRestart')}
          </Button>
        </div>
      ) : null}

      {successText !== null ? (
        <div className={css.statusBanner} data-kind="success" role="status">
          <span className={css.statusIcon} aria-hidden="true">
            <StateDot state="done" size={12} />
          </span>
          <div className={css.statusContent}>
            <span className={css.statusTitle}>{successText}</span>
          </div>
          <Button variant="ghost" size="sm" onClick={() => setSuccessText(null)}>
            {t('close')}
          </Button>
        </div>
      ) : null}

      <div className={css.sectionHead}>
        <div className={css.sectionHeadLeft}>
          <h4 className={css.sectionTitle}>{t('title')}</h4>
          {items === null ? null : (
            <span className={css.sectionCount}>{t('summary', { installed: installedCount, total: totalCount })}</span>
          )}
        </div>
        <div className={css.headActions}>
          <Button
            variant="outline"
            size="sm"
            icon={<IconRefreshOutlineRegular size={14} />}
            disabled={loading || anyBusy || checkingUpdates || items === null || installedCount === 0}
            onClick={() => void checkAllUpdates()}
          >
            {t('checkUpdates')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={loading || anyBusy || checkingUpdates}
            onClick={() => void load()}
          >
            {t('refresh')}
          </Button>
        </div>
      </div>

      {items === null ? (
        loading || loadError === null ? (
          <div className={css.card}>
            <div className={css.loadingCard} role="status">
              <StateDot state="ongoing" size={14} />
              <TextShimmer active>{t('loading')}</TextShimmer>
            </div>
          </div>
        ) : null
      ) : (
        <div className={css.card}>
          <ul className={css.list}>
            {items.map((feature) => {
              const title = localizeText(localeId, feature.title)
              const description = localizeText(localeId, feature.description)
              const installed = feature.installedVersion !== undefined
              const enabled = installed && feature.enabled
              const busyLabel = busyMap[feature.packageName]
              const isBusy = busyLabel !== undefined
              const versionInfo = versions[feature.packageName] ?? feature.version
              const newer = versionInfo.state === 'checked' ? versionInfo.latest : undefined
              const itemError =
                featureErrors[feature.packageName] ??
                (feature.status === 'broken' && feature.errorText
                  ? { text: t('loadFailed'), hint: '', detail: feature.errorText }
                  : undefined)

              return (
                <li
                  className={css.item}
                  key={feature.packageName}
                  data-patch-id={feature.packageName}
                  data-installed={installed}
                  data-enabled={enabled}
                  data-busy={isBusy}
                >
                  <div className={css.rowLine}>
                    {feature.icon ? (
                      <img className={css.glyph} src={feature.icon} alt="" aria-hidden="true" />
                    ) : (
                      <span className={css.glyph} aria-hidden="true">
                        <IconPluginPinwheelOutlineRegular size={18} />
                      </span>
                    )}
                    <div className={css.body}>
                      <div className={css.titleRow}>
                        <span className={css.name}>{title}</span>
                        {installed ? (
                          <Tag tone={enabled ? 'success' : 'neutral'}>
                            {enabled ? t('enabledTag') : t('disabledTag')}
                          </Tag>
                        ) : null}
                      </div>
                      <p className={css.description}>{description}</p>
                      <div className={css.metaRow}>
                        {installed ? (
                          <span className={css.versionText}>
                            {t('installedVersion', { version: feature.installedVersion })}
                          </span>
                        ) : null}
                        <code className={css.packageName}>{feature.packageName}</code>
                      </div>
                    </div>
                    <div className={css.actionArea}>
                      {isBusy && !installState.open ? (
                        <span className={css.busyNote} role="status">
                          <StateDot state="ongoing" size={12} />
                          <TextShimmer active>{busyLabel}</TextShimmer>
                        </span>
                      ) : null}
                      <div className={css.buttonsRow}>
                        {!installed ? (
                          <Button
                            variant="primary"
                            size="sm"
                            icon={<IconPackageAddOutlineRegular size={14} />}
                            disabled={pm === undefined || anyBusy || checkingUpdates}
                            onClick={() => openInstall(feature)}
                          >
                            {t('install')}
                          </Button>
                        ) : (
                          <>
                            {newer !== undefined ? (
                              <Button
                                variant="primary"
                                size="sm"
                                icon={<IconRefreshOutlineRegular size={14} />}
                                disabled={pm === undefined || anyBusy || checkingUpdates}
                                onClick={() => void updateFeature(feature)}
                              >
                                {t('update')}
                              </Button>
                            ) : null}
                            <Button
                              variant="outline"
                              size="sm"
                              icon={<IconTrashOutlineRegular size={14} />}
                              disabled={pm === undefined || anyBusy || checkingUpdates || !feature.removable}
                              onClick={() => setConfirmUninstall({ packageName: feature.packageName, title })}
                            >
                              {t('uninstall')}
                            </Button>
                          </>
                        )}
                      </div>
                      {installed ? (
                        <div className={css.stateText}>
                          <span>{enabled ? t('enabled') : t('disabled')}</span>
                          <Switch
                            checked={enabled}
                            label={`${t(enabled ? 'enabled' : 'disabled')} · ${title}`}
                            disabled={pm === undefined || anyBusy || checkingUpdates}
                            onChange={() => void toggleFeature(feature)}
                          />
                        </div>
                      ) : null}
                      {!isBusy && versionInfo.state === 'checking' ? (
                        <span className={css.versionHintMuted}>{t('checkingUpdate')}</span>
                      ) : null}
                      {!isBusy && newer !== undefined ? (
                        <span className={css.versionHint}>{t('availableUpdate', { version: newer })}</span>
                      ) : null}
                    </div>
                  </div>
                  {itemError !== undefined ? (
                    <div className={css.inlineError}>
                      <div className={css.body}>
                        <span className={css.inlineErrorText}>{itemError.text}</span>
                        {itemError.hint ? <span className={css.versionHintMuted}>{itemError.hint}</span> : null}
                        {itemError.detail ? (
                          <details className={css.detailsBox}>
                            <summary>{t('details')}</summary>
                            <pre className={css.errorDetail}>{itemError.detail}</pre>
                          </details>
                        ) : null}
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setFeatureErrors((prev) => {
                            const next = { ...prev }
                            delete next[feature.packageName]
                            return next
                          })
                        }
                      >
                        {t('close')}
                      </Button>
                    </div>
                  ) : null}
                </li>
              )
            })}
          </ul>
        </div>
      )}

      <Modal
        open={confirmUninstall !== null}
        onClose={() => setConfirmUninstall(null)}
        title={confirmUninstall === null ? '' : t('uninstallTitle', { title: confirmUninstall.title })}
        closeLabel={t('close')}
        tone="warning"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmUninstall(null)}>
              {t('cancel')}
            </Button>
            <Button
              variant="primary"
              disabled={confirmUninstall === null}
              onClick={() => {
                if (confirmUninstall !== null) void uninstallFeature(confirmUninstall)
              }}
            >
              {t('uninstallConfirm')}
            </Button>
          </>
        }
      >
        <p>{t('uninstallBody')}</p>
      </Modal>
      {installTarget !== null ? (
        <InstallPluginModal
          state={installState}
          title={installTarget.feature.title}
          description={installTarget.feature.description}
          spec={installSpecOf(installTarget.feature.packageName, BUNDLE_VERSION)}
          version={BUNDLE_VERSION}
          localeId={localeId}
          t={t}
          onClose={closeInstall}
          onCancel={cancelInstallInDialog}
          onRetry={() => void runInstall(installTarget.feature, true)}
          onToggleDetails={() => dispatchInstall({ type: 'toggle-details' })}
        />
      ) : null}
    </section>
  )
}

export const name = 'dsh-patch-pack-client'
export const inject = ['slots', 'locale', 'remote', 'remote:pluginManager']

export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, dictionaries), 'dsh-patch-pack: dictionaries')
  ctx.slots.inject('plugins.bundle.config', () => {
    ctx.slots.register(
      { name: 'plugins.bundle.config', key: NS, locale: NS },
      (props: { view?: string; t: Translate }) => <PluginListPanel view={props.view} t={props.t} ctx={ctx} />,
    )
  })
}
