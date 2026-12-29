<div align="center">

<img src="icon.svg" width="96" alt="dsh-patch-pack logo" />

# DSH Patch Pack

<!-- i18n:switcher -->

English | [简体中文](README.zh.md)
<!-- /i18n:switcher -->

A community plugin pack for the built-in plugins of DeepSeek Harness. The main package is a DSH bundle plugin. Its plugin detail page shows a Plugin list that installs, enables, updates and removes standalone replacement bundles through the built-in DSH `pluginManager`.

[![Built with Vite+](https://img.shields.io/badge/Built%20with%20Vite%2B-646CFF?style=flat-square)](https://viteplus.dev)
[![TypeScript](https://img.shields.io/badge/Code-TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![DSH](https://img.shields.io/badge/DSH-0.4.0--rc.1-1F6FEB?style=flat-square)](https://github.com/deepseek-ai/deepseek-harness)
[![License](https://img.shields.io/badge/License-MIT-2EA043?style=flat-square)](./LICENSE)

</div>

## Why this repository exists

DeepSeek Harness ships the source of its built-in plugins with the package, so the community can fix issues that cannot wait for an official release. `dsh-patch-pack` packages each fix as a standalone DSH bundle plugin. A bundle disables the official Loader row for that feature and inserts its own row. No file in `$DSH_INSTALL_DIR` is changed and no `app.asar` edit is needed, so packaged desktop builds work.

## Core features

- **Plugin list on the plugin detail page**: the main package adds a Plugin list panel to the official plugin detail page for the DSH Patch Pack bundle.
- **Standalone replacement bundles**: every feature is its own DSH bundle plugin package under `packages/<name>`, downloaded from npm only when you choose it.
- **Install, enable, update and uninstall**: every action calls the built-in `pluginManager` and shares its permission and compatibility checks.
- **No installation-file edits**: a bundle only disables an official Loader row and inserts its own row. No file in `$DSH_INSTALL_DIR` is changed and no `app.asar` edit is needed.

## Plugin list

The list is derived from `patches.json` into `src/catalog.ts` (`CATALOG`). For an installed package, the title, description and icon come first from `BundleInfo.meta`, which is read from the package's `locale/<code>.json` and `icon.svg`. Each child package is built from official npm sources plus minimal patches: upstream READMEs and unchanged files stay byte-identical, patch notes are served through the official `meta.detail` field, and provenance plus patches live in root `patches.json` and `patches/`.

| Replacement bundle | Package                                       | Official package                                                        | What it changes                                                                     |
| ------------------ | --------------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Files panel        | `@dsh-patch-pack/dsh-client-ui-sidebar-files` | `@deepseek-ai/dsh-client-ui-sidebar-files`                              | Search bar open by default; replace page tab on open; center active file in tree.   |
| Workspace list     | `@dsh-patch-pack/dsh-client-ui-workspace`     | `@deepseek-ai/dsh-client-ui-workspace`                                  | Move to top.                                                                        |
| Execution hosts    | `@dsh-patch-pack/dsh-exec-host`               | `@deepseek-ai/dsh-exec-host`<br>`@deepseek-ai/dsh-exec-host-ssh-config` | Replaces the V8 wire serialization on execution hosts with a portable binary codec. |

## How to use

1. Install the main package into the profile you run DSH with (`--profile` is required; replace `web` with your profile name):

   ```sh
   dsh plugin --profile web add dsh-patch-pack@beta
   ```

   The `beta` tag points to the `0.2.0` series built on the official plugin manager, while `latest` still points to the legacy `0.1.1` line that rewrote installation file bytes. Do not mix the two architectures. This command installs `dsh-patch-pack` into the profile and activates its bundle. If you previously installed `0.1.x`, run its restore action to revert official installation files before switching to `0.2.0`. For the desktop Electron profile, install `dsh-patch-pack` version `0.2.0` or later from the Plugins page inside the desktop app (`desktop` is managed exclusively by the Electron application and is rejected by the CLI).

2. Open the DSH Plugins page, find `DSH Patch Pack` and open its detail page.

3. In the Plugin list, click **Install** for a bundle. Installation writes an exact version into the profile `package.json` `dependencies`, adds the bundle to `dsh.profile.bundles`, and the Loader then loads its `cordis.patch.yml` to take over the official row. The main package keeps a managed disable block at the end of the profile `cordis.patch.yml` (independent of bundle order) and syncs configuration in both directions between official and replacement rows (editing either side updates the other). With HMR enabled the change applies immediately; otherwise the panel shows a restart banner and you restart DSH. Click **Check for updates** and **Update** to upgrade a bundle, or **Uninstall** to remove it and restore the official plugin. Use the switch to enable or disable a bundle.

When developing from a local checkout, run `vp install && vp run -r build`, then install the main package with `dsh plugin --profile web add link:$(pwd)` and a bundle package with `dsh plugin --profile web add link:$(pwd)/packages/<name>`.

Install state is read only from `pluginManager.listBundles({ names })` and listens to the `plugin-manager/changed` and `plugin-manager/install-log` events. It has no HTTP route, no state file and no baseline backup. All management operations go through the official `pluginManager`, which checks Host owner or management permission, the `engines.dsh` compatibility precheck and a mutex. Because the bundle packages are standard DSH bundles, they also appear under My plugins on the official Plugins page, where enabling, disabling and uninstalling shares the same profile state.

## Compatibility

The bundles target DeepSeek Harness `0.4.0-rc.1`. `pluginManager` reads each bundle's `engines.dsh` and refuses an incompatible version before install.

## Documentation

- [Contributing guide](CONTRIBUTING.md)
- [Architecture reference](docs/ARCHITECTURE.md)
- [Internationalization guide](docs/i18n/README.md)
- [Releasing guide](docs/RELEASING.md)

## Disclaimer

`dsh-patch-pack` is a community project and is not affiliated with DeepSeek. The replacement bundles are based on the internal plugin source and interfaces of DSH `0.4.0-rc.1`; later DSH versions may change these interfaces. Before upgrading DSH, check the compatibility range of the bundle package and verify in a test installation before using it in daily work.

## License

[MIT](./LICENSE). Replacement bundles derived from the official plugin source also keep the upstream LICENSE and copyright notice.
