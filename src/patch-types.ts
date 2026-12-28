/** One byte-range replacement against an unmodified official file baseline. */
export interface PatchEdit {
  /** Official package name. */
  package: string
  /** Path relative to the official package directory, for example lib/index.js. */
  path: string
  /** SHA-256 of the common baseline file. */
  beforeSha256: string | null
  /** UTF-8 byte offset in the baseline file, inclusive. */
  start: number
  /** UTF-8 byte offset in the baseline file, exclusive. */
  end: number
  /** Build file under the patch package holding the replacement text. */
  artifact: string
  /** SHA-256 of the replacement text. */
  sha256: string
}

/** One named patch and the edits it contributes. */
export type LocalizedText = string | { en: string; [locale: string]: string }

export interface PatchFeature {
  id: string
  title: LocalizedText
  description: LocalizedText
  conflictsWith?: string[]
  edits: PatchEdit[]
}

/** The manifest stored at packages/<name>/patch.json. */
export interface PatchManifest {
  dsh: string
  features: PatchFeature[]
}

/** One entry in the main package's generated patch list. */
export interface PatchListEntry {
  id: string
  packageName: string
  dsh: string
  title: LocalizedText
  description: LocalizedText
  targets: readonly string[]
  conflictsWith: readonly string[]
  edits: readonly PatchEdit[]
}

/** The file at $DSH_HOME/dsh-patch-pack/state.json. */
export interface PatchState {
  installedPatches: string[]
}
