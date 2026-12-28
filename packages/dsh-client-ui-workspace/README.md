# Workspace menu Move to top replacement bundle

<!-- i18n:switcher -->

English | [简体中文](README.zh.md)
<!-- /i18n:switcher -->

## Summary

Community replacement bundle for `@deepseek-ai/dsh-client-ui-workspace`. It adds **Move to top** to the Workspace row menu so a Workspace at the bottom moves to the top without dragging. This is a community replacement bundle, not an official DeepSeek Harness release.

## Issue and cause

In DeepSeek Harness `0.4.0-rc.1`, Workspaces are ordered on the Host and reordered by dragging a row in the sidebar. A Workspace at the bottom of a long list needs a long drag to reach the top. The Workspace menu offers Edit, archive all sessions, and Delete, but no direct reorder action.

## What the bundle changes

- `src/client/features/move-to-top.ts` adds a Workspace menu contribution at order `150` with the action label **Move to top**.
- The action calls `workspaces.insertBefore(workspaceId, anchor)`, where `anchor` is the first visible sibling in Host order.
- Flat grouping treats every Workspace as a sibling. Workspace Tree grouping moves a Workspace to the top of its sibling group under the nearest registered ancestor, matching the drag rule.
- The action is hidden when the Workspace is already first, when the target is unknown, or when the current Peer lacks `workspace/insertBefore` access. A Host refusal appears as a localized menu failure notice.
- The action registers its icon in the `contextMenu.icon` slot under the `workspace.moveToTop` icon key and adds UI copy for every dictionary the package ships.

## Install and enable

1. Install the `dsh-patch-pack` bundle in your DSH profile as described in the root [README](../../README.md#how-to-use).
2. Open the DSH Plugins page, open the `DSH Patch Pack` detail page, and find this bundle in the Plugin list.
3. Click **Install**. With HMR enabled the bundle applies immediately; otherwise restart DSH as the panel asks.
4. Use the switch to disable or re-enable this bundle, **Update** to upgrade it, or **Uninstall** to remove it. Disabling or uninstalling restores the official row.

From a checkout, run `vp install && vp run -r build` in the repository root and add this bundle with `dsh plugin --profile web add link:$(pwd)/packages/dsh-client-ui-workspace`.

## Configuration

The official row's `Config` fields and defaults stay as they are, with no migration.

## Differences from upstream

This package is synchronized from the installed DeepSeek Harness `0.4.0-rc.1` package and keeps the upstream file layout where possible.

| Upstream package                       | Local files                          | Change                                                               |
| -------------------------------------- | ------------------------------------ | -------------------------------------------------------------------- |
| `@deepseek-ai/dsh-client-ui-workspace` | `src/client/index.ts`                | Register the Move to top contribution and its icon                   |
| `@deepseek-ai/dsh-client-ui-workspace` | `src/client/locales.ts`              | Add the menu label and failure notice in every shipped dictionary    |
| `@deepseek-ai/dsh-client-ui-workspace` | `src/client/features/move-to-top.ts` | New feature module with the menu contribution and anchor calculation |

The replacement bundle is a full source copy of the official package. The client bundle is built by `tools/client-bundle.ts` from the same source tree. `cordis.patch.yml` disables the official `ui-workspace` row and inserts the `patch-pack-ui-workspace` row; `locale/en.json` and `locale/zh.json` carry the title and description shown in the Plugin list. `upstream.json` records the synchronized package and source file digests.

## Verification

Run the full repository gate:

```sh
vp run verify
```

This runs the package tests for anchor selection, access checks, locale dictionaries and the built bundle. A real install in a profile with an isolated `DSH_HOME` uses `pluginManager` to install, disable and uninstall this bundle and confirms the official row is taken over and restored.

## Known limitations

- The action moves to the top of the visible sibling order; in Workspace Tree grouping it does not move a Workspace out of its directory hierarchy.
- The menu action requires `workspace/insertBefore` access, which the Host grants to the owner only.
- The bundle is bound to an exact DSH version, so it must be resynchronized after an upstream release.

## Upstream provenance and license

Synchronized from DeepSeek Harness `0.4.0-rc.1` `@deepseek-ai/dsh-client-ui-workspace`, licensed under MIT. The upstream license is kept in `LICENSE`; `upstream.json` records the source version and file hashes.
