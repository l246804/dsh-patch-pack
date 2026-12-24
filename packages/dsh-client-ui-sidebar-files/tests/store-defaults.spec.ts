import { describe, expect, it } from 'vite-plus/test'
import type { PaneId } from '@deepseek-ai/dsh-client-ui-dockkit/client'
import { createFilesStore } from '../src/client/store.ts'

const PANE = 'pane-1' as PaneId
const ROOT = '/work/app'

describe('files page search bar default', () => {
  it('starts a pane with its search bar shown', () => {
    const store = createFilesStore().create()
    store.actions.start(PANE, ROOT)
    expect(store.getSnapshot().byPane[PANE]?.searchBarOpen).toBe(true)
  })
})
