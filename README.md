<div align="center">

# ⚡ DSH Patch Pack

<!-- i18n:switcher -->

English | [简体中文](README.zh.md)
<!-- /i18n:switcher -->

**Official releases move slowly. Community fixes move first.**

A community feature-level file patch collection for DeepSeek Harness built-in plugins. The main package is an ordinary DSH plugin that provides the Install patches button and feature switches, all off by default; an enabled feature composes byte edits from the original baseline into the official files.

[![Built with Vite+](https://img.shields.io/badge/Built%20with%20Vite%2B-646CFF?style=flat-square)](https://viteplus.dev)
[![TypeScript](https://img.shields.io/badge/Code-TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![DSH](https://img.shields.io/badge/DSH-0.4.0--alpha.1-1F6FEB?style=flat-square)](https://github.com/deepseek-ai/deepseek-harness)
[![License](https://img.shields.io/badge/License-MIT-2EA043?style=flat-square)](./LICENSE)

</div>

> Don't wait for a release. Install the main package, flip the switch.

## Why this repository exists

DeepSeek Harness ships the source of its built-in plugins with the package, so the community can fix issues that cannot wait for an official release. `dsh-patch-pack` turns fixes into a main package control plane and patch packages that are ordinary npm dependencies: the main package shows the install button and feature switches from the Plugins page, and the patch packages are only `patch.json` data the main package reads.

## Core features

- **Main package control plane**: the main package is an ordinary DSH plugin; it shows the install button and all feature switches in `plugins.bundle.config`.
- **Feature switches**: every `PatchFeature` switches independently, all off by default; state records only `enabledFeatures`.
- **One baseline**: every `PatchEdit` `beforeSha256` points at the same unmodified official file.
- **Range composition**: features on disjoint ranges of one file compose; overlap must merge into one feature or use `conflictsWith`.
- **Safe restore**: every switch recomputes from a baseline backup and writes atomically; off restores the original bytes.
- **TypeScript and Vite+ throughout**: source, configuration and scripts are TypeScript.

## How a patch works

`features[].edits[]` in `patch.json` describes byte ranges as `{ package, path, beforeSha256, start, end, artifact, sha256 }`. `enableFeature` and `disableFeature` in `tools/file-patch.ts` recompute the whole file from the raw bytes in `$DSH_HOME/dsh-patch-pack/baseline` and the enabled features, then write to `$DSH_INSTALL_DIR/node_modules/@deepseek-ai/<package>/`.

See the [architecture guide](docs/ARCHITECTURE.md) for same-file rules and the full contract.

## How to use

1. Build the workspace to get the `lib/` output of the main package and patch packages.
2. Install the main package `dsh-patch-pack` on the Plugins page and open its config page.
3. Click **Install patches** to confirm the DSH version and baseline hashes; all switches are off by default.
4. Turn on the features you need; after a DSH restart they take effect. Turning one off recomputes from the baseline and restores the original file.

### Start the playground manually

`vp run playground:setup` creates the isolated `playground/.home`, installs `dsh-patch-pack` and creates the playground profile from the shipped web template. Then run `vp run playground:start -- --port 0`; the terminal prints a URL with a token. Open it with the project-local `./node_modules/.bin/agent-browser` and follow the checklist in `playground/README.md`. The playground supports the web profile only and cannot verify Electron-dependent Desktop patches.

## Repository status

The repository currently includes the `packages/dsh-patch-pack` main package and four feature patch packages: `@dsh-patch-pack/dsh-client-ui-chat`, `@dsh-patch-pack/dsh-client-ui-sidebar-files`, `@dsh-patch-pack/dsh-client-ui-workspace` and `@dsh-patch-pack/dsh-exec-host`.

The current DSH version is `0.4.0-alpha.1`. After a DSH upgrade, revalidate each patch package against its `patch.json` and upstream record.

## Development

Requires Node.js 24.22.3 and the global `vp` command (Vite+ CLI). The root `package.json` pins the runtime with `devEngines.runtime` and `vp` selects it automatically.

| Command                                | Purpose                                                    |
| -------------------------------------- | ---------------------------------------------------------- |
| `vp install`                           | Install workspace dependencies                             |
| `vp check`                             | Check format, lint and types                               |
| `vp fmt`                               | Auto-format                                                |
| `vp run -r test`                       | Run all patch package tests                                |
| `vp run -r build`                      | Build all patch packages to their `lib/`                   |
| `vp run ready`                         | Same as `vp run verify`                                    |
| `vp run verify`                        | Run all checks, tests and builds in one command            |
| `vp run doctor`                        | Print the local toolchain and DSH environment              |
| `vp run verify:patches`                | Check baselines, ranges and conflicts                      |
| `vp run i18n:verify`                   | Verify localized docs, switchers, links and records        |
| `vp run i18n:sync`                     | Refresh language switchers                                 |
| `vp run i18n:confirm`                  | Update translation records                                 |
| `vp run patch:status`                  | Show the DSH version and feature switches                  |
| `vp run patch:enable -- <feature-id>`  | Turn on one feature and recompute files from the baseline  |
| `vp run patch:disable -- <feature-id>` | Turn off one feature and return to the baseline            |
| `vp run playground:setup`              | Initialize the web playground and install the main package |
| `vp run playground:start -- --port 0`  | Start the playground Web UI                                |
| `vp run playground:reset`              | Clear the playground isolated DSH_HOME                     |
| `vp run release:check`                 | Check publishable package metadata                         |
| `vp run release:plan`                  | Print the packages to publish                              |
| `vp run release:pack`                  | Build and pack tarballs to `dist/release/`                 |

## Directory layout

```text
dsh-patch-pack/
├── .agents/skills/agent-browser/
├── .github/workflows/       # CI and Release workflows
├── docs/
│   ├── ARCHITECTURE.md
│   ├── RELEASING.md
│   ├── adr/
│   ├── agents/
│   └── i18n/
├── packages/
│   ├── dsh-patch-pack/        # main package: DSH plugin control plane
│   └── <upstream>/            # feature patch data packages
├── playground/
│   ├── README.md
│   └── README.zh.md
├── tools/
│   ├── client-bundle.ts
│   ├── doctor.ts
│   ├── file-patch.ts
│   ├── i18n.ts
│   ├── playground.ts
│   ├── release.ts
│   └── verify-patches.ts
├── AGENTS.md
├── pnpm-workspace.yaml
├── vite.config.ts
└── tsconfig.json
```

See the [architecture guide](docs/ARCHITECTURE.md) for the patch package layout and the `patch.json` contract.

## Design baseline

- Fix small defects and improvements only; do not rewrite an official plugin under the name of a patch.
- All patches use one official baseline; overlapping ranges must merge or use `conflictsWith`.
- Only the main package is a DSH plugin; patch packages are ordinary npm dependencies of the main package.
- Do not claim to be official, do not publish under the `@deepseek-ai` name, keep the upstream LICENSE and attribution.
- Handwritten code, configuration and scripts are TypeScript.
- Documentation, plugin descriptions and UI copy follow the internationalization rules.

## Documentation

- [Architecture guide](docs/ARCHITECTURE.md)
- [Domain reading guide](docs/agents/domain.md)
- [Internationalization rules](docs/i18n/README.md)
- [Releasing](docs/RELEASING.md)
- [AGENTS.md](AGENTS.md)

## Disclaimer

`dsh-patch-pack` is a community project and is not affiliated with DeepSeek. The patches are based on the internal plugin source and interfaces of DSH `0.4.0-alpha.1`; later DSH versions may change these interfaces. Before upgrading DSH, check the compatibility range of the patch package and verify in a test installation before using it in daily work.

## License

[MIT](./LICENSE). Patch packages derived from the official plugin source also keep the upstream LICENSE and copyright notice.
