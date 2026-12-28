# Contributing

<!-- i18n:switcher -->

English | [简体中文](CONTRIBUTING.zh.md)
<!-- /i18n:switcher -->

This guide covers the development workflow for `dsh-patch-pack`. Read the [architecture reference](docs/ARCHITECTURE.md) before you change the row override contract or the package layout. Documentation changes follow the [internationalization guide](docs/i18n/README.md).

## Repository layout

```text
.
├── src/                      # main bundle: plugin list panel, catalog and client entry
│   └── tests/                # main bundle source tests
├── tests/                    # repository-level script tests
├── locale/                   # main bundle locale metadata
├── packages/
│   └── <name>/               # standalone replacement bundle: source, cordis.patch.yml and locale metadata
│       ├── cordis.patch.yml  # row override: disable the official row, insert this bundle's row
│       ├── locale/           # localized plugin metadata
│       ├── src/tests/        # package source tests
│       └── tests/            # package build-output tests
├── tools/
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

| Command                    | Purpose                                                    |
| -------------------------- | ---------------------------------------------------------- |
| `vp install`               | Install workspace dependencies and sync lockfile           |
| `vp check`                 | Check format, lint and types                               |
| `vp fmt`                   | Format the workspace                                       |
| `vp run -r test`           | Run all package tests                                      |
| `vp run -r build`          | Build every package                                        |
| `vp run verify`            | Run checks, i18n verify, build and tests                   |
| `vp run doctor`            | Print the local toolchain and DSH environment              |
| `vp run i18n:verify`       | Verify localized documents and records                     |
| `vp run i18n:sync`         | Refresh language switchers                                 |
| `vp run i18n:confirm`      | Update translation records                                 |
| `vp run release`           | Bump the root version and sync package versions            |
| `vp run release:bootstrap` | Publish missing packages' placeholders and attach npm OIDC |
| `vp run release:check`     | Check publishable package metadata                         |
| `vp run release:plan`      | Print the packages to publish                              |
| `vp run release:pack`      | Build and pack tarballs to `dist/release/`                 |

`vp run doctor` prints the repository, the DSH environment, every package's `dsh.bundle.patch` path and the `CATALOG` plugin list. It is read-only and does not check install state.

`vp run release:check` verifies that all four packages share one semver version, declare `MIT` and `publishConfig.access: public`, set `engines.dsh`, point at an existing `dsh.bundle.patch` file included in `files` together with `locale`, and define `build` and `test` scripts.

## Locate the cause

Start from the official package source in the DSH installation directory. Read the module and the call path around the symptom, find the branch that produces the wrong result, and write the reason in the bundle README. Root-cause analysis is a code-reading task: a full `dsh web` start or an Electron desktop install is not required to find where the behavior goes wrong. Before writing a new replacement bundle, check the newest official release tag on GitHub and the installed `0.4.0-rc.1` sources to confirm the defect is not already fixed upstream.

## Add or change a replacement bundle

1. Find the official package under `$DSH_INSTALL_DIR/node_modules/@deepseek-ai/`. Copy the official package `src/` into the matching `packages/<name>/src/` as a full source branch, and record `upstream.json` with the upstream package version and original file sha256 hashes. Keep the upstream `LICENSE` and attribution.
2. Change the behavior in `src/`. UI customizations belong in `src/client/features/`. Run `vp pack` (or `vp run -r build`) in the bundle package; outputs land in `packages/<name>/lib/`. `tools/client-bundle.ts` normalizes CSS Modules class hashes and strips checkout-relative module comments so `lib/*.js` builds to the same bytes from any checkout directory; keep deterministic output when adding new build steps.
3. Edit `packages/<name>/cordis.patch.yml` to add the row override: disable the target official Loader row by id with `- id: <official row id>` and `disabled: true`, then add a `- insert:` entry whose id starts with `patch-pack-` and whose `name` is this package's name (or a subpath entry such as `@dsh-patch-pack/dsh-exec-host/ssh-config`). Never change the `name` of an existing row. A package that declares `dsh.client` may only be referenced by one active row.
4. Update `packages/<name>/package.json`: declare `dsh.bundle.patch: "./cordis.patch.yml"`, `engines.dsh`, and `files` entries for `cordis.patch.yml`, `locale`, `lib` and `icon.svg`; add `dsh.client` (`platform: "web"` and the same `inject` names as the official package) and `exports["./client"]` for a client package. Put the localized title and description in `locale/<code>.json` under `meta.title` and `meta.description`. Do not list `patch.json` or `upstream.json` in `files` or `exports`.
5. Add the entry to `CATALOG` in `src/catalog.ts` (`packageName`, fallback `title` and `description`); it is the single source of built-in plugin list entries. Update the plugin list in `README.md` and `README.zh.md` and run `vpx tools/i18n.ts confirm`.
6. Run `vp run verify`.
7. Verify that building from two different checkout paths produces the same sha256, and verify a real install in a profile with an isolated `DSH_HOME`: install, enable, disable, update and uninstall the bundle with `pluginManager`, confirm the official row is taken over after install and restored after disable or uninstall.

To remove a replacement bundle (for example when an official release fixes the issue):

1. Delete its directory under `packages/` and its entry in `CATALOG` in `src/catalog.ts`.
2. Run `vp install` (or `pnpm install`) to update `pnpm-lock.yaml`.
3. Update the plugin list in `README.md` and `README.zh.md`, run `vpx tools/i18n.ts confirm`, then run `vp run verify`.

## Verification

Run the full gate with `vp run verify`. It runs, in order, `vp check`, `vpx tools/i18n.ts verify`, `vp run -r build` and `vp run -r test`. CI runs `vpx tools/release.ts check` and `pnpm run verify`.

`src/tests/` covers the built-in catalog, the plugin list view model and the locale dictionaries. `tests/` covers release metadata and deterministic bundle helpers. Package tests cover their own source behavior and build artifacts. The real install path is checked in a profile with an isolated `DSH_HOME`: use `pluginManager` to install, enable, disable, update and uninstall a bundle, and confirm the official row is taken over after install and restored after disable or uninstall.

## Releasing

All packages under `@dsh-patch-pack` share one version and are released together. See the [releasing guide](docs/RELEASING.md).
