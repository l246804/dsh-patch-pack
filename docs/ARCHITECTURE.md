# DSH Patch Pack architecture

<!-- i18n:switcher -->

English | [简体中文](ARCHITECTURE.zh.md)
<!-- /i18n:switcher -->

This document defines the repository layout, patch package contract, default-off semantics, variant model, upstream synchronization workflow, and verification process. Read it before adding or changing a patch package. The reading rules for terminology and decision records are in the [domain reading guide](agents/domain.md).

## 1. Goals and non-goals

Goals:

- Fix issues with concentrated community feedback, or add small experience improvements, using the TypeScript source of official DSH built-in plugins.
- Let every patch package install, toggle, and upgrade independently.
- Keep patches off by default after a patch package is installed. No fix runs until enabled.
- Let one patch package offer multiple optimization approaches instead of creating competing packages.
- Keep the upstream version of every patch traceable and make resynchronization cheap.

Non-goals:

- Replace official plugins or rewrite their full feature set.
- Write into the DSH installation directory or monkey-patch official modules at runtime.
- Publish under the `@deepseek-ai` namespace or imitate an official release.
- Require users to run build scripts when installing a patch package.
- Ship an all-in-one bundle in the first phase. Such a bundle would disable many official rows during installation and break opt-in composition.

## 2. Why a monorepo

A DSH bundle is an installable npm package. Package identity, version, dependencies, `engines.dsh`, `dsh.bundle.patch`, `dsh.client`, and resources all live on one package manifest. Multiple official plugins need separate install and toggle boundaries, so they need separate packages.

One package cannot provide multiple bundle identities. Putting every patch into one package yields one bundle, one dependency range, and one all-or-nothing activation. It also entangles variants and upstream versions.

The repository therefore uses a pnpm monorepo managed by Vite+:

| Concern                                                | Owned by                                              |
| ------------------------------------------------------ | ----------------------------------------------------- |
| Patch package identity, dependencies, patch, resources | `packages/<upstream>/package.json` and that directory |
| Shared versions                                        | The catalog in the root `pnpm-workspace.yaml`         |
| Formatting, lint, and type checking                    | The root `vite.config.ts` and `tsconfig.json`         |
| Packaging configuration                                | The `pack` block in each package's `vite.config.ts`   |
| Batch tasks                                            | `vp run -r <task>`                                    |
| One-off scripts                                        | `tools/*.ts`, run with `vpx`                          |

The workspace contains only `packages/*` and future `tools/*` packages. It has no frontend application directory. The root `package.json`, `pnpm-workspace.yaml`, `vite.config.ts`, and `tsconfig.json` follow the `vp create vite:monorepo` template, with the sample application and Cloudflare lint preset removed in favor of Vite+'s built-in lint and type-check rules.

## 3. Terms

| Term            | Meaning                                                                                                              |
| --------------- | -------------------------------------------------------------------------------------------------------------------- |
| Official plugin | A package under `@deepseek-ai/dsh-*`, for example `@deepseek-ai/dsh-timeline`                                        |
| Official row    | The profile composition entry that loads an official plugin, for example `id: timeline-experimental`                 |
| Patch package   | A bundle under `packages/<upstream>/` in this repository, for example `@dsh-patch-pack/dsh-timeline`                 |
| Patch row       | The composition entry inserted by a patch package, for example `id: patch-timeline-experimental`                     |
| Variant         | An alternative optimization implementation inside one patch package, selected by the `variant` config field          |
| Upstream record | `upstream.json` inside a package, recording the synced upstream version, DSH version, replaced rows, and file hashes |

## 4. Modules and dependencies

The repository currently contains root configuration files, `tools/doctor.ts`, `tools/i18n.ts`, `tools/client-bundle.ts`, documentation, and patch packages under `packages/dsh-exec-host/`, `packages/dsh-client-ui-workspace/`, and `packages/dsh-client-ui-sidebar-files/`. The table below defines each module's boundary.

