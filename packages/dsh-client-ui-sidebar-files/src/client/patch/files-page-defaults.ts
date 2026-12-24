/**
 * Files page defaults chosen by this patch: the page starts with its search
 * bar shown, and a file opened from the page replaces the page's tab as the
 * guide page's entries already do.
 */
import type { SidebarRightTabPlacement } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'

/** Initial value of a pane's `searchBarOpen` state. */
export const FILES_SEARCH_BAR_OPEN = true

/** Placement for a file opened from the files page: land in this tab's place and close the page. */
export const FILES_PAGE_OPEN_PLACEMENT: SidebarRightTabPlacement = { replaceTab: true }
