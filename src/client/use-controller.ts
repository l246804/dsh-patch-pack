import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import type { PluginInstallRequestId } from '@deepseek-ai/dsh-plugin-manager/types'
import { BUNDLE_VERSION, CATALOG } from '../catalog.ts'
import { INITIAL_INSTALL_STATE, installSpecOf, isInstallPending, reduceInstallState } from './install-state.ts'
import { failureMessage, isFailedChange, matchCatalog, newerTargetFrom, newRequestId, changeErrorMessage } from './plugin-client.ts'
import type { VersionInfo } from './plugin-client.ts'
import type { ClientContext, Translate } from './types.ts'

type RowItem = ReturnType<typeof matchCatalog>

export function useController(t: Translate, ctx: ClientContext, view?: string) {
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
  }, [pm])
  const loadRef = useRef(load)
  loadRef.current = load

  useEffect(() => {
    if (view !== 'page') return
    void loadRef.current()
    const subs = [
      ctx.remote.$on('plugin-manager/changed', () => void loadRef.current()),
      ctx.remote.$on('plugin-manager/install-log', (chunk) => mounted.current && dispatchInstall({ type: 'log', chunk })),
      ctx.remote.$on('plugin-manager/install-state', (progress) => mounted.current && dispatchInstall({ type: 'progress', progress })),
    ]
    return () => subs.forEach((off) => off())
  }, [view, ctx])

  const runChange = async (pkg: string, title: string, call: () => Promise<Awaited<ReturnType<ClientContext['remote']['pluginManager']['removeBundle']>>>) => {
    setBusyPkg(pkg)
    try {
      const res = await call()
      if (!mounted.current) return
      if (!res.ok) setRowError(pkg, failureMessage(res.error))
      else if (isFailedChange(res.value)) setRowError(pkg, `${t('operationFailed')}: ${changeErrorMessage(res.value)}`)
      else {
        setRowError(pkg)
        if (res.value.application === 'restart-required') setRestart(true)
        else setToast({ seq: Date.now(), text: t('doneToast', { title }), ok: true })
      }
      await loadRef.current()
    } finally {
      if (mounted.current) setBusyPkg(null)
    }
  }

  const runInstall = async (f: RowItem, retry = false) => {
    const requestId = newRequestId()
    dispatchInstall({ type: retry ? 'retry' : 'open', requestId })
    setBusyPkg(f.packageName)
    try {
      const listed = await pm.listBundles({ names: [f.packageName] })
      if (!mounted.current) return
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
    if (!requestId) return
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
    if (!items || checking) return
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
    if (!info?.latest) return
    setVersions((prev) => ({ ...prev, [f.packageName]: {} }))
    void runChange(f.packageName, f.title.en, async () => {
      const res = await pm.updateBundle(f.packageName, info.latest!, info.registry ? { registry: info.registry } : {})
      if (!res.ok) return res
      return { ok: true as const, value: res.value.result }
    })
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q || !items) return items ?? []
    return items.filter((f) =>
      [
        f.label.en,
        f.label.zh,
        f.packageName,
        ...f.replaces,
        ...f.features.flatMap((feat) => [feat.title.en, feat.title.zh, feat.description.en, feat.description.zh]),
      ].some((s) => s.toLowerCase().includes(q)),
    )
  }, [items, query])

  return {
    items,
    filtered,
    loading,
    loadError,
    restart,
    toast,
    errors,
    versions,
    busyPkg,
    checking,
    query,
    setQuery,
    confirmUninstall,
    setConfirmUninstall,
    installTarget,
    installState,
    localeId,
    disabled: checking || busyPkg !== null,
    installedCount: items?.filter((f) => f.bundle?.installed).length ?? 0,
    closeToast: () => setToast(null),
    onToggleDetails: () => dispatchInstall({ type: 'toggle-details' }),
    load,
    loadRef,
    runInstall,
    closeInstall,
    cancelInstallInDialog,
    checkUpdates,
    updateFeature,
    startInstall: (f: RowItem) => {
      setInstallTarget(f)
      void runInstall(f)
    },
    toggleFeature: (f: RowItem, title: string) => void runChange(f.packageName, title, () => pm.setBundleEnabled(f.packageName, !f.bundle?.enabled)),
    uninstallSelected: () => {
      if (!confirmUninstall) return
      const { packageName, title } = confirmUninstall
      setConfirmUninstall(null)
      void runChange(packageName, title, () => pm.removeBundle(packageName))
    },
  }
}

export type Controller = ReturnType<typeof useController>