| Module                                                                                        | Owns                                                                                                                                                                    | Depends on                                                                                                                                         | Does not own                                                               |
| --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Root configuration (`package.json`, `pnpm-workspace.yaml`, `vite.config.ts`, `tsconfig.json`) | Workspace membership, shared version catalog, lint/fmt/task rules, root TypeScript configuration                                                                        | Pinned Node.js 24.22.3 and the Vite+ toolchain                                                                                                     | Implementation or build entry of any one package                           |
| Patch package at `packages/<upstream>/`                                                       | One official plugin's patch implementation, `cordis.patch.yml`, variants, tests, upstream record, locale files, icon, and detail documents                              | `@deepseek-ai/*` peers supplied by the DSH runtime, packages such as `@deepseek-ai/schemastery`, and the root toolchain for development and builds | Implementations of other patch packages or changes to the DSH installation |
| Scripts under `tools/`                                                                        | Repository-level check, maintenance, and build tools: `doctor.ts`, `i18n.ts`, and `client-bundle.ts`; planned additions cover upstream sync and package contract checks | Root manifests, `packages/`, and `$DSH_INSTALL_DIR`                                                                                                | Plugin runtime logic or shared state                                       |
| `docs/`, `AGENTS.md`, and `README.md`                                                         | Architecture guide, domain reading guide, internationalization rules, collaboration rules, and usage docs                                                               | No runtime dependencies                                                                                                                            | The only description of implementation details                             |

The current entry points are `vpx tools/doctor.ts` and `vpx tools/i18n.ts`, plus the shared client build adapter `tools/client-bundle.ts` imported by UI patch package build configs. The first reads the root `package.json`, `packages/*/package.json`, and `$DSH_INSTALL_DIR/package.json`, and only prints a report. The second checks localized documents, generated language switchers, links, and translation records; see the [internationalization rules](i18n/README.md). `client-bundle.ts` wraps a CJS browser bundle in the `window.__ModuleLoader__.load` DSH Client module format and moves emitted CSS into the deferred stylesheet metadata. The runtime entry point of a patch package is loaded by the DSH loader from `src/index.ts` according to `cordis.patch.yml`, and points to `lib/index.js` after the build.

Dependency graph:

```mermaid
flowchart TD
  subgraph repo["dsh-patch-pack repository"]
    root["Root configuration<br/>package.json · pnpm-workspace.yaml · vite.config.ts · tsconfig.json"]
    pkg["Patch packages under packages/"]
    tools["tools/*.ts (vpx scripts)"]
    docs["docs/ · AGENTS.md · README.md"]
  end
  dsh["DSH installation<br/>$DSH_INSTALL_DIR"]
  profile["DSH profile<br/>package.json · cordis.patch.yml"]

  root -->|workspace, lint/fmt, pack, test toolchain| pkg
  root -->|TypeScript and task environment| tools
  tools -->|read manifests, versions, official source| dsh
  tools -->|read package state| pkg
  pkg -->|peerDependencies resolved by the runtime| dsh
  pkg -->|bundle patch joins profile composition| profile
  docs -.constraints.-> root
  docs -.constraints.-> pkg
```

There are two data flows.

- Development: upstream source is synchronized from `$DSH_INSTALL_DIR/node_modules/@deepseek-ai/<package>/` into `packages/<upstream>/`, validated by `vp check`, `vpx tools/i18n.ts verify`, `vp run -r test`, and `vp run -r build`, and built into `lib/`.
- Runtime: built artifacts are installed into a DSH profile, the bundle's `cordis.patch.yml` joins profile composition, and the Plugins page controls whether the patch row or the official row is enabled.

Boundary rules:

- Patch packages do not import each other's implementation. Extract shared code into a workspace package only after a second consumer exists, then add the dependency edge here.
- `tools/` may read patch package files; patch packages do not import `tools/`.
- Only the root configuration defines shared toolchain and versions. A package's `vite.config.ts` describes only that package's `pack` configuration.

## 5. Why disable the official row and insert a patch row

The DSH loader patch rules impose two hard constraints:

1. When a patch overrides a row by `id`, the `name` field only validates the target row's plugin name. It cannot rename the row. A mismatched name causes the patch to be skipped.
2. Bundle layers apply in `dsh.profile.bundles` order, followed by the profile's `cordis.patch.yml`, the home patch, and `--patch` overlays. Later layers override rows; `config` is replaced wholesale, not deep-merged.

A patch package therefore cannot rename an official row to its own package name. The supported replacement pattern is:

