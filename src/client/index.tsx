import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { useEffect, useState } from 'react'
import css from './patch-panel.module.css'
import { dictionaries } from './locales.ts'
import type { LocalizedText } from '../patch-types.ts'

interface PatchStatus {
  id: string
  title: LocalizedText
  description: LocalizedText
  dsh: string
  targets: readonly string[]
  installed: boolean
}

interface SlotsService {
  inject(name: string, callback: () => void): void
  register(options: { name: string; key: string }, component: (props: { view?: string }) => unknown): void
}

interface LocaleService {
  register(namespace: string, locale: string, dictionary: Record<string, string>): () => void
  bind(namespace: string): (key: string, params?: Record<string, unknown>) => string
  resolveText(text: LocalizedText): string
}

interface ClientContext {
  slots: SlotsService
  locale: LocaleService
  effect(callback: () => (() => void) | void, label?: string): void
}

type Translate = (key: string, params?: Record<string, unknown>) => string

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { credentials: 'same-origin', ...init })
  const text = await response.text()
  if (!response.ok) throw new Error(`${response.status} ${text}`)
  return JSON.parse(text) as T
}

function PatchListPanel({
  view,
  t,
  localize,
}: {
  view?: string
  t: Translate
  localize: (text: LocalizedText) => string
}) {
  const [patches, setPatches] = useState<PatchStatus[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  async function refresh(): Promise<void> {
    try {
      setPatches(await request<PatchStatus[]>('/api/dsh-patch-pack/state'))
      setError(null)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  async function act(id: string, action: 'install' | 'restore', title: string): Promise<void> {
    setBusy(id)
    try {
      setPatches(
        await request<PatchStatus[]>(`/api/dsh-patch-pack/${action}?id=${encodeURIComponent(id)}`, { method: 'POST' }),
      )
      setStatus(t(action === 'install' ? 'installedStatus' : 'restoredStatus', { title }))
      setError(null)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(null)
    }
  }

  useEffect(() => {
    if (view === 'page') void refresh()
  }, [view])

  if (view !== 'page') return null
  return (
    <section className={css.root} aria-label="DSH Patch Pack">
      <div className={css.header}>
        <h3 className={css.title}>{t('title')}</h3>
      </div>
      <p className={css.description}>{t('intro')}</p>
      {status === null ? null : (
        <p className={css.status} role="status">
          {status}
        </p>
      )}
      {error === null ? null : (
        <p className={css.status} role="alert">
          <span className={css.failure}>{t('failed', { error })}</span>
        </p>
      )}
      {patches === null ? (
        <p className={css.status}>{t('loading')}</p>
      ) : (
        <ul className={css.list}>
          {patches.map((patch) => (
            <li className={css.item} key={patch.id}>
              <div className={css.body}>
                <span className={css.name}>{localize(patch.title)}</span>
                <span className={css.description}>{localize(patch.description)}</span>
                <span className={css.state}>{patch.installed ? t('installed') : t('notInstalled')}</span>
              </div>
              <Button
                variant={patch.installed ? 'outline' : 'primary'}
                size="sm"
                disabled={busy !== null}
                onClick={() => void act(patch.id, patch.installed ? 'restore' : 'install', localize(patch.title))}
              >
                {patch.installed ? t('restore') : t('install')}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export const name = 'dsh-patch-pack-client'
export const inject = ['slots', 'locale']

export function apply(ctx: unknown): void {
  const client = ctx as ClientContext
  client.effect(() => client.locale.register('dsh-patch-pack', 'en', dictionaries.en), 'dsh-patch-pack: en labels')
  client.effect(() => client.locale.register('dsh-patch-pack', 'zh', dictionaries.zh), 'dsh-patch-pack: zh labels')
  const t = client.locale.bind('dsh-patch-pack')
  const localize = (text: LocalizedText): string => client.locale.resolveText(text)
  client.slots.inject('plugins.bundle.config', () =>
    client.slots.register({ name: 'plugins.bundle.config', key: 'dsh-patch-pack' }, (props) => (
      <PatchListPanel {...props} t={t} localize={localize} />
    )),
  )
}
