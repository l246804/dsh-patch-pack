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

`dsh-patch-pack` is not published to npm yet. Install it from a local checkout of this repository; after its packages are published to npm, `dsh plugin --profile <name> add dsh-patch-pack` works directly.

1. Clone this repository, then build the packages and generate the patch list:

   ```sh
   vp install
   vp run -r build
   ```

2. Install the checkout into the profile you run DSH with (`--profile` is required; replace `web` with your profile name):

   ```sh
   dsh plugin --profile web add link:$(pwd)
   ```

   For the desktop Electron profile, use `--profile desktop` after initializing it once in the desktop app and quitting the app. This command links the checkout into the profile and activates the `dsh-patch-pack` bundle. Do not use `dsh plugin add ...` without `--profile`, and do not pass a `github:` spec or a plain directory path without `link:`: the subpackage dependencies use `workspace:*`, which pnpm resolves only in the checkout or through `link:`.

   Developers working on the repository itself can install and restore from that checkout's shell environment with `vpx tools/patch.ts install <patch-id>` and `vpx tools/patch.ts restore <patch-id>`; pass `--install-dir <dir>` when `DSH_INSTALL_DIR` is not set.

3. Open the DSH Plugins page, find `DSH Patch Pack` (`DSH 补丁包`) and open its page.
4. Find a patch in the patch list and click **Install**, then restart DSH to make it take effect. Click **Restore** to return the official files to their original bytes, then restart DSH again.

Installing a patch from the Plugins page writes to `$DSH_INSTALL_DIR/node_modules/@deepseek-ai/`, where the running profile resolves its official packages. The install state and the original file bytes are kept in `$DSH_HOME/dsh-patch-pack`. A packaged desktop app's resources may be read-only; if patching there fails, check write permission on that directory or apply the checkout with the command-line tool against a writable installation.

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