- Override the official row by `id` and disable it.
- Insert the patch's own row, pointing to this repository's package, and disable it by default.

Standard patch template:

```yaml
# Disable the replaced official row. The name field is an assertion, so an upstream rename does not disable the wrong target.
- id: <official-row-id>
  name: <official-package-name>
  disabled: true

# Insert the patch row, off by default.
- insert:
    - id: patch-<official-row-id>
      name: '@dsh-patch-pack/<upstream-name>'
      disabled: true
```

Constraints:

- Every inserted row must explicitly set `disabled: true`. Do not omit the field and do not set it to `false`.
- Each patch package replaces one set of disjoint official rows. Two patch packages must not replace the same official row.
- Write the `name` assertion when overriding an official row. When the official row is absent, the loader logs a warning and skips that override while the inserted row still applies.
- When one official plugin maps to multiple official rows, list every mapping in the `rows` array of `upstream.json`.
- When one wire protocol spans several official packages, one patch package may replace the coupled rows together and record every bundled source package under `additionalUpstreams`; the primary `package` field and directory name still identify the patch package.

## 6. Default-off semantics and operation paths

After a patch package is installed, meaning its bundle is added to `dsh.profile.bundles`:

| Row          | State                                             | Result                                       |
| ------------ | ------------------------------------------------- | -------------------------------------------- |
| Official row | Overridden to `disabled: true` by the patch layer | The official implementation does not run     |
| Patch row    | Inserted with `disabled: true`                    | The fixed implementation does not run either |

Installation therefore leaves the feature off by default and prevents both implementations from running together. Enabling the patch row starts the fixed implementation.

Operation paths:

- **Enable the fixed version**: turn on the patch row in the Plugins page. The plugin manager writes the override into the profile's `cordis.patch.yml`.
- **Turn off the feature**: turn off the patch row. The official row remains disabled by the patch layer, so the feature stays off.
- **Switch back to the official version**: turn off or uninstall the patch package. The patch layer disappears and the official row returns to its original state. You can also enable the official row in the Plugins page; the profile layer overrides the patch layer's disable.
- **Use the official version directly**: do not enable the official row while the patch row is on. Both implementations would register services and tools at the same time.

Configuration migration:

- The patch row has a new `id`, so the official row's `config` does not migrate automatically.
- To keep existing configuration, copy the official row's config block from the profile's `cordis.patch.yml` under `id: patch-<official-row-id>`.
- An override replaces `config` wholesale. Restate every field the row needs.
- The patch package's `Config` must keep the official plugin's original fields and defaults. Add only patch-specific fields such as the variant selector.

## 7. Repository layout

```text
.
├── README.md
├── AGENTS.md
├── docs/
│   ├── ARCHITECTURE.md            # Architecture guide and project contract
│   ├── agents/
│   │   └── domain.md              # Domain reading guide
│   └── i18n/
│       ├── README.md              # Internationalization rules
│       ├── languages.json         # Locale catalog
│       └── terminology.md         # Preferred terms
├── packages/
│   └── <upstream>/
│       ├── package.json          # Package identity, dsh.bundle / dsh.client, dependencies, build scripts
│       ├── cordis.patch.yml      # Disable official rows and insert default-off patch rows
│       ├── vite.config.ts        # vp pack configuration for this package
│       ├── tsconfig.json         # Optional; extends the root config when lib/jsx settings differ
│       ├── upstream.json         # Upstream version, DSH version, row mapping, file hashes
│       ├── README.md             # Source issue, variants, config examples, known limits
│       ├── LICENSE               # Upstream license copy and attribution
│       ├── icon.svg              # Plugin icon
│       ├── locale/               # Display metadata for each configured locale
│       ├── docs/
│       │   └── DETAIL.md         # Optional; plugin detail document
│       └── src/
│           ├── index.ts          # Cordis plugin entry
│           ├── config.ts         # Config schema and types
│           ├── variants/         # Alternative optimization implementations
│           └── client/           # Browser-side code for UI plugins only
├── tools/
│   ├── client-bundle.ts          # Shared DSH Client module build adapter
│   ├── doctor.ts                 # Script run with vpx
│   └── i18n.ts                   # Documentation localization and switcher tool
├── package.json
├── pnpm-workspace.yaml
├── pnpm-lock.yaml
├── tsconfig.json
└── vite.config.ts
```

