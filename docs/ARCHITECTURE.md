# DSH Patch Pack architecture

<!-- i18n:switcher -->

English | [简体中文](ARCHITECTURE.zh.md)
<!-- /i18n:switcher -->

This document defines the package roles, the row override contract, the plugin list, and the plugin-manager-based install model. Read it before you change a boundary or the contract.

## 1. Roles

- The main package `dsh-patch-pack` at the repository root is a DSH bundle. Its `package.json` declares `dsh.bundle.patch: "./cordis.patch.yml"` and `dsh.client`; its `cordis.patch.yml` only inserts its own row (`id: dsh-patch-pack`, `name: dsh-patch-pack`) and disables no official row. Its client registers the Plugin list panel in the official plugin detail page slot `plugins.bundle.config` with the key `dsh-patch-pack`, and renders it when `view === 'page'`.
- Every package under `packages/<name>` is a standalone DSH bundle plugin package named `@dsh-patch-pack/<name>`. It declares `dsh.bundle.patch` pointing at its own `cordis.patch.yml` and `engines.dsh`. A client package also declares `dsh.client`; the pure Host package `dsh-exec-host` has no `dsh.client`.
- The main package does not depend on the bundle packages: a user downloads only the bundle they install from the plugin list. All packages share one version and are released together.

## 2. Terms

| Term               | Meaning                                                                                                               |
| ------------------ | --------------------------------------------------------------------------------------------------------------------- |
| Replacement bundle | A standalone DSH bundle package under `packages/<name>` that disables an official Loader row and inserts its own row. |
| Row override       | Disabling an official Loader entry by id and inserting a replacement entry in a bundle `cordis.patch.yml`.            |
| Bundle patch       | The `cordis.patch.yml` file a DSH bundle declares through `dsh.bundle.patch` to adjust Loader entries.                |
| Plugin list        | The panel on the main bundle's detail page that manages replacement bundles through `pluginManager`.                  |

## 3. Bundle package contract

- Every bundle package's `package.json` declares `dsh.bundle.patch` pointing at `./cordis.patch.yml`, `engines.dsh` for the supported DSH version, and a `files` list that includes `lib`, `cordis.patch.yml`, `locale` and `icon.svg`. `files` and `exports` must not include `patch.json` or `upstream.json`.
- A client bundle also declares `dsh.client` with `platform: "web"` and the same `inject` package names as the official package it replaces, plus an `exports["./client"]` entry. Its client module registration id (`dshClientBundle({ id: ... })`) must equal the package `name`; do not reuse the official package name, or a leftover row conflicts or registers twice.
- Localized title and description live in `locale/<code>.json` under `meta.title` and `meta.description`, and `icon.svg` supplies the icon. The plugin list falls back to the bundled entry in `src/catalog.ts` and prefers `BundleInfo.meta` when the bundle is installed.
- `src/` is a full source copy of the matching official `@deepseek-ai/*` package with this bundle's changes applied. UI customizations live in `src/client/features/`. Keep the upstream MIT `LICENSE` and attribution; never publish under the `@deepseek-ai` scope. `upstream.json` records the upstream source version and file hashes for maintenance only: it is not published in `files` or `exports` and does not participate at runtime.

## 4. Row overrides

A child bundle declares its override in `cordis.patch.yml` and lists an explicit mapping in `package.json` under `dsh.patchPack.overrides`:

```yaml
- id: <official-row-id>
  disabled: true

- insert:
    - id: patch-pack-<name>
      name: '<package name or subpath entry>'
```

The main package Host entry (`OverrideRuntime` in `src/index.ts` and `src/host-runtime.ts`) runs whenever `profileContext` is present and applies uniformly to every enabled replacement package in `CATALOG`, with no hardcoded row ids:

- Mapping resolution: prefers `dsh.patchPack.overrides` in the child `package.json` (`[{ target, row }]`); when absent, derives pairs from the child `cordis.patch.yml` by pairing non-`insert` `disabled: true` non-own rows with inserted own rows in declaration order. `src/overrides.ts` holds the pure functions and is unit-tested.
- Managed disable block: the main package writes `disabled: true` for each overridden official row between marker comments at the end of the profile `cordis.patch.yml` (`# >>> dsh-patch-pack managed replacements ...`) and removes them on disable. The profile `cordis.patch.yml` applies after every bundle patch, so official rows stay disabled regardless of `dsh.profile.bundles` order (even if an official bundle such as `client-ui-exec-host` is appended after the replacement). Editing leaves user lines outside the markers untouched.
- Bidirectional config sync: for every `(target, row)` pair the main package reads disk-layer configs via official `configEditor.configuration()` (never runtime objects mid-reload), listens on `app-boot/config-reload`, `loader/config-update` and `internal/commit` (scheduling on a root `AsyncResource` so HMR nested-transaction guards never trip), and persists changes to the side that did not change by updating the last config item for that id in the profile `cordis.patch.yml` or appending one. Initial pairing merges the official config over the replacement defaults; an empty config never overwrites a non-empty one. Disabling or uninstalling restores the official row with the latest synced config.
- Session system prompt: the main package registers a `systemPrompt` section `dsh-patch-pack:replacements` (`order: 3050`) via `ctx.inject(['systemPrompt'], ...)` that outputs the currently active `official row -> replacement row` mapping and the bidirectional sync rules, telling agents to edit the replacement row config, not to manually re-enable disabled official rows, and that `bundles` ordering needs no adjustment.

Bundle-level rules:

- Never change the `name` of an existing row: Cordis include has a `name mismatch` guard. New row ids use the `patch-pack-` prefix.
- When a target id does not exist in the profile, Cordis only warns and does not fail, so a bundle patch is safe on a profile without that row (for example a profile without `exec-host`).
- A package that declares `dsh.client` may be referenced by only one active inserted row, or `client-modules` reports multiple sources for the same module. A pure Host package such as `dsh-exec-host` may insert several rows with different subpath entries.
- When a replacement row provides the same exclusive `Service` as an official row (such as `execHosts`), its entry (`host-entry.ts`) waits on `internal/service` for the previous provider to unregister before mounting, because Loader `Group.update` disposes replaced rows concurrently with starting new ones.

