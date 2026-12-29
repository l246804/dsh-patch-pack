# @dsh-patch-pack/dsh-client-ui-sidebar-files

<!-- i18n:switcher -->

English | [简体中文](DETAIL.zh.md)
<!-- /i18n:switcher -->

<!-- scope:summary:start -->

This community bundle replaces the official `@deepseek-ai/dsh-client-ui-sidebar-files`, keeping their configuration fields and workflows unchanged while adding the improvements below.
<!-- scope:summary:end -->

## Features

<!-- features:table:start -->

| Feature                        | What it does                                                                                         |
| ------------------------------ | ---------------------------------------------------------------------------------------------------- |
| **Search bar open by default** | Every file tree pane starts with its search bar expanded so you can type right away.                 |
| **Replace page tab on open**   | Opening a file from the files page replaces that page's tab instead of stacking new tabs.            |
| **Center active file in tree** | Switching to a file tab scrolls its row to the middle of the tree so neighboring files stay visible. |

<!-- features:table:end -->

## Background

The official files page puts small friction in front of everyday tasks. The search bar starts collapsed on the files page even though it is expanded beside previews. Opening a file leaves the files page open in its own tab, so tabs pile up. Switching to an open file tab scrolls its row only just into view, usually against the bottom edge where surrounding files are hidden.

## Limitations

- Search bar visibility is remembered only while a pane stays open; reopening a closed pane starts expanded again.
- Clicking a file that is already open in another tab brings that tab to the front instead of replacing the files page.