Localized variants of a document sit beside the default file as `<name>.<code>.md`, with a `<name>.i18n.yaml` translation record. Build output under `lib/` is not committed to git and is generated by `vp run -r build`. Publishing includes it through the `files` whitelist.

## 8. Patch package contract

### 8.1 Naming

- Package name: `@dsh-patch-pack/<upstream>`, where `<upstream>` is the official package name without the `@deepseek-ai/` prefix. For example, `@deepseek-ai/dsh-timeline` maps to `@dsh-patch-pack/dsh-timeline`.
- Directory: `packages/<upstream>/`.
- Patch row id: `patch-<official-row-id>`. For example, official row `timeline-experimental` maps to `patch-timeline-experimental`.
- Variant config field: `variant` by default. When the upstream `Config` already uses that name, use `patchVariant` and document it in the package README.

### 8.2 manifest

`package.json` contains at least:

```json
{
  "name": "@dsh-patch-pack/dsh-timeline",
  "version": "0.1.0",
  "description": "Community patch for @deepseek-ai/dsh-timeline",
  "type": "module",
  "main": "lib/index.js",
  "types": "lib/index.d.ts",
  "exports": {
    ".": {
      "types": "./lib/index.d.ts",
      "default": "./lib/index.js"
    },
    "./cordis.patch.yml": "./cordis.patch.yml",
    "./locale/*.json": "./locale/*.json",
    "./icon": "./icon.svg",
    "./package.json": "./package.json"
  },
  "icon": "./icon.svg",
  "dsh": {
    "bundle": {
      "patch": "./cordis.patch.yml"
    }
  },
  "engines": {
    "dsh": "0.4.0-alpha.1"
  },
  "peerDependencies": {
    "@deepseek-ai/cordis": "~4.2.2-alpha.3",
    "@deepseek-ai/dsh-tools": "0.4.0-alpha.1"
  },
  "devDependencies": {
    "@deepseek-ai/cordis": "~4.2.2-alpha.3",
    "@deepseek-ai/dsh-tools": "0.4.0-alpha.1"
  },
  "files": ["lib", "src", "cordis.patch.yml", "locale", "docs", "icon.svg", "upstream.json", "README*.md", "LICENSE"]
}
```

Additional rules:

- Set `engines.dsh` to the DSH version or narrow range that the package was synchronized and verified against. DSH refuses to load a bundle whose range the running version does not satisfy.
- List `@deepseek-ai/*` packages whose instances must be shared with the host under both `peerDependencies` and `devDependencies`, using the upstream package's versions. Declare only packages the fork actually imports; never declare the replaced official package itself as a peer. Put independently versioned third-party dependencies and DSH utility packages that do not need shared instances under `dependencies`.
- UI plugins also declare `dsh.client` (`platform: "web"`, `inject`, `external`, and related fields) and export `./client`. Keep `dsh.client.inject` aligned with upstream.
- Provide `locale/<code>.json` display metadata for every locale in `docs/i18n/languages.json`, including `meta.title`, `meta.description`, and optional `meta.detail` pointing to the locale's detail document. Titles and descriptions must state that this is a community patch, not an official release. Follow the [internationalization rules](i18n/README.md) for metadata, localized READMEs, and tool descriptions.
- Export `./locale/*.json`, `./icon`, and `./package.json` so Plugin Manager can read titles, descriptions, and icons without activating the plugin.
- Keep the upstream `LICENSE` and state the upstream package, synced version, and change summary in the package README.

### 8.3 `upstream.json`

Every patch package must include an upstream record with this shape:

