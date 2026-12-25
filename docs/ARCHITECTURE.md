# DSH Patch Pack architecture

<!-- i18n:switcher -->

English | [简体中文](ARCHITECTURE.zh.md)
<!-- /i18n:switcher -->

This document defines the repository layout, the feature-level file patch contract, same-file conflict rules, the main package control plane and verification. Read it before adding or changing a patch. The reading rules for terminology and decision records are in the [domain reading guide](agents/domain.md).

## 1. Goals and non-goals

Goals:

- Use patch fragments built from the official source to fix the behavior of official package files in the DSH installation directory.
- Keep every patch against the same unmodified official baseline; compose same-file features explicitly or report a conflict.
- Make the main package an ordinary DSH plugin that provides the Install patches button and feature switches, all off by default.
- Let every feature switch turn on or off independently and recompute the current file from the original baseline.

Non-goals:

- Do not replace an official row or change its id, name, config or lifecycle.
- Do not make a patch package a DSH plugin; only the main package is a DSH plugin.
- Do not ship two copies of the code (original plus a patch branch), and do not change the DSH source repository.
- Do not reapply patches automatically on a DSH upgrade.

## 2. Terms

| Term                       | Meaning                                                                                                       |
| -------------------------- | ------------------------------------------------------------------------------------------------------------- |
| DSH installation directory | The directory `$DSH_INSTALL_DIR` points to, holding the `@deepseek-ai/dsh` package and its own `node_modules` |
| Official package           | One package under `$DSH_INSTALL_DIR/node_modules/@deepseek-ai/<package>/`                                     |
| Main package               | The DSH plugin under `packages/dsh-patch-pack/` that provides the Plugins page button and feature switches    |
| Patch package              | A data package under `packages/<upstream>/`, an ordinary npm dependency of the main package, not a DSH plugin |
| Feature                    | A named switch with `PatchFeature`, holding several `PatchEdit` items                                         |
| Patch edit                 | `PatchEdit`, one byte-range replacement against an unmodified file baseline                                   |
| Original baseline          | The bytes and sha256 of an official file before install; every `beforeSha256` of a patch edit must match      |
| Feature state              | The `enabledFeatures` in `$DSH_HOME/dsh-patch-pack/state.json`                                                |

## 3. Why feature edits and one baseline

Every `PatchEdit.beforeSha256` must point at the same unmodified official file. When any feature set is enabled, the installer reads the original baseline and composes the edit ranges into one output file. Do not use one feature's output as another's baseline, or the combination and order of switches decide the result.

Overlapping edits cannot auto-compose. Merge the overlapping change into one feature with hand-written merged source, or declare them mutually exclusive in `conflictsWith`. Never rely on enable order or a priority. Identical range edits with the same `sha256` can collapse into one shared edit.

## 4. Directory layout

```text
.
├── .agents/skills/agent-browser/
├── .github/workflows/            # CI and Release workflows
├── README.md
├── AGENTS.md
├── docs/
│   ├── ARCHITECTURE.md
│   ├── RELEASING.md
│   ├── adr/
│   │   ├── 0001-install-file-replacement.md
│   │   └── 0002-feature-edits-and-main-package.md
│   ├── agents/
│   └── i18n/
├── packages/
│   ├── dsh-patch-pack/             # main package: ordinary DSH plugin + Plugins page config panel
│   │   ├── cordis.patch.yml        # inserts only the main package's own row
│   │   ├── package.json
│   │   ├── src/index.ts
│   │   └── src/client/index.tsx
│   └── <upstream>/                 # data package: an ordinary npm dependency of the main package
│       ├── package.json
│       ├── patch.json
│       ├── upstream.json
│       ├── src/
│       └── tests/
├── playground/
│   ├── README.md
│   └── README.zh.md
├── tools/
│   ├── file-patch.ts               # feature switch controller
│   ├── verify-patches.ts           # baseline, range and conflict checks
│   ├── client-bundle.ts
│   ├── doctor.ts
│   ├── i18n.ts
│   ├── playground.ts
│   └── release.ts
├── package.json
├── pnpm-workspace.yaml
├── pnpm-lock.yaml
├── tsconfig.json
└── vite.config.ts
```

## 5. Feature patch contract patch.json

```ts
/** One byte-range edit against an unmodified official file. */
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
  /** Built file under packages/<upstream>/ holding the replacement text. */
  artifact: string
  /** SHA-256 of the replacement text. */
  sha256: string
}

/** One named switch and its edits. */
export interface PatchFeature {
  id: string
  title?: string
  conflictsWith?: string[]
  edits: PatchEdit[]
}

/** The feature manifest stored at packages/<upstream>/patch.json. */
export interface PatchManifest {
  dsh: string
  features: PatchFeature[]
}
```

Rules:

- All `PatchEdit.beforeSha256` of one `package` + `path` must be equal and equal the current installed original file sha256; `null` means the file did not exist before install.
- Ranges use UTF-8 byte offsets in `[start, end)` and must not be inverted or out of bounds. Disjoint edits compose into one file.
- Overlapping ranges must not auto-compose; merge them into one feature or declare mutual exclusion in `conflictsWith`.
- Identical range edits with the same `sha256` are one shared edit and may collapse.
- `sha256` must equal the byte hash of `packages/<upstream>/<artifact>`; `dsh` must be an exact version.
- A feature id is unique across the repository.

## 6. Same-file multi-patch composition

Multiple features on one file are composed by `composeEdits(base, edits)` in ascending range order. Disjoint ranges replace in order; overlapping edits that differ are a conflict and write nothing. A combination declared in `conflictsWith` is refused at enable time and the UI disables it.

The repository's patch packages currently have one feature each, with whole-file edits (`start: 0`, `end: file length`). New features must split into minimal byte ranges on the same baseline; do not carry whole-file coverage into multi-feature cases.

## 7. Main package control plane contract

The main package `@dsh-patch-pack/main` is the only DSH plugin: its `cordis.patch.yml` only `insert`s its own row and overrides no official row. Its `dsh.client` registers a custom config panel in the `plugins.bundle.config` slot:

- **Install patches** button: preflight the DSH version and every original baseline hash from `patch.json`, back up baselines, write `$DSH_HOME/dsh-patch-pack/state.json`; it does not change official files.
- **Feature switches**: list every `PatchFeature` title, all off by default. Turning one on calls `enableFeature(id)`, off calls `disableFeature(id)`; the state records only `enabledFeatures`.
- Every switch recomputes the affected file from the backed-up original baseline and writes atomically, returning `restart-required` and "effective after restart". Node's ESM module cache is already loaded, so it cannot hot-change.
- Patch packages are ordinary npm dependencies of the main package; the main package reads `patch.json` with `createRequire(import.meta.url).resolve(...)`. Patch packages have no `dsh.bundle` and do not go through the Plugins page.
- All switches are off after install. An off state must equal the baseline byte for byte, with no rebuilt side path.

## 8. Install state and switching

- `$DSH_HOME/dsh-patch-pack/state.json` stores only `enabledFeatures: string[]`.
- `$DSH_HOME/dsh-patch-pack/baseline/<package>/<path>` keeps the original bytes from before the first change.
- `enableFeature(id)`: check `conflictsWith`, DSH version and every `beforeSha256`; recompute the target file from the baseline plus all enabled feature edits and write atomically.
- `disableFeature(id)`: remove the id from `enabledFeatures`, recompute from the baseline plus the remaining features and write; write the original baseline when no feature is active.
- Do not store one "current afterSha256" per file. It is only the result of one switch set, not the state.

## 9. Build and verification

- All handwritten code, configuration and scripts are TypeScript; scripts live in `tools/*.ts` and run with `vpx tools/<name>.ts`.
- `vp run -r build` generates each package's `lib/` output; `lib/` is not committed.
- Manual verification uses the web profile playground in `playground/README.md`; it covers web page behavior only and cannot verify Electron-dependent Desktop patches.
- `vpx tools/verify-patches.ts` checks: all edit `beforeSha256` agree, `start/end` in bounds, artifact hashes correct, pairwise interval conflicts declared in `conflictsWith`, compatible pairs really compose via `composeEdits`.
- Behaviour tests cover: enable one feature, disable back to baseline, hash mismatch writes nothing, version mismatch writes nothing, two features on different ranges compose, overlapping ranges are rejected.
- `vp check`, `vpx tools/i18n.ts verify`, `vp run -r test`, `vp run -r build` all pass.

## 10. Adding a feature

1. Find the official package and original file, confirm `beforeSha256`.
2. Add a feature and minimal byte-range edits to `features` in the matching `packages/<upstream>/patch.json`.
3. If ranges overlap another feature, merge into one feature first or add `conflictsWith`.
4. Run `vpx tools/verify-patches.ts` and all repository checks.
5. On a temporary installation copy verify enable -> behavior -> disable -> original baseline.
6. Update README and docs.

## 11. Verification checklist

- `vp check` passes.
- `vpx tools/i18n.ts verify` passes.
- `vp run -r test` passes.
- `vp run -r build` passes.
- `vpx tools/verify-patches.ts` reports no conflict errors.
- `vpx tools/doctor.ts` reports the DSH version and feature list.
- A temporary installation directory round-trips enable/disable to the baseline.
- No `lib/`, `node_modules/`, local profile or temporary files are committed.

## 12. References

- Vite+ documentation: <https://viteplus.dev/guide/>
- DSH plugin development documentation: `docs/user/develop/basic/` and `docs/user/develop/framework/` in the current DSH installation.
- DSH installation directory: `$DSH_INSTALL_DIR`; see `vpx tools/doctor.ts`.
