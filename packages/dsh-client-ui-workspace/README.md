# Workspace menu Move to top patch

<!-- i18n:switcher -->

English | [简体中文](README.zh.md)
<!-- /i18n:switcher -->

## Summary

Community patch for `@deepseek-ai/dsh-client-ui-workspace`. It adds **Move to top** to the Workspace row menu so a Workspace at the bottom moves to the top without dragging. This is a community patch, not an official DeepSeek Harness release.

## Issue and cause

In DeepSeek Harness `0.4.0-alpha.1`, Workspaces are ordered on the Host and reordered by dragging a row in the sidebar. A Workspace at the bottom of a long list needs a long drag to reach the top. The Workspace menu offers Edit, reveal, archive all sessions, and Delete, but no direct reorder action.

## What the patch changes

- `src/client/patch/move-to-top.ts` adds a Workspace menu contribution at order `150` with the action label **Move to top**.
- The action calls `workspaces.insertBefore(workspaceId, anchor)`, where `anchor` is the first visible sibling in Host order.
- Flat grouping treats every Workspace as a sibling. Workspace Tree grouping moves a Workspace to the top of its sibling group under the nearest registered ancestor, matching the drag rule.
- The action is hidden when the Workspace is already first, when the target is unknown, or when the current Peer lacks `workspace/insertBefore` access. A Host refusal appears as a localized menu failure notice.
- The action uses the existing `contextMenu.icon` seat with the `workspace.moveToTop` key and adds UI copy for every dictionary the package ships.

| Official row   | Official plugin                        | Patch row            | Patch plugin                              |
| -------------- | -------------------------------------- | -------------------- | ----------------------------------------- |
| `ui-workspace` | `@deepseek-ai/dsh-client-ui-workspace` | `patch-ui-workspace` | `@dsh-patch-pack/dsh-client-ui-workspace` |

## Install and enable

1. Build the workspace and install this patch package into the target DSH profile.

```sh
vp run -r build
dsh plugin --profile <profile> add ./packages/dsh-client-ui-workspace
```

2. After installation, the patch layer disables the official row and the patch row is disabled by default, so neither Workspace UI implementation runs. Enable the patch row before using the Workspace UI.
3. Enable the patch row in the Plugins page, or add the override to the profile `cordis.patch.yml`.

```yaml
- id: patch-ui-workspace
  disabled: false
```

4. To return to the official implementation, disable or remove this patch package. You can also disable the patch row and enable the official row; never enable an official row and its patch row at the same time.

## Configuration

The patch row keeps the upstream `Config` fields and defaults. Because the row id changes, configuration written for the official row does not migrate automatically. Copy the existing configuration block to the patch row id with every field restated.

| Row                  | Config fields     |
| -------------------- | ----------------- |
| `patch-ui-workspace` | `recentViewLimit` |

## Differences from upstream

This package is synchronized from the installed DeepSeek Harness `0.4.0-alpha.1` package and keeps the upstream file layout where possible.

| Upstream package                       | Local files                       | Change                                                             |
| -------------------------------------- | --------------------------------- | ------------------------------------------------------------------ |
| `@deepseek-ai/dsh-client-ui-workspace` | `src/client/index.ts`             | Register the Move to top contribution and its icon                 |
| `@deepseek-ai/dsh-client-ui-workspace` | `src/client/locales.ts`           | Add the menu label and failure notice in every shipped dictionary  |
| `@deepseek-ai/dsh-client-ui-workspace` | `src/client/patch/move-to-top.ts` | New patch module with the menu contribution and anchor calculation |

The package manifest, `cordis.patch.yml`, and the client bundle wrapper are new community metadata. The client bundle is built by `tools/client-bundle.ts` from the same source tree. `upstream.json` records the synchronized package, row, and file hashes.

## Verification

Run the repository checks:

```sh
vp check
vpx tools/i18n.ts verify
vp run -r test
vp run -r build
```

Tests cover the flat and tree anchors, permission and already-first hiding, Host request arguments, failure feedback, and the built client bundle registration contract. Test profile verification covers default-off composition, enabling the patch row, and returning to the official row.

## Known limitations

- The action moves to the top of the visible sibling order; in Workspace Tree grouping it does not move a Workspace out of its directory hierarchy.
- The menu action requires `workspace/insertBefore` access, which the Host grants to the owner only.
- The patch package replaces the whole official `ui-workspace` row, so it must be resynchronized after an upstream release.
- Do not enable the official row and its patch row at the same time; both would register the same slots and services.

## Upstream provenance and license

Synchronized from DeepSeek Harness `0.4.0-alpha.1` `@deepseek-ai/dsh-client-ui-workspace`, licensed under MIT. The upstream license is kept in `LICENSE`; `upstream.json` records the source version, replaced row, and file hashes.
