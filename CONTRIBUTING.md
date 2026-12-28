# Contributing

<!-- i18n:switcher -->

English | [简体中文](CONTRIBUTING.zh.md)
<!-- /i18n:switcher -->

This guide covers the development workflow for `dsh-patch-pack`. Read the [architecture reference](docs/ARCHITECTURE.md) before you change the patch contract or the package layout. Documentation changes follow the [internationalization guide](docs/i18n/README.md).

## Repository layout

```text
.
├── src/                      # main package: the DSH plugin and plugin page settings
│   └── tests/                # main package source tests
├── tests/                    # repository-level script tests
├── locale/
├── packages/
│   └── <name>/               # patch package: patch.json, source tree and patch.json artifact files
│       ├── src/tests/        # package source tests
│       └── tests/            # package build-output tests
├── tools/
│   ├── patch-list.ts         # generate the patch list metadata
│   ├── sync-patch-hashes.ts  # refresh patch.json artifact sha256 from lib/
│   ├── patch.ts              # install and restore from the command line
│   ├── verify-patches.ts     # baseline, range and conflict checks
│   ├── client-bundle.ts      # shared DSH client bundle build adapter
│   ├── release.ts            # release checks and packing
│   ├── bootstrap-oidc.ts     # first-time package + OIDC registration
│   ├── release-meta.ts       # release metadata from the version tag
│   ├── release-notes.ts      # release notes from the tag diff
│   ├── doctor.ts             # local environment report
│   └── i18n.ts               # document locale checks
├── docs/
├── bump.config.ts            # bumpp version bump configuration
├── CONTRIBUTING.md
├── README.md
└── ...
```

Source tests of the main package and each package live under `src/tests`. Tests that check package build output stay under `packages/<name>/tests`. Repository script tests live under the root `tests/`.

## Setup

Requires Node.js 24.22.3 and the global `vp` command (Vite+ CLI). The root `package.json` pins the runtime through `devEngines.runtime`, and `vp` selects it automatically.

Dependency versions come from the named catalogs in `pnpm-workspace.yaml`. Add or change a catalog entry there and reference it as `catalog:<name>`; `catalogMode: strict` rejects literal versions.

| Command                              | Purpose                                                               |
| ------------------------------------ | --------------------------------------------------------------------- |
| `vp install`                         | Install workspace dependencies and sync lockfile                      |
| `vp check`                           | Check format, lint and types                                          |
| `vp fmt`                             | Format the workspace                                                  |
| `vp run -r test`                     | Run all package tests                                                 |
| `vp run -r build`                    | Build every package                                                   |
| `vp run verify`                      | Run checks, i18n verify, build, patch verify and tests                |
| `vp run patch:list`                  | Regenerate the patch list metadata                                    |
| `vp run patch:status`                | Show the patch list and install state                                 |
| `vp run patch:install -- <patch-id>` | Install one patch                                                     |
| `vp run patch:restore -- <patch-id>` | Restore one patch                                                     |
| `vp run verify:patches`              | Check baselines, artifact hashes, ranges and conflicts after building |
| `vp run i18n:verify`                 | Verify localized documents and records                                |
| `vp run i18n:sync`                   | Refresh language switchers                                            |
| `vp run i18n:confirm`                | Update translation records                                            |
| `vp run release`                     | Bump the root version and sync package versions                       |
| `vp run release:bootstrap`           | Publish missing packages' placeholders and attach npm OIDC            |
| `vp run release:check`               | Check publishable package metadata                                    |
| `vp run release:plan`                | Print the packages to publish                                         |
| `vp run release:pack`                | Build and pack tarballs to `dist/release/`                            |
| `vp run doctor`                      | Print the local toolchain and DSH environment                         |

Pass `-- --install-dir <dir>` to `patch:status`, `patch:install` or `patch:restore` when `DSH_INSTALL_DIR` is not set in your environment (for example, in a shell started by DSH `shell-env` it is already set).

## Locate the cause

