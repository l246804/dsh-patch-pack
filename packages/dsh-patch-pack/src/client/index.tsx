import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { useEffect, useState } from 'react'
import css from './patch-panel.module.css'

interface PatchStatus {
  id: string
  title: string
  description: string
  dsh: string
  targets: readonly string[]
  installed: boolean
}

interface SlotsService {
  inject(name: string, callback: () => void): void
  register(options: { name: string; key: string }, component: (props: { view?: string }) => unknown): void
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { credentials: 'same-origin', ...init })
  const text = await response.text()
  if (!response.ok) throw new Error(`${response.status} ${text}`)
  return JSON.parse(text) as T
}

function PatchListPanel({ view }: { view?: string }) {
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
      setStatus(
        action === 'install' ? `已安装「${title}」，重启 DSH 后生效。` : `已还原「${title}」，官方文件回到原始基线。`,
      )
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
        <h3 className={css.title}>DSH Patch Pack 补丁列表</h3>
      </div>
      <p className={css.description}>
        每个补丁可以独立安装和还原。安装后重启 DSH 生效，还原会把官方文件恢复到原始基线。
      </p>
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
      {patches === null ? (
        <p className={css.status}>正在读取补丁列表…</p>
      ) : (
        <ul className={css.list}>
          {patches.map((patch) => (
            <li className={css.item} key={patch.id}>
              <div className={css.body}>
                <span className={css.name}>{patch.title}</span>
                <span className={css.description}>{patch.description}</span>
                <span className={css.state}>{patch.installed ? '已安装' : '未安装'}</span>
              </div>
              <Button
                variant={patch.installed ? 'outline' : 'primary'}
                size="sm"
                disabled={busy !== null}
                onClick={() => void act(patch.id, patch.installed ? 'restore' : 'install', patch.title)}
              >
                {patch.installed ? '还原' : '安装'}
              </Button>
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
    slots.register({ name: 'plugins.bundle.config', key: 'dsh-patch-pack' }, PatchListPanel),
  )
}
