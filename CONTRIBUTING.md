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
│   └── <name>/               # patch package: patch.json and replacement files
│       ├── src/tests/        # package source tests
│       └── tests/            # package build-output tests
├── tools/
│   ├── patch-list.ts         # generate the patch list metadata
│   ├── patch.ts              # install and restore from the command line
│   ├── verify-patches.ts     # baseline, range and conflict checks
│   ├── client-bundle.ts      # shared DSH client bundle build adapter
│   ├── release.ts            # release checks and packing
│   ├── release-meta.ts       # release metadata from the version tag
│   ├── release-notes.ts      # release notes from the tag diff
│   ├── doctor.ts             # local environment report
│   └── i18n.ts               # document locale checks
├── docs/
├── bump.config.ts           # bumpp version bump configuration
├── CONTRIBUTING.md
├── README.md
└── ...
```

Source tests of the main package and each package live under `src/tests`. Tests that check package build output stay under `packages/<name>/tests`. Repository script tests live under the root `tests/`.

## Setup

Requires Node.js 24.22.3 and the global `vp` command (Vite+ CLI). The root `package.json` pins the runtime through `devEngines.runtime`, and `vp` selects it automatically.

Dependency versions come from the named catalogs in `pnpm-workspace.yaml`. Add or change a catalog entry there and reference it as `catalog:<name>`; `catalogMode: strict` rejects literal versions.

| Command                              | Purpose                                         |
| ------------------------------------ | ----------------------------------------------- |
| `vp install`                         | Install workspace dependencies                  |
| `vp check`                           | Check format, lint and types                    |
| `vp fmt`                             | Format the workspace                            |
| `vp run -r test`                     | Run all package tests                           |
| `vp run -r build`                    | Generate the patch list and build every package |
| `vp run verify`                      | Run every check, test and build                 |
| `vp run patch:list`                  | Regenerate the patch list metadata              |
| `vp run patch:status`                | Show the patch list and install state           |
| `vp run patch:install -- <patch-id>` | Install one patch                               |
| `vp run patch:restore -- <patch-id>` | Restore one patch                               |
| `vp run verify:patches`              | Check baselines, ranges and conflicts           |
| `vp run i18n:verify`                 | Verify localized documents and records          |
| `vp run i18n:sync`                   | Refresh language switchers                      |
| `vp run i18n:confirm`                | Update translation records                      |
| `vp run release`                     | Bump the root version and sync package versions |
| `vp run release:check`               | Check publishable package metadata              |
| `vp run release:plan`                | Print the packages to publish                   |
| `vp run release:pack`                | Build and pack tarballs to `dist/release/`      |
| `vp run doctor`                      | Print the local toolchain and DSH environment   |

## Locate the cause

Start from the official package source in the DSH installation directory. Read the module and the call path around the symptom, find the branch that produces the wrong result, and write the reason in the patch README. Root-cause analysis is a code-reading task: a full `dsh web` start or an Electron desktop install is not required to find where the behavior goes wrong.

## Add or change a patch

1. Find the official package and file under `$DSH_INSTALL_DIR/node_modules/@deepseek-ai/`, and record its original bytes.
2. Add a feature and its `PatchEdit` items to the matching `packages/<name>/patch.json`.
3. If ranges overlap another feature, merge the change into one feature or declare `conflictsWith`.
4. Run `vpx tools/patch-list.ts` to regenerate `src/patch-list.generated.ts`.
5. Run `vpx tools/verify-patches.ts`, then `vp run verify`.
6. Copy the official files to a temporary installation directory and confirm install and restore round-trip to the baseline.

To remove a patch, delete its directory under `packages/`, remove its dependency from `package.json`, and run `vpx tools/patch-list.ts`.

## Verification

Run the repository checks before you commit:

- `vp check`
- `vpx tools/i18n.ts verify`
- `vpx tools/patch-list.ts --check`
- `vpx tools/verify-patches.ts`
- `vp run -r build`
- `vp run -r test`

The patch store tests cover install, restore, baseline mismatch and version mismatch. The patch list test proves the generated metadata matches the patch manifests.

## Releasing

All packages under `@dsh-patch-pack` share one version and are released together. See the [releasing guide](docs/RELEASING.md).
