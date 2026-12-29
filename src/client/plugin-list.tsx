import { IconRefreshOutlineRegular, IconSearchOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { FailureNotice, Input, Modal, StateDot, Toast } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { BUNDLE_VERSION } from '../catalog.ts'
import { installSpecOf } from './install-state.ts'
import type { ClientContext, Translate } from './types.ts'
import { useController } from './use-controller.ts'
import { Btn } from './components/btn.tsx'
import { FeatureRow } from './components/feature-row.tsx'
import { InstallPluginModal } from './components/install-modal.tsx'

export function PluginList({ view, t, ctx }: { view?: string; t: Translate; ctx: ClientContext }) {
  if (view !== 'page') return null
  return <PanelView s={useController(t, ctx, view)} t={t} />
}

function PanelView({ s, t }: { s: ReturnType<typeof useController>; t: Translate }) {
  const notice = s.loadError ? `${t('loadFailed')}: ${s.loadError}` : undefined
  return (
    <section className="dpp-panel" aria-label={t('title')} data-patch-panel="dsh-patch-pack">
      {notice && <FailureNotice message={notice} retryLabel={t('retry')} onRetry={() => void s.load()} retryDisabled={s.loading} role="alert" />}
      {s.restart && <FailureNotice message={`${t('restartTitle')}: ${t('restartBody')}`} role="status" />}
      <div className="dpp-toolbar">
        <div className="dpp-toolbar-left">
          <Input
            className="dpp-search"
            icon={<IconSearchOutlineRegular size={15} />}
            type="search"
            value={s.query}
            placeholder={t('searchPlaceholder')}
            aria-label={t('searchPlaceholder')}
            onChange={(e) => s.setQuery(e.currentTarget.value)}
          />
        </div>
        <div className="dpp-toolbar-right">
          {s.items && <span className="dpp-summary">{t('summary', { installed: s.installedCount, total: s.items.length })}</span>}
          <Btn
            v="outline"
            icon={<IconRefreshOutlineRegular size={14} />}
            disabled={!s.items || s.disabled || s.installedCount === 0}
            onClick={() => void s.checkUpdates()}
          >
            {s.checking ? t('checkingUpdates') : t('checkUpdates')}
          </Btn>
          <Btn v="ghost" disabled={s.disabled || s.loading} onClick={() => void s.load()}>
            {t('refresh')}
          </Btn>
        </div>
      </div>
      {s.items === null ? (
        s.loading && !notice ? (
          <div className="dpp-card dpp-loading">
            <StateDot state="ongoing" size={14} />
            <span>{t('loading')}</span>
          </div>
        ) : null
      ) : (
        <div className="dpp-card">
          {s.filtered.length === 0 ? (
            <div className="dpp-empty">{t('emptySearch')}</div>
          ) : (
            <ul className="dpp-list">
              {s.filtered.map((f) => (
                <FeatureRow
                  key={f.packageName}
                  f={f}
                  localeId={s.localeId}
                  newer={s.versions[f.packageName]?.latest}
                  isBusy={s.busyPkg === f.packageName}
                  itemErr={
                    s.installState.open
                      ? undefined
                      : (s.errors[f.packageName] ?? (f.bundle?.error ? `${t('loadFailed')}: ${f.bundle.error.diagnostic ?? f.bundle.error.code}` : undefined))
                  }
                  t={t}
                  disabled={s.disabled}
                  onInstall={s.startInstall}
                  onToggle={s.toggleFeature}
                  onUpdate={s.updateFeature}
                  onUninstall={(row, title) => s.setConfirmUninstall({ packageName: row.packageName, title })}
                />
              ))}
            </ul>
          )}
        </div>
      )}
      {s.toast && <Toast key={s.toast.seq} text={s.toast.text} holdMs={2200} {...(s.toast.ok ? { tone: 'success' as const } : {})} onDone={s.closeToast} />}
      <Modal
        open={s.confirmUninstall !== null}
        onClose={() => s.setConfirmUninstall(null)}
        closeLabel={t('close')}
        tone="warning"
        title={s.confirmUninstall ? t('uninstallTitle', { title: s.confirmUninstall.title }) : ''}
        footer={
          <>
            <Btn v="ghost" onClick={() => s.setConfirmUninstall(null)}>
              {t('cancel')}
            </Btn>
            <Btn className="dpp-danger-primary" onClick={s.uninstallSelected}>
              {t('uninstallConfirm')}
            </Btn>
          </>
        }
      >
        <p>{t('uninstallBody')}</p>
      </Modal>
      {s.installTarget && (
        <InstallPluginModal
          state={s.installState}
          title={s.installTarget.label}
          featureTitles={s.installTarget.features.map((ft) => ft.title)}
          spec={installSpecOf(s.installTarget.packageName, BUNDLE_VERSION)}
          version={BUNDLE_VERSION}
          localeId={s.localeId}
          t={t}
          onClose={() => s.closeInstall()}
          onCancel={s.cancelInstallInDialog}
          onRetry={() => void s.runInstall(s.installTarget!, true)}
          onToggleDetails={s.onToggleDetails}
        />
      )}
    </section>
  )
}
