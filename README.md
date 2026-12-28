<div align="center">

<img src="icon.svg" width="96" alt="dsh-patch-pack logo" />

# DSH Patch Pack

<!-- i18n:switcher -->

English | [简体中文](README.zh.md)
<!-- /i18n:switcher -->

A community patch pack for the built-in plugins of DeepSeek Harness. The main package is an ordinary DSH plugin. Its plugin page settings show the patch list, and each patch can be installed or restored.

[![Built with Vite+](https://img.shields.io/badge/Built%20with%20Vite%2B-646CFF?style=flat-square)](https://viteplus.dev)
[![TypeScript](https://img.shields.io/badge/Code-TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![DSH](https://img.shields.io/badge/DSH-0.4.0--rc.1-1F6FEB?style=flat-square)](https://github.com/deepseek-ai/deepseek-harness)
[![License](https://img.shields.io/badge/License-MIT-2EA043?style=flat-square)](./LICENSE)

</div>

## Why this repository exists

DeepSeek Harness ships the source of its built-in plugins with the package, so the community can fix issues that cannot wait for an official release. `dsh-patch-pack` turns these fixes into a patch list in the plugin page settings. Every patch is built on one exact official file baseline. Install applies the patch, and restore returns the original bytes.

## Core features

- **Patch list in the plugin page settings**: the main package shows every available patch and its current state.
- **Install and restore per patch**: install applies one patch; restore returns the original file bytes.
- **One shared baseline per file**: every patch edit is based on the unmodified original bytes of one official file, so patches compose by byte range.
- **Patch records in `$DSH_HOME/dsh-patch-pack`**: the install state and original file backups live there.

## Patch list

The patch list is generated from the patch packages when the main package builds.

| Patch                              | Official package                           | What it changes                                                                                                                    |
| ---------------------------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| Files page search, tab, and scroll | `@deepseek-ai/dsh-client-ui-sidebar-files` | Shows the files page search bar by default, replaces the page tab when a file opens, and centers the current file row in the tree. |
| Workspace menu Move to top         | `@deepseek-ai/dsh-client-ui-workspace`     | Adds a Move to top action to the Workspace menu.                                                                                   |
| Execution host SSH compatibility   | `@deepseek-ai/dsh-exec-host`               | Replaces the V8 wire serialization on execution hosts with a portable binary codec.                                                |

## How to use

1. Install the package into the profile you run DSH with (`--profile` is required; replace `web` with your profile name):

   ```sh
   dsh plugin --profile web add dsh-patch-pack
   ```

   This command installs `dsh-patch-pack` into the profile and activates the `dsh-patch-pack` bundle. For the desktop Electron profile, install `dsh-patch-pack` from the Plugins page inside the desktop app (`desktop` is managed exclusively by the Electron application and is rejected by the CLI).

2. Open the DSH Plugins page, find `DSH Patch Pack` (`DSH 补丁包`) and open its page.
3. Find a patch in the patch list and click **Install**, then restart DSH to make it take effect. Click **Restore** to return the official files to their original bytes, then restart DSH again.

When developing from a local checkout, run `vp install && vp run -r build`, then install it with `dsh plugin --profile web add link:$(pwd)` or install and restore a patch from the checkout with `vpx tools/patch.ts install <patch-id>` and `vpx tools/patch.ts restore <patch-id>` (pass `--install-dir <dir>` when `DSH_INSTALL_DIR` is not set).

Installing a patch from the Plugins page writes to `$DSH_INSTALL_DIR/node_modules/@deepseek-ai/`, or to the matching package directory beside `@deepseek-ai/dsh` when the installation hoists its `node_modules` packages (such as the Desktop runtime). The install state and the original file bytes are kept in `$DSH_HOME/dsh-patch-pack`. Packaged Desktop builds store official packages inside the read-only `app.asar` archive; the panel disables install buttons in that environment and explains why. Use an unpacked runtime or apply changes from a writable checkout instead. The HTTP routes use `ctx.connection.fetch.register` (the `Connection` API registry) rather than `webServer` resource routes, which only accept `GET` and `HEAD`.

## Compatibility

The patches target DeepSeek Harness `0.4.0-rc.1`. Installing a patch requires the installed DSH version to match the version the patch declares.

## Documentation

- [Contributing guide](CONTRIBUTING.md)
- [Architecture reference](docs/ARCHITECTURE.md)
- [Internationalization guide](docs/i18n/README.md)
- [Releasing guide](docs/RELEASING.md)

## Disclaimer

`dsh-patch-pack` is a community project and is not affiliated with DeepSeek. The patches are based on the internal plugin source and interfaces of DSH `0.4.0-rc.1`; later DSH versions may change these interfaces. Before upgrading DSH, check the compatibility range of the patch package and verify in a test installation before using it in daily work.

## License

[MIT](./LICENSE). Patch packages derived from the official plugin source also keep the upstream LICENSE and copyright notice.
