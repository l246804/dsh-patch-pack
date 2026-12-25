import { useEffect, useState } from 'react'

interface FeatureStatus {
  id: string
  title?: string
  enabled: boolean
}

interface SlotsService {
  inject(name: string, callback: () => void): void
  register(options: { name: string; key: string }, component: (props: { view?: string }) => unknown): void
}

function FeaturePanel({ view }: { view?: string }) {
  const [features, setFeatures] = useState<FeatureStatus[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function refresh(): Promise<void> {
    try {
      const response = await fetch('/api/dsh-patch-pack/state', { credentials: 'same-origin' })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      setFeatures((await response.json()) as FeatureStatus[])
      setError(null)
    } catch (cause) {
      setError(String(cause))
    }
  }

  async function toggle(id: string, enabled: boolean): Promise<void> {
    try {
      const response = await fetch(
        `/api/dsh-patch-pack/toggle?id=${encodeURIComponent(id)}&enabled=${String(enabled)}`,
        { credentials: 'same-origin' },
      )
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      setFeatures((await response.json()) as FeatureStatus[])
      setError(null)
    } catch (cause) {
      setError(String(cause))
    }
  }

  useEffect(() => {
    if (view === 'page') void refresh()
  }, [view])

  if (view !== 'page') return null
  return (
    <section>
      <h3>DSH Patch Pack</h3>
      <button type="button" onClick={() => void refresh()}>
        安装补丁包
      </button>
      {error === null ? null : <p role="alert">{error}</p>}
      {features === null ? (
        <p>正在读取功能开关…</p>
      ) : (
        <ul>
          {features.map((feature) => (
            <li key={feature.id}>
              <label>
                <input
                  type="checkbox"
                  checked={feature.enabled}
                  onChange={(event) => void toggle(feature.id, event.target.checked)}
                />
                {feature.title ?? feature.id}
              </label>
            </li>
          ))}
        </ul>
      )}
      <p>切换后请重启 DSH 生效。</p>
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
