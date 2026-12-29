# @dsh-patch-pack/dsh-client-ui-workspace

<!-- i18n:switcher -->

English | [简体中文](DETAIL.zh.md)
<!-- /i18n:switcher -->

<!-- scope:summary:start -->

This community bundle replaces the official `@deepseek-ai/dsh-client-ui-workspace`, keeping their configuration fields and workflows unchanged while adding the improvements below.
<!-- scope:summary:end -->

## Features

<!-- features:table:start -->

| Feature         | What it does                                                                   |
| --------------- | ------------------------------------------------------------------------------ |
| **Move to top** | Add a Move to top action to the Workspace menu in both flat and tree grouping. |

<!-- features:table:end -->

## Background

In the official sidebar, Workspace order can only be changed by dragging rows. When a Workspace sits near the bottom of a long list, moving it to the top takes a long, imprecise drag, and the right-click menu has no shortcut for reordering.

## Limitations

- In Workspace Tree grouping, a Workspace moves only among its siblings and is never moved to another parent.
- Reordering requires the same permission that dragging uses. Accounts without that permission do not see the menu item.
- The moved position applies to manual ordering; if your view is sorted by last-updated time, time-based sorting still wins until you switch back to manual order.
