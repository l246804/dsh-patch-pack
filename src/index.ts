import type { Context } from '@deepseek-ai/cordis'
import { OverrideRuntime } from './host-runtime.ts'

export const name = 'dsh-patch-pack'

export {
  BUNDLE_PACKAGE,
  BUNDLE_VERSION as PACKAGE_VERSION,
  CATALOG,
  type CatalogEntry,
  type LocalizedText,
} from './catalog.ts'
export { buildSystemPromptText, type OverridePair, type ActiveOverrideView } from './overrides.ts'

export function apply(ctx: Context): void {
  if (!(ctx as unknown as { profileContext?: unknown }).profileContext) return
  const runtime = new OverrideRuntime(ctx)
  ctx.effect(() => {
    runtime.start()
    return () => runtime.dispose()
  }, 'dsh-patch-pack: override runtime')
}