```ts
/** One replaced official row. */
export interface UpstreamRow {
  /** Official row id, for example timeline-experimental. */
  id: string
  /** Package name referenced by the official row, for example @deepseek-ai/dsh-timeline. */
  name: string
  /** Subpath export of the official row, when present. */
  subpath?: string
}

/** One additional official package whose source is bundled into the patch package. */
export interface UpstreamComponent {
  /** Official package name. */
  package: string
  /** Official package version at synchronization time. */
  version: string
  /** Upstream license identifier. */
  license: string
  /** Local package directory holding copies of the component's source. */
  localRoot: string
  /** Map from upstream source-relative paths to sha256 digests. */
  files: Record<string, string>
}

/** Upstream source record of a patch package. */
export interface UpstreamRecord {
  /** Official package name. */
  package: string
  /** Official package version at synchronization time. */
  version: string
  /** DSH version at synchronization time. */
  dsh: string
  /** Upstream license identifier. */
  license: string
  /** Replaced official rows. */
  rows: UpstreamRow[]
  /** Synchronization time as an ISO 8601 date. */
  syncedAt: string
  /** Map from upstream source-relative paths to sha256 digests, used to detect upstream changes. */
  files: Record<string, string>
  /** Additional upstream packages bundled into this patch package. */
  additionalUpstreams?: UpstreamComponent[]
}
```

`upstream.json` is the input to synchronization tooling and the single source for answering which official version a patch is based on.

### 8.4 Localization resources

- Package README files follow the localized-document rules in the [internationalization rules](i18n/README.md). The default file is `README.md`, other locales add `.<code>`, and each locale set carries a `README.i18n.yaml` record.
- Provide `locale/<code>.json` for every locale in the locale catalog. Each file contains `meta.title`, `meta.description`, and when the package uses a detail page, `meta.detail` pointing to that locale's `docs/DETAIL` document.
- Detail documents are selected by the active UI locale through `meta.detail`. They do not carry an in-document language switcher, but every locale file must exist, keep the same structure, and stay aligned in content.
- Client UI strings use the DSH client locale service. Copy shown to users belongs in locale resources or localized documents, not hardcoded in components.
- Model-facing tool names, tool descriptions, parameter descriptions, and prompts are part of the model interface. Keep one canonical source version for the model interface and do not duplicate them across `locale/*.json`. Explain them in the localized plugin documentation instead.
- Include every localized README, detail document, and image in the package `files` whitelist, and verify their display in every configured UI locale.

## 9. Variant design

When one feature has multiple optimization approaches, variants live inside one patch package and are selected by configuration. Do not split them into multiple packages and do not maintain a separate variants collection outside the package.

Reasons:

- Variants share one official row mapping, so multiple packages do not compete for the same official row.
- Variants share dependencies, resources, test fixtures, and build output, so an upstream update only synchronizes once.
- Only one variant is active at a time, and the configuration model can express that exclusivity.

Recommended structure:

```ts
// src/variants/index.ts
import { fastVariant } from './fast.ts'
import { safeVariant } from './safe.ts'

export const variants = {
  safe: safeVariant,
  fast: fastVariant,
} as const

export type VariantId = keyof typeof variants
```

```ts
// src/config.ts
import Schema from '@deepseek-ai/schemastery'
import { variants, type VariantId } from './variants/index.ts'

const variantIds = Object.keys(variants) as VariantId[]

export const Config = Schema.object({
  // Keep upstream fields unchanged.
  variant: Schema.union(variantIds).default('safe'),
})
```

Rules:

- Variants replace only decision points. Plugin wiring, state management, event registration, and UI structure stay in one copy; do not duplicate the whole `apply`.
- The `variants` registry is the single source of variant ids. Derive the Config schema, types, and docs from it instead of keeping a second list.
- Every variant needs behavioral tests that check observable plugin outcomes rather than internal function names.
- The default variant must be the one closest to upstream behavior and lowest in risk.
- Split a package only when upstream major versions differ, official row mappings differ, or two approaches must run at the same time. Ordinary optimization differences are not a reason to split.
- When a variant needs exclusive config fields, design the config as a discriminated union where `variant` selects the remaining fields. Reject invalid combinations in the schema or at the entry point.

## 10. Upstream synchronization and change discipline

### 10.1 Sources

An official package's `src/`, `locale/`, `docs/`, `icon.svg`, and `cordis.patch.yml` live under `node_modules/@deepseek-ai/<package>/` in the DSH installation directory. Synchronize from the running DSH installation referenced by `$DSH_INSTALL_DIR`, not from remembered APIs or an unrelated checkout.

The authoring environment currently targets DSH `0.4.0-alpha.1`, located in the `@deepseek-ai/dsh` installation directory. Run `vpx tools/doctor.ts` to print the exact path.

### 10.2 Change discipline

