import { Button, Checkbox } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { useEffect, useState } from 'react'
import css from './patch-panel.module.css'

interface FeatureStatus {
  id: string
  title?: string
  enabled: boolean
}

interface SlotsService {
  inject(name: string, callback: () => void): void
  register(options: { name: string; key: string }, component: (props: { view?: string }) => unknown): void
}

async function request<T>(url: string): Promise<T> {
  const response = await fetch(url, { credentials: 'same-origin' })
  const text = await response.text()
  if (!response.ok) throw new Error(`${response.status} ${text}`)
  return JSON.parse(text) as T
}

function FeaturePanel({ view }: { view?: string }) {
  const [features, setFeatures] = useState<FeatureStatus[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function refresh(): Promise<void> {
    try {
      setFeatures(await request<FeatureStatus[]>('/api/dsh-patch-pack/state'))
      setError(null)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  async function install(): Promise<void> {
    setBusy(true)
    try {
      const result = await request<{ count: number }>('/api/dsh-patch-pack/install')
      setStatus(`已安装 ${result.count} 个功能，默认全部关闭。打开需要的开关后重启 DSH。`)
      setError(null)
      await refresh()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(false)
    }
  }

  async function toggle(id: string, enabled: boolean): Promise<void> {
    setBusy(true)
    try {
      setFeatures(
        await request<FeatureStatus[]>(
          `/api/dsh-patch-pack/toggle?id=${encodeURIComponent(id)}&enabled=${String(enabled)}`,
        ),
      )
      setStatus(`${enabled ? '已开启' : '已关闭'} ${id}，重启 DSH 后生效。`)
      setError(null)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (view === 'page') void refresh()
  }, [view])

  if (view !== 'page') return null
  return (
    <section className={css.root} aria-label="DSH Patch Pack">
      <div className={css.header}>
        <h3 className={css.title}>DSH Patch Pack</h3>
        <Button variant="primary" size="sm" disabled={busy} onClick={() => void install()}>
          安装补丁包
        </Button>
      </div>
      <p className={css.description}>每个功能都从同一份官方原文件基线重算，默认全部关闭。切换后重启 DSH 生效。</p>
      {status === null ? null : (
        <p className={css.status} role="status">
          {status}
        </p>
      )}
      {error === null ? null : (
        <p className={css.status} role="alert">
          <span className={css.failure}>操作失败: {error}</span>
        </p>
      )}
      {features === null ? (
        <p className={css.status}>正在读取功能开关…</p>
      ) : (
        <ul className={css.list}>
          {features.map((feature) => (
            <li className={css.item} key={feature.id}>
              <Checkbox
                checked={feature.enabled}
                disabled={busy}
                label={feature.title ?? feature.id}
                onChange={(enabled) => void toggle(feature.id, enabled)}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export const name = 'dsh-patch-pack-client'
export const inject = ['slots']

export function apply(ctx: unknown): void {
  const slots = (ctx as { slots: SlotsService }).slots
  slots.inject('plugins.bundle.config', () =>
    slots.register({ name: 'plugins.bundle.config', key: 'dsh-patch-pack' }, FeaturePanel),
  )
}
