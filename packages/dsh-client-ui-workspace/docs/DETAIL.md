# Workspace menu Move to top

<!-- i18n:switcher -->

English | [简体中文](DETAIL.zh.md)
<!-- /i18n:switcher -->

Replacement bundle for `@deepseek-ai/dsh-client-ui-workspace`. This is a community package, not an official DeepSeek Harness release.

## What it changes

In DeepSeek Harness `0.4.0-rc.1`, moving a Workspace to the top of a long sidebar list requires dragging its row. This bundle adds **Move to top** to the Workspace context menu.

- `src/client/features/move-to-top.ts` registers a menu action at order `150` that calls `workspaces.insertBefore(workspaceId, anchor)`.
- Flat grouping moves the Workspace to the top of all Workspaces. Workspace Tree grouping moves it to the top of its sibling group under the same parent.
- The action is hidden when the Workspace is already first or the Peer lacks `workspace/insertBefore` access. Failures show a localized notice.
- `src/client/index.ts` registers the menu contribution and its icon. `src/client/locales.ts` adds the action label in all shipped dictionaries.

## Install and usage

1. Install `dsh-patch-pack` in your DSH profile.
2. Open **Plugins**, open the **DSH Patch Pack** detail page, and click **Install** on this bundle.
3. Use the switch to enable or disable it, **Update** to upgrade, or **Uninstall** to remove it.

With HMR enabled, changes apply without restarting. Disabling or uninstalling restores the official `ui-workspace` row.

## Configuration and compatibility

The official `Config` schema and defaults are unchanged. The main `dsh-patch-pack` bundle keeps the official row disabled and synchronizes `config` between the official row and this replacement row in both directions. Bundle order in `dsh.profile.bundles` does not matter.

This release is built for DeepSeek Harness `0.4.0-rc.1`.

## Limitations

- In Workspace Tree grouping, the action moves a Workspace only within its current sibling group.
- The menu action requires `workspace/insertBefore` permission.

## Source and license

Forked from `@deepseek-ai/dsh-client-ui-workspace` `0.4.0-rc.1` (MIT, see `LICENSE`). `README.md` and `README.zh.md` are the original upstream documents. Upstream provenance is recorded in the repository's root `patches.json` and `patches/dsh-client-ui-workspace/`.