- Keep upstream file structure, names, and exports whenever possible. Keep patch changes in small hunks so upstream upgrades are easy to diff.
- Put new logic in clearly named patch modules such as `src/variants/` or `src/patch/`. Touch upstream files only for necessary wiring and minimal edits.
- After changing upstream source files, describe the behavior change and the related community issue link in the package README's "Differences from upstream" section.
- Do not refactor unrelated code, upgrade upstream dependencies, or change code style. Synchronization tooling must be able to show local differences directly.
- When synchronizing to a new upstream version, update `upstream.json`, `engines.dsh`, the `@deepseek-ai/*` peer and dev versions, and the upstream `LICENSE`, then rerun the tests.

### 10.3 Sync tooling

The plan is to add `sync-upstream.ts` under `tools/`, invoked as `vpx tools/sync-upstream.ts --package <name>`:

1. Locate the official package under `$DSH_INSTALL_DIR` and read its version.
2. Hash upstream files and compare them with `upstream.json`, listing added, removed, and modified files.
3. Write the new upstream files to a temporary directory, diff them against the patch package, and report local changes that need to be reapplied.
4. Wait for human confirmation before updating `upstream.json`. Never overwrite local patches automatically.

Until the tool exists, synchronize manually following sections 10.1 and 10.2, and record differences with `diff -ru`.

## 11. TypeScript and script conventions

- Hand-written source, configuration, and scripts use TypeScript. The repository does not commit hand-written `.js`, `.mjs`, or `.cjs` source files.
- Relative imports include the `.ts` extension. The root `tsconfig.json` enables `allowImportingTsExtensions`, `module: nodenext`, and `strict`.
- When a package needs different `lib`, `jsx`, or `types` settings, add a package `tsconfig.json` that extends the root configuration instead of changing the root for one package.
- Parse external input (configuration, environment variables, file content, RPC data) into typed models at the boundary. Do not bypass validation with `as any`.
- Declare plugin configuration with `@deepseek-ai/schemastery` schemas and derive or align types with them. Do not keep a separate parallel validator.
- Express mutually exclusive states and variants with discriminated unions, registries, or maps instead of multiple booleans that must stay in sync.
- Put scripts in `tools/*.ts` and run them with `vpx tools/<name>.ts`. Register frequently used scripts in the root `vite.config.ts` `run.tasks` with `cache: false` so they can read `DSH_*` environment variables.
- Add `@types/node` to the root `package.json` `devDependencies` for Node API types, using the catalog version.
- Pin the Node.js runtime baseline with `devEngines.runtime` in the root `package.json` and align it with the DSH Node 24 baseline (`^24.22.3`, pinned here to `24.22.3`). Do not add a root `engines.node` field. Keep `runtimeOnFail: ignore` and `pmOnFail: ignore` in `pnpm-workspace.yaml` so pnpm does not manage a second runtime.
- When synchronized DSH dependencies fall inside pnpm's default 24-hour `minimumReleaseAge` window, exempt only their exact package versions under `minimumReleaseAgeExclude` in `pnpm-workspace.yaml`; do not exempt every release of a package.
- Use `vp check` as the single entry point for formatting, lint, and type checking. Put rules in the root `vite.config.ts`.
- Documentation and plugin copy follow the [internationalization rules](i18n/README.md). Do not hardcode the locale set, count, or language names in prose. Use the generated language switcher and locale metadata.

## 12. Build, test, and distribution

### 12.1 Build

Each patch package configures `pack` in its own `vite.config.ts`:

```ts
import { defineConfig } from 'vite-plus'

export default defineConfig({
  pack: {
    entry: ['src/index.ts'],
    format: ['esm'],
    outDir: 'lib',
    dts: true,
    sourcemap: true,
    fixedExtension: false,
  },
})
```

- `vp run -r build` runs each package's `build` script (`vp pack`) and writes output to `lib/`.
- Host entries stay ESM. Keep `@deepseek-ai/*` dependencies external so the DSH runtime supplies shared instances.
- Do not commit `lib/`. Build before publishing so the npm publish or `pnpm pack` artifact includes `lib/`.
- Client UI plugins also emit a DSH Client module at `lib/client.js`. Its top level is `window.__ModuleLoader__.load({ id, factory, ... })`, baseline browser modules stay external as `require` calls, and React and host client modules are not bundled. `tools/client-bundle.ts` provides the shared `dshClientBundle()` adapter used by UI package configs: it wraps the CJS bundle, injects compiled CSS into `meta()`, and leaves emitted stylesheets out of `lib/`.

