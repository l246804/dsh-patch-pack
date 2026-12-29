import { IconPackageAddOutlineRegular, IconPluginPinwheelOutlineRegular, IconTrashOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { StateDot, Switch, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { RowItem } from '../plugin-client.ts'
import type { Translate } from '../types.ts'
import { Btn } from './btn.tsx'
import { localize } from '../plugin-client.ts'

export function FeatureRow({
  f,
  localeId,
  newer,
  isBusy,
  itemErr,
  t,
  disabled,
  onInstall,
  onToggle,
  onUpdate,
  onUninstall,
}: {
  f: RowItem
  localeId: string
  newer?: string
  isBusy: boolean
  itemErr?: string
  t: Translate
  disabled: boolean
  onInstall: (f: RowItem) => void
  onToggle: (f: RowItem, title: string) => void
  onUpdate: (f: RowItem) => void
  onUninstall: (f: RowItem, title: string) => void
}) {
  const b = f.bundle
  const title = localize(localeId, f.title)
  const tag = b?.error ? (['danger', t('brokenTag')] as const) : b?.enabled ? (['success', t('enabled')] as const) : (['neutral', t('disabledTag')] as const)
  const swTitle = b?.enabled ? t('disabled') : t('enabled')
  return (
    <li className="dpp-item" data-patch-id={f.packageName} data-installed={!!b?.installed} data-enabled={!!b?.enabled} data-busy={isBusy}>
      <div className="dpp-main">
        {b?.meta?.icon ? (
          <img className="dpp-icon" src={b.meta.icon} alt="" aria-hidden="true" />
        ) : (
          <span className="dpp-icon" aria-hidden="true">
            <IconPluginPinwheelOutlineRegular size={18} />
          </span>
        )}
        <div className="dpp-body">
          <div className="dpp-title-row">
            <span className="dpp-name">{title}</span>
            {b?.installed && <Tag tone={tag[0]}>{tag[1]}</Tag>}
          </div>
          <p className="dpp-desc">{localize(localeId, f.description)}</p>
          <div className="dpp-meta">
            {b?.version && <span>{t('version', { version: b.version })}</span>}
            <code className="dpp-pkg">{f.packageName}</code>
          </div>
        </div>
        {b?.installed && (
          <div className="dpp-switch">
            <Switch checked={!!b.enabled} label={title} title={swTitle} disabled={disabled} onChange={() => onToggle(f, title)} />
          </div>
        )}
      </div>
      <div className="dpp-foot">
        <div className="dpp-foot-left">
          {isBusy && <StateDot state="ongoing" size={11} />}
          {newer && <span className="dpp-update-hint">{t('updateAvailable', { version: newer })}</span>}
        </div>
        <div className="dpp-actions">
          {!b?.installed ? (
            <Btn icon={<IconPackageAddOutlineRegular size={14} />} disabled={disabled} onClick={() => onInstall(f)}>
              {t('install')}
            </Btn>
          ) : (
            <>
              {newer && (
                <Btn disabled={disabled} onClick={() => onUpdate(f)}>
                  {t('update', { version: newer })}
                </Btn>
              )}
              <Btn
                v="outline"
                className="dpp-uninstall-btn"
                icon={<IconTrashOutlineRegular size={14} />}
                disabled={disabled || b.removable === false}
                onClick={() => onUninstall(f, title)}
              >
                {t('uninstall')}
              </Btn>
            </>
          )}
        </div>
      </div>
      {itemErr && (
        <div className="dpp-error-box" role="alert">
          {itemErr}
        </div>
      )}
    </li>
  )
}
