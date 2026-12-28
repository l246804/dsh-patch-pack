# DSH Patch Pack architecture

<!-- i18n:switcher -->

English | [简体中文](ARCHITECTURE.zh.md)
<!-- /i18n:switcher -->

This document defines the package roles, the patch manifest contract, the generated patch list, and the install and restore model. Read it before you change a boundary or the contract.

## 1. Roles

- The main package `dsh-patch-pack` at the repository root is the only DSH plugin. Its `cordis.patch.yml` inserts only its own row, and its client registers a config panel in the `plugins.bundle.config` slot.
- A patch package `packages/<name>` is an ordinary npm package named `@dsh-patch-pack/<name>`. It has no DSH bundle declaration: it carries a `patch.json` manifest (which can define one or more features) and its replacement artifact files.
- The main package depends on every patch package. All packages share one version and are released together.

## 2. Terms

| Term           | Meaning                                                                           |
| -------------- | --------------------------------------------------------------------------------- |
| Patch          | One named entry in the plugin page patch list.                                    |
| Patch package  | A package under `packages/<name>` whose `patch.json` defines one or more patches. |
| Patch manifest | The `patch.json` file of a patch package.                                         |
| Patch edit     | One byte-range replacement against an unmodified official file.                   |
| Baseline       | The original bytes and sha256 of an official file before install.                 |
| Patch list     | The generated metadata that the plugin page settings renders.                     |
| Patch record   | `$DSH_HOME/dsh-patch-pack/state.json` and the baseline backups.                   |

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
- Client bundles built by `tools/client-bundle.ts` hash CSS Modules class names deterministically and strip checkout-relative module comments, so `lib/*.js` builds to identical sha256 bytes from any checkout directory.

## 4. Generated patch list

`tools/patch-list.ts` reads every `packages/*/patch.json` and writes `src/patch-list.generated.ts`. The generated module exports `PATCH_LIST` with one entry per feature: id, package name, dsh version, title, description, targets, conflicts and edits. The main package imports it; no code searches npm or release tags at runtime.

The main package `build` script runs the generator before the package build. `vpx tools/patch-list.ts --check` fails when the generated file is stale.

## 5. Install and restore

- `$DSH_HOME/dsh-patch-pack/state.json` stores only `installedPatches: string[]`.
- `$DSH_HOME/dsh-patch-pack/baseline/<official package>/<path>` keeps the original bytes captured before the first change.
- `installPatch(id)` checks the DSH version, `conflictsWith`, and every `beforeSha256`; it recomposes each affected file from the baseline plus the edits of all installed patches and writes atomically.
- `restorePatch(id)` removes the id from `installedPatches`, recomposes from the baseline plus the remaining patches, and writes the baseline when no patch remains.
- Every switch recomputes from the baseline. Do not store a per-file `afterSha256`; it is only the result of one switch set.
- The installation directory defaults to `process.env.DSH_INSTALL_DIR` (`PatchStoreOptions.installDir` overrides it). The plugin page server route passes `dirname(profileContext.installAnchor)` explicitly, matching how `shell-env` computes `DSH_INSTALL_DIR` for shells. This keeps plugin page install and restore working even when the host process environment does not set `DSH_INSTALL_DIR`.

## 6. Main package plugin page

The main package registers exact fetch routes through `ctx.connection.fetch.register` on `/api/dsh-patch-pack/state` (`methods: ['GET']`), `/api/dsh-patch-pack/install`, and `/api/dsh-patch-pack/restore` (`methods: ['GET', 'POST']` so a wrong-method call reaches the handler's JSON 405 with `Allow: POST`). Connection enforces authentication and Host/Origin checks on `/api`. Do not register these paths as `webServer` `resource` routes: `webServer` only forwards `GET` and `HEAD` to `resource` handlers and answers `POST` with an empty-body 405. Target official package files are resolved under `installDir/node_modules/<package>` first and, when `installDir` is `.../node_modules/@deepseek-ai/dsh` and the package sits beside it, in that sibling directory; paths inside `app.asar` are refused with `code: 'asar-read-only'` and `PatchStatus.readOnlyReason: 'asar'`. The client panel registers in `plugins.bundle.config` and renders only for `view === 'page'`, listing each patch with its title, description, target packages, install state, and an **Install** or **Restore** button built from `@deepseek-ai/dsh-client-ui-primitives` and `--dsw-*` tokens. Failures are classified by `src/client/panel-error.ts` so stale-host 405 replies (from a host running older code before restart) show a restart hint, and diagnostics stay in a collapsible details block. The page tells the user to restart DSH after a change because Node has already cached the old module. Client strings use the locale dictionaries in `src/client/locales.ts` via the slot `locale` option, and the plugin title and description use `locale/<code>.json`.

## 7. Build and verification

- All handwritten code, configuration and scripts are TypeScript. Scripts live in `tools/*.ts` and run with `vpx tools/<name>.ts`.
- `vp run -r build` builds each package's `lib` output; `lib/` is not committed. `tools/client-bundle.ts` makes `lib/client.js` independent of the checkout path, and `dsh-exec-host`'s daemon entry strips relative-path module headers.
- `vpx tools/verify-patches.ts` always checks artifact `sha256` and invalid `start`/`end` bounds, and checks pairwise overlaps and `conflictsWith`. Because `lib/` is not committed, `vp run verify` runs `vp run -r build` before `verify-patches`. Only when `DSH_INSTALL_DIR` is set and the installed DSH version matches every manifest's `dsh` (and all manifests share one `dsh` version) does it also check baseline `beforeSha256`, range upper bounds and composition of compatible pairs; otherwise it prints a warning and skips those baseline checks.
- Tests in `src/tests/` cover install, restore, baseline mismatch, version mismatch, overlap rejection, install directory resolution and HTTP routes with synthetic fixtures; `tests/` covers generated list consistency, release metadata mapping and deterministic bundle helpers. Package tests cover their own source behavior and build artifacts.
- Run `vp run verify` for the full pre-commit gate. See [Contributing](../CONTRIBUTING.md#verification) for the ordered steps.

## 8. Release model

Every package under `packages/` and the workspace root share one semver version. `vp run release` invokes bumpp: it updates the root `package.json` and every package manifest, runs `execute` (`vp run -r build`, `vpx tools/sync-patch-hashes.ts` to refresh artifact sha256 values such as `daemon.js` after version changes, then `vp run verify`), commits the manifests, updated `patch.json` files and `src/patch-list.generated.ts`, creates the `v<version>` tag, and pushes. A pushed `v<version>` tag runs `release.yml`: it verifies, publishes every package to npm with trusted publishing (OIDC) under the npm dist-tag derived from the version suffix (prerelease suffixes never use `latest`), derives release notes from the previous tag's diff, and creates a GitHub Release. When an official release contains a fix, remove the patch package following the removal steps in [Contributing](../CONTRIBUTING.md#add-or-change-a-patch).