### 12.2 Test

- Use the Vitest bundled with Vite+: `vp test`.
- Each package's `test` script runs `vp test run`. Use `vp run -r test` from the root to run all packages.
- Prefer official test kits such as each package's `*-testkit` to construct Agent, Session, or tool execution environments.
- Test behavior: tool results, event order, UI output, or config validation that users observe after enabling the patch. Do not assert only that internal functions were called.
- Cover at least one representative path for every variant. Default-off behavior and official row suppression are contract rules enforced by the package contract checker and manual installation checks.

### 12.3 Distribution

- **Local development**: after `vp run -r build`, add the `packages/<name>` directory through Add plugin in the Plugins page, or run `dsh plugin --profile <test> add ./packages/<name>`.
- **npm distribution**: publish the built package so users can install `@dsh-patch-pack/<name>` directly.
- **Tarball distribution**: run `pnpm pack` and add the tarball in the Plugins page.
- Do not make Git source installs the default distribution path. DSH documentation notes that Git installs fetch source, so TypeScript packages need a `prepare` script and the user must allow build scripts. Do not direct users to Git installs unless the package commits built artifacts or ships a self-contained `prepare` script.

## 13. Adding a patch package

1. Pick the issue: concentrated community feedback, reproducible, controlled scope, and reversible through the toggle.
2. Find the official package and official rows: read `package.json`, `src/`, and `cordis.patch.yml` under `$DSH_INSTALL_DIR/node_modules/@deepseek-ai/<package>/`, and confirm the `id` and `name` of every replaced row.
3. Create `packages/<upstream>/`, copy upstream source, resources, and `LICENSE`, and write `upstream.json`.
4. Rewrite `package.json`: repository package name, `engines.dsh`, `dsh.bundle.patch`, peer and dev dependencies, `files`, locale files, and icon exports.
5. Write `cordis.patch.yml`: disable official rows and insert patch rows with `disabled: true`.
6. Implement the fix. When multiple optimization approaches exist, create the `variants` registry and add the variant field to `Config`.
7. Write tests and localized package READMEs covering the source issue, variants, config examples, upstream differences, and known limits. Provide metadata for every locale in the locale catalog.
8. Run `vp check`, `vpx tools/i18n.ts verify`, `vp run -r test`, and `vp run -r build`.
9. Install into a test profile and verify:
   - The patch row is off by default after installation, and the official row is disabled by the patch layer.
   - Enabling the patch row activates the fixed behavior.
   - Disabling the bundle or uninstalling restores the official row.
   - Config, icon, title, and detail page render correctly in every configured locale.
10. Keep commits small and single-purpose. Separate patch package changes from tooling changes.

## 14. Verification checklist

Complete at least the following before committing:

- `vp check` passes.
- `vpx tools/i18n.ts verify` passes, with complete localized document sets and records for every configured locale.
- `vp run -r test` passes.
- `vp run -r build` passes and `lib/` output is complete.
- `vpx tools/doctor.ts` identifies the current DSH version and package list.
- A new patch package is actually installed in a test profile and verified for default-off, enable, and fallback paths.
- No `lib/`, `node_modules/`, local profile, or temporary files are committed.

## 15. Planned work

- `tools/sync-upstream.ts`: upstream synchronization and difference reporting.
- `tools/verify-packages.ts`: checks package names, `upstream.json`, default-off rows, duplicate replacements, and locale resource completeness.
- npm scope, release process, and GitHub Release artifacts.
- First batch of patch packages selected by community demand.

## 16. References

- Vite+ documentation: <https://viteplus.dev/guide/>
- Vite+ monorepo guide: <https://viteplus.dev/guide/monorepo>
- DSH plugin development docs: `docs/user/develop/basic/` and `docs/user/develop/framework/` under the current DSH installation directory.
- DSH bundle patch rules: source and docs of `@deepseek-ai/cordis-plugin-include` and `@deepseek-ai/dsh-app-boot` under the current DSH installation directory.
