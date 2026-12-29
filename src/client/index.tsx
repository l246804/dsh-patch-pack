import { PluginList } from './plugin-list.tsx'
import { dictionaries, NS } from './locales.ts'
import type { ClientContext, PanelSlotProps } from './types.ts'
import { stylesheets } from './styles.ts'

export { stylesheets }
export const name = 'dsh-patch-pack-client'
export const inject = ['slots', 'locale', 'remote', 'remote:pluginManager']

export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, dictionaries), 'dsh-patch-pack: dictionaries')
  ctx.slots.inject('plugins.bundle.config', () =>
    ctx.slots.register({ name: 'plugins.bundle.config', key: NS, locale: NS }, (props: PanelSlotProps) => (
      <PluginList view={props.view} t={props.t} ctx={ctx} />
    )),
  )
}