Start from the official package source in the DSH installation directory. Read the module and the call path around the symptom, find the branch that produces the wrong result, and write the reason in the patch README. Root-cause analysis is a code-reading task: a full `dsh web` start or an Electron desktop install is not required to find where the behavior goes wrong. Before writing a new patch, check the newest official release tag on GitHub and the installed `0.4.0-rc.1` sources to confirm the defect is not already fixed upstream.

## Add or change a patch

1. Find the official package and files under `$DSH_INSTALL_DIR/node_modules/@deepseek-ai/`. Copy the official package `src/` into the matching `packages/<name>/src/` (keep `src/patch/` for your new patch modules), and record `upstream.json` with the upstream package version and original file sha256 hashes.
2. Change the official row behavior inside `src/` and run `vp pack` (or `vp run -r build`) inside the patch package. Build outputs land in `packages/<name>/lib/`. `tools/client-bundle.ts` normalizes CSS Modules class hashes and strips checkout-relative module comments so `lib/*.js` builds to the same bytes from any checkout directory; keep deterministic output when adding new build steps.
3. Edit `packages/<name>/patch.json` to add a feature and its `PatchEdit` items. Each edit targets a file inside the target package directory (`package` plus `path`), `artifact` is the relative file in the patch package that replaces it (for example `lib/client.js`), `start` and `end` are the UTF-8 byte range in the official file (`0` and the file byte length for whole-file replacement, or `0` and `0` with `beforeSha256: null` for a new file), `beforeSha256` is the sha256 of the official file or `null` for a new file, and `sha256` is the sha256 of the built artifact. Compute sha256 over raw bytes (`sha256sum <file>` on Linux or `shasum -a 256 <file>` on macOS), never over re-encoded strings. Make sure the official package files listed in `patch.json` exist in the manifest `files` array (`package.json` already includes `lib`, `patch.json` and `package.json`). If you target a new official package (for example an `*-ssh` companion package), its artifact files must live under the patch package's `lib/` with distinct names and map to that official package in `package`.
4. If ranges overlap another feature, merge the change into one feature or declare `conflictsWith`.
5. Update the patch table and patch list in `README.md` and `README.zh.md` and run `vpx tools/i18n.ts confirm`.
6. Run `vpx tools/patch-list.ts` to regenerate `src/patch-list.generated.ts`, then run `vp run verify`.
7. Verify install, restore and mismatch refusal on copies of the official files in a temporary directory (point `installDir` and `stateDir` at temporary paths or pass `--install-dir` to `tools/patch.ts` with a temporary `DSH_HOME` so you do not touch your live DSH installation). Also verify that building from two different checkout paths produces identical artifact sha256 values before updating `patch.json`.

To remove a patch (for example when an official release fixes the issue):

1. Delete its directory under `packages/` and remove its dependency from the root `package.json`.
2. Run `vp install` (or `pnpm install`) to update `pnpm-lock.yaml`.
3. Run `vpx tools/patch-list.ts` to regenerate `src/patch-list.generated.ts`.
4. Remove the patch from `README.md` and `README.zh.md` and run `vpx tools/i18n.ts confirm`, then run `vp run verify`.

## Verification

Run the full gate with `vp run verify`. It runs, in order, `vp check`, `vpx tools/i18n.ts verify`, `vpx tools/patch-list.ts --check`, `vp run -r build`, `vpx tools/verify-patches.ts`, and `vp run -r test`. Building comes before `verify-patches` because `lib/` is not committed and `verify-patches` checks the built artifact hashes against `patch.json`.

The patch store tests in `src/tests/patch-store.spec.ts` cover install, restore, baseline mismatch and version mismatch on synthetic fixtures, and `src/tests/patch-routes.spec.ts` covers the install-directory resolution and HTTP handlers. `tests/patch-list.spec.ts` proves the generated metadata matches every `patch.json` feature without pinning a fixed list of patch ids. Package tests cover their own behavior and build artifacts, not per-patch installation into a live DSH directory.

## Releasing

All packages under `@dsh-patch-pack` share one version and are released together. See the [releasing guide](docs/RELEASING.md).
