# Contributing

<!-- i18n:switcher -->

English | [简体中文](CONTRIBUTING.zh.md)
<!-- /i18n:switcher -->

This guide covers the development workflow for `dsh-patch-pack`. Read the [architecture reference](docs/ARCHITECTURE.md) before you change the row override contract or the package layout. Documentation changes follow the [internationalization guide](docs/i18n/README.md).

## Repository layout

```text
.
├── src/                      # main bundle: panel, catalog and host runtime
│   └── tests/                # main bundle tests
├── tests/                    # repository script tests
├── locale/                   # main bundle locale metadata
├── patches.json              # upstream provenance, extra sources and localized meta
├── patches/<name>/*.patch    # minimal git patches against upstream tarballs
├── packages/<name>/          # child bundle: upstream files + minimal patch + DETAIL notes
│   ├── cordis.patch.yml      # row override (disable official row, insert patch-pack-* row)
│   ├── docs/DETAIL*.md       # patch notes referenced by locale meta.detail
│   ├── locale/               # upstream locales; en/zh carry patch meta + meta.detail
│   ├── src/                  # upstream source + applied patches (unformatted, byte-verified)
│   └── tests/                # child feature and build-output tests
├── tools/
│   ├── upstream.ts           # sync/capture/diff/check against official tarballs
│   ├── upstream-manifest.ts  # package.json and locale meta generator
│   ├── client-bundle.ts      # shared DSH client bundle build adapter
│   ├── release.ts            # release checks and packing
│   ├── i18n.ts               # document locale checks
│   └── ...
├── docs/
└── ...
```

Main bundle tests live in root `src/tests/`, child package tests (feature behavior and build outputs) live in each child package's `tests/` directory, and repository script tests live in root `tests/`. Never put tests inside a child package's `src/`.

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
| `vp run upstream:sync`     | Rebuild child packages from upstream tarballs and patches  |
| `vp run upstream:check`    | Verify child packages match upstream and recorded patches  |
| `vp run release`           | Bump the root version and sync package versions            |
| `vp run release:bootstrap` | Publish missing packages' placeholders and attach npm OIDC |
| `vp run release:check`     | Check publishable package metadata                         |
| `vp run release:plan`      | Print the packages to publish                              |
| `vp run release:pack`      | Build and pack tarballs to `dist/release/`                 |

`vp run doctor` prints the repository, the DSH environment, every package's `dsh.bundle.patch` path and the `CATALOG` plugin list. It is read-only and does not check install state.

`vp run release:check` verifies that all four packages share one semver version, declare `MIT` and `publishConfig.access: public`, set `engines.dsh`, point at an existing `dsh.bundle.patch` file included in `files` together with `locale`, and define `build` and `test` scripts.

## Locate the cause

Start from the official npm package or the sources in the DSH installation directory. Run `vpx tools/upstream.ts diff <name>` to see what a child package currently changes relative to upstream, and check whether upstream already fixed the issue. Keep root-cause details and file paths in code comments and the root `patches/<name>/*.patch` context; `docs/DETAIL.md` and `docs/DETAIL.zh.md` describe user-facing behavior only. Never edit upstream `README*` files.

## Add or change a replacement bundle

### Add a child package

1. Register the upstream npm package name, version, and tarball SHA-512 integrity (query with `npm view <pkg>@<version> dist.integrity`) under `upstream` in root `patches.json`. Add a `<name>` entry under `packages` with `upstream`, `alsoReplaces` (default `[]`; list other replaced official packages plus a `scopeNote` explaining the coupling when more than one official row is disabled), `extraSources` (default `[]`), the stable domain `label` (`en`/`zh`), and a `features` array (each with `title` and `description`).
2. Create the child package's base files:
   - `packages/<name>/cordis.patch.yml`: disable the official row with `- id: <official row id>` and `disabled: true`, then insert a row under `- insert:` with a `patch-pack-` id and a `name` of this package's name (or a subpath entry). Never rename existing rows. A package declaring `dsh.client` may be referenced by only one active row.
   - `packages/<name>/vite.config.ts`: follow existing child packages and use `dshClientBundle({ id: '@dsh-patch-pack/<name>' })` from `tools/client-bundle.ts`.
   - `packages/<name>/icon.svg`.
   - `packages/<name>/docs/DETAIL.md` and `docs/DETAIL.zh.md`: written for GitHub readers. Use `# @dsh-patch-pack/<name>` as H1, the standard language switcher, a one-paragraph intro naming the official package, and three fixed sections `Features`/`功能一览`, `Background`/`背景与原因`, `Limitations`/`注意事项`. The feature table is generated by `upstream:sync` (do not edit it by hand); write only background and limitations by hand, with no config sync/restore, install steps, HMR, `src/` paths, or version numbers (`tools/detail-doc.ts` checks it).
3. Run `vp run upstream:sync` once to generate the pristine `src/`, `package.json`, and `locale/` (only `cordis.patch.yml` needs to exist first). Edit `src/` directly with minimal source changes, run `vpx tools/upstream.ts capture <name>` to save `patches/<name>/0001-feature.patch`, and run `vp run upstream:sync` again to refresh `package.json` and `tsconfig.json`.
4. `src/catalog.ts` derives the list automatically from `patches.json` (never hand-edit `CATALOG`); update the lists in root `README.md` and `README.zh.md` and run `vp run upstream:sync`.
5. Run `vp install` (to sync `pnpm-lock.yaml`), `vpx tools/i18n.ts confirm`, and `vp run verify`.

### Change an existing child package

1. Edit only the required spots in `packages/<name>/src/`. `fmt.ignorePatterns` in `vite.config.ts` keeps repository-wide `vp fmt` and `vp check` from touching it; do not force-format it with standalone tools.
2. Run `vpx tools/upstream.ts capture <name>` to update `patches/<name>/0001-feature.patch` (any `0002+` patches stay in place and serve as its base), then `vp run upstream:sync` to confirm clean regeneration.
3. For feature or label changes, edit `features` or `label` in `patches.json` and run `vp run upstream:sync` (updates `meta`, panel data, and DETAIL tables together). For documentation changes, update both `docs/DETAIL.md` and `docs/DETAIL.zh.md`.
4. Run `vpx tools/i18n.ts confirm` and `vp run verify`.

To move to a newer upstream version, update `version` and `integrity` in `patches.json` and run `vp run upstream:sync`. If a patch no longer applies cleanly, the command reports the failing patch file; reapply the change on the new upstream source and run `capture`.

To remove a replacement bundle (for example when an official release fixes the issue):

1. Delete `packages/<name>/` and `patches/<name>/`, plus its entry in `patches.json` (`src/catalog.ts` derives automatically).
2. Update the lists in root `README.md` and `README.zh.md`, then run `vp install`, `vpx tools/i18n.ts confirm`, and `vp run verify`.

## Verification

Run the full gate with `vp run verify`. It runs, in order, `vp check`, `vpx tools/i18n.ts verify`, `vpx tools/upstream.ts check`, `vp run -r build`, and `vp run -r test`. CI runs `vpx tools/release.ts check` and `pnpm run verify`.

`src/tests/` covers the built-in catalog, the plugin list view model and the locale dictionaries. `tests/` covers release metadata and deterministic bundle helpers. Package tests cover their own source behavior and build artifacts. The real install path is checked in a profile with an isolated `DSH_HOME`: use `pluginManager` to install, enable, disable, update and uninstall a bundle, and confirm the official row is taken over after install and restored after disable or uninstall.

## Releasing

All packages under `@dsh-patch-pack` share one version and are released together. See the [releasing guide](docs/RELEASING.md).
