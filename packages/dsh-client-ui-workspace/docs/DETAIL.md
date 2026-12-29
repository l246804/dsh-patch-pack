<!-- i18n:no-switcher -->

Community replacement for the official `@deepseek-ai/dsh-client-ui-workspace` bundle. It replaces the sidebar Workspace list behavior only and is not an official DeepSeek Harness release.

## The problem

In the official sidebar, Workspaces are ordered by dragging their rows. Moving a Workspace near the bottom of a long list to the top takes a long drag, and the Workspace menu offers no shortcut for it.

## What changes

- **Move to top** appears in the menu of a Workspace row, between **Edit workspace…** and **Archive all sessions**, with its own icon and localized label.
- Clicking it moves the Workspace to the front of its visible sibling order and saves the new order:
  - In flat list grouping, it moves above all other Workspaces.
  - In Workspace Tree grouping, it moves above its siblings under the same parent Workspace without changing its parent.
- The entry stays hidden when the Workspace is already at the top of its group or your account does not have permission to reorder Workspaces.
- If the move fails on the Host, a localized failure notice appears in the sidebar.

## Configuration and restore

This bundle adds no configuration fields; official settings and defaults stay unchanged. While it is enabled, the main `dsh-patch-pack` bundle keeps the two plugins' settings synchronized in both directions and keeps the official row inactive so the two never conflict.

Disabling or uninstalling this bundle turns off **Move to top** and re-enables the official Workspace list plugin. Your Workspaces, folders, and current order are kept.

## Scope and limitations

- Moving to top reorders within the current hierarchy only; it never moves a child Workspace out of its parent.
- Reordering requires the same permission that dragging uses. Accounts without that permission do not see the entry.
- Manual ordering applies only to manual view preferences; switching to last-updated sorting orders Workspaces by time as usual.
