# Contributing

<!-- i18n:switcher -->

English | [简体中文](CONTRIBUTING.zh.md)
<!-- /i18n:switcher -->

This guide covers the development workflow for `dsh-patch-pack`. Read the [architecture reference](docs/ARCHITECTURE.md) before you change the patch contract or the package layout. Documentation changes follow the [internationalization guide](docs/i18n/README.md).

## Repository layout

```text
.
├── packages/
│   ├── dsh-patch-pack/       # main package: the DSH plugin and plugin page settings
│   └── <name>/               # patch package: patch.json and replacement files
├── tools/
│   ├── patch-list.ts         # generate the patch list metadata
│   ├── patch.ts              # install and restore from the command line
│   ├── verify-patches.ts     # baseline, range and conflict checks
│   ├── release.ts            # release checks and packing
│   ├── doctor.ts             # local environment report
│   └── i18n.ts               # document locale checks
├── docs/
├── CONTRIBUTING.md
├── README.md
└── ...
```

## Setup

Requires Node.js 24.22.3 and the global `vp` command (Vite+ CLI). The root `package.json` pins the runtime through `devEngines.runtime`, and `vp` selects it automatically.

| Command                                  | Purpose                                         |
| ---------------------------------------- | ----------------------------------------------- |
| `vp install`                             | Install workspace dependencies                  |
| `vp check`                               | Check format, lint and types                    |
| `vp fmt`                                 | Format the workspace                            |
| `vp run -r test`                         | Run all package tests                           |
| `vp run -r build`                        | Generate the patch list and build every package |
| `vp run verify`                          | Run every check, test and build                 |
| `vp run patch:list`                      | Regenerate the patch list metadata              |
| `vp run patch:status`                    | Show the patch list and install state           |
| `vp run patch:install -- <patch-id>`     | Install one patch                               |
| `vp run patch:restore -- <patch-id>`     | Restore one patch                               |
| `vp run verify:patches`                  | Check baselines, ranges and conflicts           |
| `vp run i18n:verify`                     | Verify localized documents and records          |
| `vp run i18n:sync`                       | Refresh language switchers                      |
| `vp run i18n:confirm`                    | Update translation records                      |
| `vp run release:check`                   | Check publishable package metadata              |
| `vp run release:verify`                  | Verify the version baseline and tag gate        |
| `vp run release:version -- <request>`    | Write the next version and commit               |
| `vp run release:plan`                    | Print the packages to publish                   |
| `vp run release:pack`                    | Build and pack tarballs to `dist/release/`      |
| `vp run release:publish -- --from <dir>` | Publish packed tarballs                         |
| `vp run doctor`                          | Print the local toolchain and DSH environment   |

## Locate the cause

Start from the official package source in the DSH installation directory. Read the module and the call path around the symptom, find the branch that produces the wrong result, and write the reason in the patch README. Root-cause analysis is a code-reading task: a full `dsh web` start or an Electron desktop install is not required to find where the behavior goes wrong.

## Add or change a patch

1. Find the official package and file under `$DSH_INSTALL_DIR/node_modules/@deepseek-ai/`, and record its original bytes.
2. Add a feature and its `PatchEdit` items to the matching `packages/<name>/patch.json`.
3. If ranges overlap another feature, merge the change into one feature or declare `conflictsWith`.
4. Run `vpx tools/patch-list.ts` to regenerate `packages/dsh-patch-pack/src/patch-list.generated.ts`.
5. Run `vpx tools/verify-patches.ts`, then `vp run verify`.
6. Copy the official files to a temporary installation directory and confirm install and restore round-trip to the baseline.

To remove a patch, delete its directory under `packages/`, remove its dependency from `packages/dsh-patch-pack/package.json`, and run `vpx tools/patch-list.ts`.

## Verification

Run the repository checks before you commit:

- `vp check`
- `vpx tools/i18n.ts verify`
- `vpx tools/patch-list.ts --check`
- `vpx tools/verify-patches.ts`
- `vp run -r test`
- `vp run -r build`

The patch store tests cover install, restore, baseline mismatch and version mismatch. The patch list test proves the generated metadata matches the patch manifests.

## Releasing

All packages under `@dsh-patch-pack` share one version and are released together. See the [releasing guide](docs/RELEASING.md).
