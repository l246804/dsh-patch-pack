<!-- i18n:no-switcher -->

Community replacement for the official `@deepseek-ai/dsh-client-ui-sidebar-files` bundle. It replaces the Workspace files page and preview file tree behavior only and is not an official DeepSeek Harness release.

## The problem

In the official files page, three behaviors interrupt browsing:

- The search bar starts collapsed on the files page even though it is expanded beside file previews.
- Opening a file from the files page opens a new tab and leaves the files page open, so tabs accumulate quickly.
- Activating a file tab scrolls its row in the file tree only to the nearest edge, often leaving it pinned at the bottom of the list.

## What changes

- **Search bar open by default**: each pane's file tree starts with its search bar expanded. Hiding the search bar still works and stays in effect while that pane remains open.
- **Replace the files page tab on open**: clicking a file on the files page (docked or floating) opens it in place of that files page tab, matching how guide entries open content. Files that are already open in another tab are brought to the front instead.
- **Center the current file in the tree**: switching to a file tab scrolls its row into the middle of the file tree list instead of the nearest edge, so neighboring files are visible too.

## Configuration and restore

This bundle adds no configuration fields; official settings and defaults stay unchanged. While it is enabled, the main `dsh-patch-pack` bundle keeps the two plugins' settings synchronized in both directions and keeps the official row inactive so the two never conflict.

Disabling or uninstalling this bundle restores the official files page behavior: a collapsed initial search bar, opening files in new tabs, and scrolling rows to the nearest edge. Your open tabs and workspaces are unaffected.

## Scope and limitations

- Search bar visibility is per pane and is not saved after that pane is closed and reopened.
- Clicking a file that is already open in another tab reveals that tab without replacing the files page.
