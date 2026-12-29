# Files page search, tab, and scroll

<!-- i18n:switcher -->

English | [简体中文](DETAIL.zh.md)
<!-- /i18n:switcher -->

Replaces the official `@deepseek-ai/dsh-client-ui-sidebar-files` bundle for browsing workspace files in the right sidebar. Streamlines the files page so search is ready immediately, opening a file does not clutter your tab bar, and the tree keeps the active file centered.

## The problem

The official files page makes everyday file browsing harder than it needs to be:

- Its search bar starts collapsed, even though the tree next to file previews already has search expanded.
- Clicking a file opens a new tab while keeping the files page open, so a short browsing session leaves a row of tabs to close.
- Switching to an open file tab scrolls its row just barely into view, often pinning it to the bottom edge where you cannot see neighboring files.

## What it does

- **Search is ready on open**: every file tree pane opens with its search bar already expanded. You can still collapse it manually, and your choice lasts for that pane.
- **One tab for the files page**: clicking a file on the files page (docked or floating) replaces the files page tab with that file, just like picking an entry from the guide page. Files that are already open in another tab are brought to the front instead.
- **Active file centered in the tree**: switching between file tabs scrolls the current file row to the middle of the tree list, keeping surrounding files visible for context.

## Limitations

- Search bar state is remembered per pane only while that pane stays open; reopening a closed pane starts with the bar expanded again.
- Clicking a file that is already open in another tab focuses that tab without replacing the files page.
