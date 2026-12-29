# Files page search, tab, and scroll

<!-- i18n:switcher -->

English | [简体中文](DETAIL.zh.md)
<!-- /i18n:switcher -->

Replacement bundle for `@deepseek-ai/dsh-client-ui-sidebar-files`. This is a community package, not an official DeepSeek Harness release.

## What it changes

In DeepSeek Harness `0.4.0-rc.1`, the files page opens with its search bar hidden, opens files in new tabs instead of replacing the page, and scrolls the active file row only just into view.

- `src/client/features/files-page-defaults.ts` sets the initial search bar state and open placement in one place.
- `src/client/store.ts` starts new panes with `searchBarOpen` enabled. Hiding the bar for a pane still works for that pane's lifetime.
- `src/client/FilesBody.tsx` opens a file with `replaceTab: true`, so the file replaces the files page tab. Files already open elsewhere are still revealed normally.
- `src/client/face.ts` and `src/client/features/current-file-scroll.ts` scroll the current file row to the center of the tree (`block: 'center'`, `inline: 'nearest'`).

## Install and usage

1. Install `dsh-patch-pack` in your DSH profile.
2. Open **Plugins**, open the **DSH Patch Pack** detail page, and click **Install** on this bundle.
3. Use the switch to enable or disable it, **Update** to upgrade, or **Uninstall** to remove it.

With HMR enabled, changes apply without restarting. Disabling or uninstalling restores the official `ui-sidebar-files` row.

## Configuration and compatibility

The official `Config` schema and defaults are unchanged. The main `dsh-patch-pack` bundle keeps the official row disabled and synchronizes `config` between the official row and this replacement row in both directions. Bundle order in `dsh.profile.bundles` does not matter.

This release is built for DeepSeek Harness `0.4.0-rc.1`.

## Limitations

- The search bar preference is not persisted across sidebar pane teardowns.

## Source and license

Forked from `@deepseek-ai/dsh-client-ui-sidebar-files` `0.4.0-rc.1` (MIT, see `LICENSE`). `README.md` and `README.zh.md` are the original upstream documents. Upstream provenance is recorded in the repository's root `patches.json` and `patches/dsh-client-ui-sidebar-files/`.