| Package                                | Official rows disabled              | Inserted rows                                                                                                                                       |
| -------------------------------------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/dsh-client-ui-workspace`     | `ui-workspace`                      | `patch-pack-ui-workspace` → `@dsh-patch-pack/dsh-client-ui-workspace`                                                                               |
| `packages/dsh-client-ui-sidebar-files` | `ui-sidebar-files`                  | `patch-pack-ui-sidebar-files` → `@dsh-patch-pack/dsh-client-ui-sidebar-files`                                                                       |
| `packages/dsh-exec-host`               | `exec-host`, `exec-host-ssh-config` | `patch-pack-exec-host` → `@dsh-patch-pack/dsh-exec-host/host-entry`; `patch-pack-exec-host-ssh-config` → `@dsh-patch-pack/dsh-exec-host/ssh-config` |

## 5. Plugin list and the plugin manager

The main package client registers in the official plugin detail page slot `plugins.bundle.config` with the key `dsh-patch-pack` and renders the Plugin list only when `view === 'page'`. The panel calls `ctx.remote.pluginManager` directly. `pluginManager.listBundles({ names })` is the only source of install state: the returned `BundleInfo` carries `installed`, `enabled`, `version`, `removable`, `update`, `meta` and `error`. The panel also listens to the `plugin-manager/changed` and `plugin-manager/install-log` events and refreshes on both. On the Host side the main package writes only the managed disable and config sync entries in the profile `cordis.patch.yml`, and it has no HTTP route of its own, no `src/patch-store.ts`, no `$DSH_HOME/dsh-patch-pack/state.json` state file and no baseline backup directory.

`src/catalog.ts` exports `CATALOG`, the single list of built-in entries: each entry has a `packageName`, a fallback `title` and a fallback `description`. For an installed package the title, description and icon come first from `BundleInfo.meta`, which is read from the package's `locale/<code>.json` `meta.title` and `meta.description` and `icon.svg`.

- Install: clicking **Install** opens a progress modal matching the official install dialog (no spec input) and calls `pluginManager.installBundle(`${packageName}@${version}`, { saveExact: true, enabled: true, requestId, expected: { name: packageName, version } })`, where `version` is the main package's own version. Pinning the exact spec and passing `expected` prevents the install from resolving an older `latest` dist-tag that lacks `dsh.bundle`. The modal tracks `plugin-manager/install-state` and `plugin-manager/install-log` events by `requestId`, supports cancelling via `cancelInstall(requestId)` and retrying, and shows terminal details on demand. `saveExact: true` writes the exact version into the profile `package.json` `dependencies` and adds the package to `dsh.profile.bundles`. When the profile has HMR (enabled by default in `dsh-base`), `application` is `'applied'` and the change is live without a restart and without editing `app.asar`, so packaged desktop builds work. When the profile has no HMR, `application` is `'restart-required'` and the modal shows a restart prompt.
- Enable switch: the `Switch` on an installed row calls `pluginManager.setBundleEnabled(packageName, enabled)`. Disabling leaves the bundle in the profile dependencies but no longer selects it; the Cordis Loader unloads our row and the official row returns. Enabling takes over again.
- Check for updates: `pluginManager.listVersions(packageName, {})` and take the newest version with `bundle === true && incompatible === undefined`. Only a `BundleInfo.update === 'registry'` package (a registry exact-version dependency) can be updated this way; a `link:` or `file:` install has another `update` value and `listVersions` returns `refused` with `not-updatable`, which the panel handles silently without showing an error.
- Update: the Update button calls `pluginManager.updateBundle(packageName, version, { registry })`. The official `updateBundle` rolls back on failure and replaces the code hot under HMR.
- Uninstall: the Uninstall button opens a confirmation `Modal` that explains the package will be removed from the current profile and the replaced official plugin will be enabled again, then calls `pluginManager.removeBundle(packageName)`. The official path unselects the bundle first and then runs `pnpm remove`.
- Permissions and safety: every management call goes through the official `pluginManager`, which checks Host owner or management permission, runs the `engines.dsh` compatibility precheck and takes a mutex. For a non-owner or a caller without permission the panel shows the matching error.
- Relationship with the official plugin page: because these subpackages are ordinary bundles, after install they also appear under "My plugins" on the official Plugins page; enabling, disabling or uninstalling there is equally effective because both share the same profile state. A subpackage needs only its `cordis.patch.yml` row override; it does not change any file under `$DSH_INSTALL_DIR` and does not hook the in-process module loader.

## 6. Build and verification

- All handwritten code, configuration and scripts are TypeScript. Scripts live in `tools/*.ts` and run with `vpx tools/<name>.ts`.
- `vp run -r build` builds each package's `lib` output; `lib/` is not committed. `tools/client-bundle.ts` normalizes child-package CSS Modules class hashes and strips checkout-relative module comments, so a child `lib/client.js` is byte-identical from any checkout directory. The main client does not use CSS Modules: like `dsh-pstack`, it exports `stylesheets` from inline CSS with prefixed class names (`dpp-`) and the module loader installs them from `meta()` (`?inline` types come from `vite-plus/client` in `tsconfig.json` rather than hand-written CSS module declarations). `dsh-exec-host`'s daemon entry also strips relative-path module headers.
- `vp run verify` runs `vp check`, `vpx tools/i18n.ts verify`, `vp run -r build` and `vp run -r test`, in that order. `vp run doctor` prints the repository, the DSH environment, every package's `dsh.bundle.patch` path and the `CATALOG` plugin list; it is read-only and does not check install state.
- `src/tests/` covers the built-in catalog, the plugin list view model and the locale dictionaries; `tests/` covers release metadata and deterministic bundle helpers. Package tests cover their own source behavior and build artifacts.
- The real install path is checked in a profile with an isolated `DSH_HOME`: use `pluginManager` to install, enable, disable, update and uninstall a bundle, and confirm the official row is taken over after install and restored after disable or uninstall. Building the same package from two different checkout paths must produce the same sha256.

## 7. Release model

Every package under `packages/` and the workspace root share one semver version. `vp run release` invokes bumpp: it updates the root `package.json` and every package manifest, runs the `execute` hook (`vp run -r build`, then `vp run verify`; the rebuild is needed because `dsh-exec-host`'s `lib/daemon.js` embeds the package version in its banner and changes sha256 on every version bump), commits the manifests with `chore(release): v<version>`, creates the `v<version>` tag and pushes it. A pushed `v<version>` tag runs `release.yml`: it verifies, publishes every package to npm with trusted publishing (OIDC) under the npm dist-tag derived from the version suffix (prerelease suffixes never use `latest`), derives release notes from the previous tag's diff from package `description` changes and file stats, and creates a GitHub Release. When an official release contains a fix, remove the bundle package following the removal steps in [Contributing](../CONTRIBUTING.md#add-or-change-a-replacement-bundle).
