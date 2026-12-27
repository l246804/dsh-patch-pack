# DSH Patch Pack architecture

<!-- i18n:switcher -->

English | [简体中文](ARCHITECTURE.zh.md)
<!-- /i18n:switcher -->

This document defines the package roles, the patch manifest contract, the generated patch list, and the install and restore model. Read it before you change a boundary or the contract.

## 1. Roles

- The main package `packages/dsh-patch-pack` is the only DSH plugin. Its `cordis.patch.yml` inserts only its own row, and its client registers a config panel in the `plugins.bundle.config` slot.
- A patch package `packages/<name>` is an ordinary npm package named `@dsh-patch-pack/<name>`. It has no DSH bundle declaration: it carries a `patch.json` manifest and its replacement files.
- The main package depends on every patch package. All packages share one version and are released together.

## 2. Terms

| Term           | Meaning                                                           |
| -------------- | ----------------------------------------------------------------- |
| Patch          | One named entry in the plugin page patch list.                    |
| Patch package  | The package under `packages/<name>` that carries one patch.       |
| Patch manifest | The `patch.json` file of a patch package.                         |
| Patch edit     | One byte-range replacement against an unmodified official file.   |
| Baseline       | The original bytes and sha256 of an official file before install. |
| Patch list     | The generated metadata that the plugin page settings renders.     |
| Patch record   | `$DSH_HOME/dsh-patch-pack/state.json` and the baseline backups.   |

## 3. Patch manifest contract

```ts
/** One byte-range edit against an unmodified official file. */
export interface PatchEdit {
  package: string
  path: string
  beforeSha256: string | null
  start: number
  end: number
  artifact: string
  sha256: string
}

export type LocalizedText = string | { en: string; [locale: string]: string }

export interface PatchFeature {
  id: string
  title: LocalizedText
  description: LocalizedText
  conflictsWith?: string[]
  edits: PatchEdit[]
}

export interface PatchManifest {
  dsh: string
  features: PatchFeature[]
}
```

Rules:

- All `PatchEdit.beforeSha256` items of one `package` and `path` must be equal and match the current installed original file sha256. `null` means the file did not exist before install.
- Ranges use UTF-8 byte offsets in `[start, end)` and must not be inverted or out of bounds. Disjoint edits compose into one file.
- Overlapping ranges must not auto-compose. Merge them into one feature or declare mutual exclusion in `conflictsWith`.
- Identical range edits with the same `sha256` are one shared edit and may collapse.
- `sha256` must equal the byte hash of `packages/<name>/<artifact>`; `dsh` must be an exact version.

## 4. Generated patch list

`tools/patch-list.ts` reads every `packages/*/patch.json` and writes `packages/dsh-patch-pack/src/patch-list.generated.ts`. The generated module exports `PATCH_LIST` with one entry per feature: id, package name, dsh version, title, description, targets, conflicts and edits. The main package imports it; no code searches npm or release tags at runtime.

The main package `build` script runs the generator before the package build, and the root `build` script does the same. `vpx tools/patch-list.ts --check` fails when the generated file is stale.

## 5. Install and restore

- `$DSH_HOME/dsh-patch-pack/state.json` stores only `installedPatches: string[]`.
- `$DSH_HOME/dsh-patch-pack/baseline/<official package>/<path>` keeps the original bytes captured before the first change.
- `installPatch(id)` checks the DSH version, `conflictsWith`, and every `beforeSha256`; it recomposes each affected file from the baseline plus the edits of all installed patches and writes atomically.
- `restorePatch(id)` removes the id from `installedPatches`, recomposes from the baseline plus the remaining patches, and writes the baseline when no patch remains.
- Every switch recomputes from the baseline. Do not store a per-file `afterSha256`; it is only the result of one switch set.

## 6. Main package plugin page

The main package exposes three routes: `GET /api/dsh-patch-pack/state` returns the patch list and install state, and `POST /api/dsh-patch-pack/install?id=<id>` and `POST /api/dsh-patch-pack/restore?id=<id>` change one patch. The client panel lists every patch with its title, description, install state, and an **Install** or **Restore** button. The page tells the user to restart DSH after a change because Node has already cached the old module. Client strings use the locale dictionaries in `packages/dsh-patch-pack/src/client/locales.ts`, and the plugin title and description use `packages/dsh-patch-pack/locale/<code>.json`.

## 7. Build and verification

- All handwritten code, configuration and scripts are TypeScript. Scripts live in `tools/*.ts` and run with `vpx tools/<name>.ts`.
- `vp run -r build` builds each package's `lib` output; `lib/` is not committed.
- `vpx tools/verify-patches.ts` checks baseline hashes, in-bounds ranges, artifact hashes and pairwise conflicts, and composes compatible pairs. It checks the baseline only when the installed DSH version matches the manifest dsh; otherwise it prints a warning and skips that check.
- Tests cover install, restore, baseline mismatch, version mismatch, overlap rejection and generated list freshness.
- `vp check`, `vpx tools/i18n.ts verify`, `vpx tools/patch-list.ts --check`, `vpx tools/verify-patches.ts`, `vp run -r test` and `vp run -r build` all pass.

## 8. Release model

Every package under `packages/` and the workspace root share one semver version. `vp run release:version -- <major|minor|patch|x.y.z>` writes that version to the workspace root and every package manifest, refreshes `pnpm-lock.yaml`, and commits the change. After the commit merges to main, tag its merge commit as `v<version>`. `vp run release:verify` fails when the versions differ, and with `RELEASE_PUBLISH=true` it also requires `GITHUB_REF` to equal that tag. Prerelease versions publish to a channel-derived npm dist-tag: `alpha` and `canary` to the same name, other prereleases to `next`, and stable versions to `latest`. `release-publish.yml` is a manual `workflow_dispatch` on the tag and publishes the tarballs from the pack run. When an official release contains a fix, delete the patch package and regenerate the patch list.
