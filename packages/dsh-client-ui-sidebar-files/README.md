# Files page search, tab, and scroll replacement bundle

<!-- i18n:switcher -->

English | [简体中文](README.zh.md)
<!-- /i18n:switcher -->

## Summary

Community replacement bundle for `@deepseek-ai/dsh-client-ui-sidebar-files`. It shows the files page search bar by default, makes a file opened from the files page replace the page tab, and centers the current file row in the tree when a file tab is activated. This is a community replacement bundle, not an official DeepSeek Harness release.

## Issue and cause

In DeepSeek Harness `0.4.0-rc.1`, the files page opens with its search bar collapsed, while the navigator beside a preview always shows its search bar. Opening a file from the files page also opens a new tab and leaves the files page in place, while the guide page replaces itself with the chosen entry. When a file tab is activated, its row is scrolled into the tree list only far enough to become visible, which leaves it at the bottom edge.

## What the bundle changes

- `src/client/features/files-page-defaults.ts` defines the two choices: the initial search-bar state and the placement for a file opened from the files page.
- `src/client/store.ts` seeds a pane's `searchBarOpen` state from that default, so the files page shows its search bar from its first opening.
- `src/client/FilesBody.tsx` passes `replaceTab: true` to `tab.actions.openResource`, so the opened file takes the files page tab slot and the page closes.
- Content already open in another tab is revealed without closing the files page. The page search toggle still hides the bar and keeps the query and results.
- `src/client/face.ts` scrolls the current file row with the `CURRENT_FILE_SCROLL` options from `src/client/features/current-file-scroll.ts`: `block: 'center'` and `inline: 'nearest'`. Activating a file tab puts its row in the middle of the tree list.

## Install and enable

1. Install the `dsh-patch-pack` bundle in your DSH profile as described in the root [README](../../README.md#how-to-use).
2. Open the DSH Plugins page, open the `DSH Patch Pack` detail page, and find this bundle in the Plugin list.
3. Click **Install**. With HMR enabled the bundle applies immediately; otherwise restart DSH as the panel asks.
4. Use the switch to disable or re-enable this bundle, **Update** to upgrade it, or **Uninstall** to remove it. Disabling or uninstalling restores the official row.

From a checkout, run `vp install && vp run -r build` in the repository root and add this bundle with `dsh plugin --profile web add link:$(pwd)/packages/dsh-client-ui-sidebar-files`.

## Configuration

The official row's `Config` fields and defaults stay as they are, with no migration.

## Differences from upstream

This package is synchronized from the installed DeepSeek Harness `0.4.0-rc.1` package and keeps the upstream file layout where possible.

| Upstream package                           | Local files                                  | Change                                            |
| ------------------------------------------ | -------------------------------------------- | ------------------------------------------------- |
| `@deepseek-ai/dsh-client-ui-sidebar-files` | `src/client/store.ts`                        | Seed `searchBarOpen` as true for a new pane       |
| `@deepseek-ai/dsh-client-ui-sidebar-files` | `src/client/FilesBody.tsx`                   | Open a file with `replaceTab: true` from the page |
| `@deepseek-ai/dsh-client-ui-sidebar-files` | `src/client/features/files-page-defaults.ts` | New feature module holding the two defaults       |
| `@deepseek-ai/dsh-client-ui-sidebar-files` | `src/client/face.ts`                         | Center the current file row in the tree           |
| `@deepseek-ai/dsh-client-ui-sidebar-files` | `src/client/features/current-file-scroll.ts` | New feature module holding the scroll options     |

The replacement bundle is a full source copy of the official package. The client bundle is built by `tools/client-bundle.ts` from the same source tree. `cordis.patch.yml` disables the official `ui-sidebar-files` row and inserts the `patch-pack-ui-sidebar-files` row; `locale/en.json` and `locale/zh.json` carry the title and description shown in the Plugin list. `upstream.json` records the synchronized package and source file digests.

## Verification

Run the full repository gate:

```sh
vp run verify
```

This runs the package tests for the search defaults, page tab replacement, scrolling options and the built bundle. A real install in a profile with an isolated `DSH_HOME` uses `pluginManager` to install, disable and uninstall this bundle and confirms the official row is taken over and restored.

## Known limitations

- The search bar starts shown in every new pane. The pane remembers a reader's hide choice until the pane is torn down, and does not persist it.
- The bundle is bound to an exact DSH version, so it must be resynchronized after an upstream release.

## Upstream provenance and license

Synchronized from DeepSeek Harness `0.4.0-rc.1` `@deepseek-ai/dsh-client-ui-sidebar-files`, licensed under MIT. The upstream license is kept in `LICENSE`; `upstream.json` records the source version and file hashes.
