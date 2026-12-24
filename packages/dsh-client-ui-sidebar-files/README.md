# Files page search, tab, and scroll patch

<!-- i18n:switcher -->

English | [简体中文](README.zh.md)
<!-- /i18n:switcher -->

## Summary

Community patch for `@deepseek-ai/dsh-client-ui-sidebar-files`. It shows the files page search bar by default, makes a file opened from the files page replace the page tab, and centers the current file row in the tree when a file tab is activated. This is a community patch, not an official DeepSeek Harness release.

## Issue and cause

In DeepSeek Harness `0.4.0-alpha.1`, the files page opens with its search bar collapsed, while the navigator beside a preview always shows its search bar. Opening a file from the files page also opens a new tab and leaves the files page in place, while the guide page replaces itself with the chosen entry. When a file tab is activated, its row is scrolled into the tree list only far enough to become visible, which leaves it at the bottom edge.

## What the patch changes

- `src/client/patch/files-page-defaults.ts` defines the two choices: the initial search-bar state and the placement for a file opened from the files page.
- `src/client/store.ts` seeds a pane's `searchBarOpen` state from that default, so the files page shows its search bar from its first opening.
- `src/client/FilesBody.tsx` passes `replaceTab: true` to `tab.actions.openResource`, so the opened file takes the files page tab slot and the page closes.
- Content already open in another tab is revealed without closing the files page. The page search toggle still hides the bar and keeps the query and results.
- `src/client/face.ts` scrolls the current file row with the `CURRENT_FILE_SCROLL` options from `src/client/patch/current-file-scroll.ts`: `block: 'center'` and `inline: 'nearest'`. Activating a file tab puts its row in the middle of the tree list.

| Official row       | Official plugin                            | Patch row                | Patch plugin                                  |
| ------------------ | ------------------------------------------ | ------------------------ | --------------------------------------------- |
| `ui-sidebar-files` | `@deepseek-ai/dsh-client-ui-sidebar-files` | `patch-ui-sidebar-files` | `@dsh-patch-pack/dsh-client-ui-sidebar-files` |

## Install and enable

1. Build the workspace and install this patch package into the target DSH profile.

```sh
vp run -r build
dsh plugin --profile <profile> add ./packages/dsh-client-ui-sidebar-files
```

2. After installation, the patch layer disables the official row and the patch row is disabled by default. Enable the patch row to use the files page.
3. Enable the patch row in the Plugins page, or add the override to the profile `cordis.patch.yml`.

```yaml
- id: patch-ui-sidebar-files
  disabled: false
```

4. To return to the official implementation, disable or remove this patch package. You can also disable the patch row and enable the official row; never enable an official row and its patch row at the same time.

## Configuration

The upstream plugin has no configuration fields and this patch keeps that: the patch row needs no config. The row id still changes from `ui-sidebar-files` to `patch-ui-sidebar-files`, so any config written for the official row does not follow it.

## Differences from upstream

This package is synchronized from the installed DeepSeek Harness `0.4.0-alpha.1` package and keeps the upstream file layout where possible.

| Upstream package                           | Local files                               | Change                                            |
| ------------------------------------------ | ----------------------------------------- | ------------------------------------------------- |
| `@deepseek-ai/dsh-client-ui-sidebar-files` | `src/client/store.ts`                     | Seed `searchBarOpen` as true for a new pane       |
| `@deepseek-ai/dsh-client-ui-sidebar-files` | `src/client/FilesBody.tsx`                | Open a file with `replaceTab: true` from the page |
| `@deepseek-ai/dsh-client-ui-sidebar-files` | `src/client/patch/files-page-defaults.ts` | New patch module holding the two defaults         |
| `@deepseek-ai/dsh-client-ui-sidebar-files` | `src/client/face.ts`                      | Center the current file row in the tree           |
| `@deepseek-ai/dsh-client-ui-sidebar-files` | `src/client/patch/current-file-scroll.ts` | New patch module holding the scroll options       |

The package manifest, `cordis.patch.yml`, and the client bundle wrapper are new community metadata. The client bundle is built by `tools/client-bundle.ts` from the same source tree. `upstream.json` records the synchronized package, row, and file hashes.

## Verification

Run the repository checks:

```sh
vp check
vpx tools/i18n.ts verify
vp run -r test
vp run -r build
```

Tests cover the default search-bar state, the files page toggle, the replacement placement for docked and floating files pages, the centered current-row scroll, and the built client bundle contract. Test profile verification covers default-off composition, enabling the patch row, and returning to the official row.

## Known limitations

- The search bar starts shown in every new pane. The pane remembers a reader's hide choice until the pane is torn down, and does not persist it.
- The patch package replaces the whole official row, so it must be resynchronized after an upstream release.
- Do not enable the official row and its patch row at the same time; both would register the same tab type and factories.

## Upstream provenance and license

Synchronized from DeepSeek Harness `0.4.0-alpha.1` `@deepseek-ai/dsh-client-ui-sidebar-files`, licensed under MIT. The upstream license is kept in `LICENSE`; `upstream.json` records the source version, replaced row, and file hashes.
