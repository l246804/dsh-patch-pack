# Workspace menu Move to top

<!-- i18n:switcher -->

English | [简体中文](DETAIL.zh.md)
<!-- /i18n:switcher -->

Replaces the official `@deepseek-ai/dsh-client-ui-workspace` bundle with an enhanced sidebar Workspace list. Adds a one-click **Move to top** action to the Workspace context menu, so you never have to drag a Workspace across a long sidebar again.

## The problem

In the official sidebar, Workspace order can only be changed by dragging rows. When a Workspace sits near the bottom of a long list, moving it to the top means a long, imprecise drag, and the Workspace context menu has no reordering shortcut.

## What it does

- Adds **Move to top** to the Workspace right-click menu, right below **Edit workspace…**, with its own icon and translations in all supported languages.
- Clicking it moves the Workspace straight to the top and saves the new order:
  - **Flat grouping**: moves to the very top of the Workspace list.
  - **Workspace Tree grouping**: moves to the top of its sibling group under the same parent Workspace.
- Hides the entry when the Workspace is already first or when you do not have permission to reorder it, so the menu stays clean.
- Shows a localized error notice in the sidebar if the Host fails to apply the reorder.

## Limitations

- In Workspace Tree grouping, a Workspace moves only among its siblings and is never reparented.
- Moving a Workspace requires the same permission that dragging uses.
- The new position applies to manual ordering; if your view is sorted by last-updated time, time-based sorting takes precedence until you switch back to manual order.
