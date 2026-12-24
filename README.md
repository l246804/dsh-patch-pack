<div align="center">

# ⚡ DSH Patch Pack

<!-- i18n:switcher -->

English | [简体中文](README.zh.md)
<!-- /i18n:switcher -->

**Official releases move slowly. Community fixes move first.**

A community patch collection for DeepSeek Harness built-in plugins. Each patch is a small bug fix or experience improvement based on the official source, packaged as a pluggable patch package.

**Every patch is off by default after installation. Enable what you need and switch back to the official implementation at any time.**

[![Built with Vite+](https://img.shields.io/badge/Built%20with-Vite%2B-646CFF?style=flat-square)](https://viteplus.dev)
[![TypeScript](https://img.shields.io/badge/Code-TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![DSH](https://img.shields.io/badge/DSH-0.4.0--alpha.1-1F6FEB?style=flat-square)](https://github.com/deepseek-ai/deepseek-harness)
[![License](https://img.shields.io/badge/License-MIT-2EA043?style=flat-square)](./LICENSE)

</div>

> Don't wait for the release train. A fix you can switch off is a fix you can trust.

## Why this repository exists

DeepSeek Harness built-in plugins ship as TypeScript packages, so the community can fix the bugs that cannot wait for an official release. `dsh-patch-pack` collects those fixes. One official plugin maps to one independent patch package. Fix what you can, and keep every fix switchable.

A slow upstream release does not mean you have to live with the bug.

| Waiting for an upstream release                | Using DSH Patch Pack                                                   |
| ---------------------------------------------- | ---------------------------------------------------------------------- |
| Issue filed, schedule unknown                  | Fix directly from the official source and publish independently        |
| One release bundles many changes               | One patch package per official plugin; install only what you need      |
| Worried a patch will change existing behavior  | Patches are off by default and run no code until enabled               |
| Ready to return to the official implementation | Disable or uninstall the patch package and the official row comes back |
| One feature only has one optimization idea     | A package can carry multiple variants selected by `variant` config     |

## Core features

- **Independent patch packages**: each package replaces the runtime row of one official plugin. Packages are not bundled together and do not drag each other down.
- **Off by default**: patch rows install with `disabled: true`. The fix does not run until you enable it.
- **Reversible switch**: the patch layer disables the corresponding official row so old and new implementations never run together. Enable the patch row to use the fixed version; disable or uninstall the package to restore the official row.
- **Multiple variants**: one feature can offer several optimization approaches selected by `variant` config without installing multiple packages.
- **Traceable upstream**: every package records the synced official version, DSH version, replaced row mapping, and file hashes.
- **All TypeScript with Vite+**: source, configuration, and scripts use TypeScript. Formatting, lint, tests, builds, and task orchestration share one toolchain.

## Safe toggle model

A patch package does not modify official files in the DSH installation directory and does not monkey-patch official modules at runtime. It uses the native DSH bundle patch:

1. Disable the replaced official row by `id` in the patch layer so two implementations never register the same tools, services, or UI.
2. Insert the patch's own row with `disabled` set to `true`.
3. Turn on the patch row in the Plugins page to activate the fixed version. Disabling or uninstalling the patch package returns the official row to its original state.

Installation therefore leaves the feature off by default. Enable the patch row when you are ready. See the [architecture guide](docs/ARCHITECTURE.md) for the exact semantics and config migration.

## How to use

The flow is:

1. Run `vp run -r build` to generate the `lib/` output for each patch package.
2. In the DSH Plugins page, choose Add plugin and add the `packages/<name>` directory. You can also run `dsh plugin --profile <profile> add ./packages/<name>`.
3. Turn on the patch row in the Plugins page to enable the fixed version.
4. To return to the official implementation, disable or uninstall the patch package. You can also enable the official row on its own.

## Repository status

The repository skeleton, Vite+ monorepo configuration, architecture guide, and internationalization rules are ready. The current patch packages are `@dsh-patch-pack/dsh-exec-host`, which fixes the execution-host SSH wire protocol across V8 versions, `@dsh-patch-pack/dsh-client-ui-workspace`, which adds **Move to top** to the Workspace menu, and `@dsh-patch-pack/dsh-client-ui-sidebar-files`, which shows the files page search bar by default, replaces its tab when a file opens, and centers the current file row in the tree.

Planned next steps:

- Select more issues by community demand and land additional patch packages
- Add the upstream sync script and the patch package contract checker
- Set up npm publishing and tarball distribution

The current DSH target is `0.4.0-alpha.1`. After a DSH upgrade, verify each patch package against its `engines.dsh` range and upstream sync record.

## Development

Requirements: Node.js 24.22.3, the DSH Node 24 baseline (`^24.22.3`), and the global `vp` command (Vite+ CLI). The root `package.json` pins this runtime through `devEngines.runtime`, so `vp` selects it automatically. Installing the DSH CLI is recommended.

The root configuration follows the Vite+ `vite:monorepo` template. The sample application is removed and the built-in Vite+ lint and type-check rules are used.

| Command                     | Purpose                                                                        |
| --------------------------- | ------------------------------------------------------------------------------ |
| `vp install`                | Install workspace dependencies                                                 |
| `vp check`                  | Check formatting, lint, and types                                              |
| `vp fmt`                    | Format files                                                                   |
| `vp run -r test`            | Run tests for all patch packages                                               |
| `vp run -r build`           | Build all patch packages into their `lib/` directories                         |
| `vp run ready`              | Run `vp check`, tests, and builds in order                                     |
| `vpx tools/doctor.ts`       | Print the local toolchain and current DSH environment                          |
| `vpx tools/i18n.ts verify`  | Verify localized documents, language switchers, links, and translation records |
| `vpx tools/i18n.ts sync`    | Regenerate language switchers at the top of documents                          |
| `vpx tools/i18n.ts confirm` | Update translation records after all locales agree                             |

Scripts live in `tools/*.ts` and run directly through `vpx tools/<name>.ts`.

## Repository layout

```text
dsh-patch-pack/
├── docs/
│   ├── ARCHITECTURE.md        # Architecture guide and project contract
│   ├── agents/                # Domain reading guide
│   └── i18n/                  # Internationalization rules, locale catalog, terminology
├── packages/                  # One folder per patch package
│   └── <upstream>/            # Corresponds to an official built-in plugin
├── tools/                     # TypeScript scripts, run with vpx
│   ├── client-bundle.ts
│   ├── doctor.ts
│   └── i18n.ts
├── AGENTS.md                  # Repository rules entry for coding agents
├── pnpm-workspace.yaml        # pnpm workspace and version catalog
├── vite.config.ts             # Vite+ lint / fmt / task config
└── tsconfig.json              # Root TypeScript config
```

See the [architecture guide](docs/ARCHITECTURE.md) for the patch package layout, required files, and build output.

## Design rules

- Make small fixes and improvements only. Do not rewrite an official plugin under the name of a patch.
- One patch package per official plugin. Multiple optimization approaches live as variants inside the package, not as competing packages.
- Do not imitate official releases, publish under `@deepseek-ai` names, or remove upstream license and attribution.
- Users never run build scripts to install a patch package. Distribute prebuilt artifacts.
- Hand-written code, configuration, and scripts all use TypeScript. Do not commit hand-written JavaScript.
- Documentation, plugin descriptions, and UI copy follow the internationalization rules. Do not hard-code the locale set, count, or language names in prose.

## Documentation

- [Architecture guide](docs/ARCHITECTURE.md)
- [Domain reading guide](docs/agents/domain.md)
- [Internationalization rules](docs/i18n/README.md)
- [AGENTS.md](AGENTS.md)

## Disclaimer

`dsh-patch-pack` is a community project and is not affiliated with DeepSeek. Patches build on internal plugin source and APIs from DSH `0.4.0-alpha.1`. Later DSH versions may change those APIs. Before upgrading DSH, check each patch package's compatibility range and verify it in a test profile before using it in your daily environment.

## License

[MIT](./LICENSE). Patch packages derived from official plugin source retain the upstream LICENSE and copyright notices.
