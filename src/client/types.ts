import type { Context } from '@deepseek-ai/cordis'
import type { PropsLocale, PropsRuntime, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-plugin-manager/client'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-plugin-manager/remote'
import type { NS } from './locales.ts'

export type ClientContext = Context
export type Translate = TranslateNS<typeof NS>
export type LocaleKey = Translate extends (key: infer K, ...args: never[]) => string ? K : never
export type PanelSlotProps = PropsRuntime<'plugins.bundle.config'> & PropsLocale<typeof NS>
export type PluginManagerApi = Context['remote']['pluginManager']
