import type { Context } from '@deepseek-ai/cordis'

export const name = 'dsh-patch-pack'

export {
  BUNDLE_PACKAGE,
  BUNDLE_VERSION as PACKAGE_VERSION,
  CATALOG,
  type CatalogEntry,
  type LocalizedText,
} from './catalog.ts'

export function apply(_ctx: Context): void {}
