// @vitest-environment jsdom
/** The current file row is centered in the tree when a file tab is activated. */
import { describe, expect, it, vi } from 'vite-plus/test'
import type { PaneId, TabId } from '@deepseek-ai/dsh-client-ui-dockkit/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { sessionFileAddress } from '@deepseek-ai/dsh-util-workspace-path'
import { filesFace } from '../src/client/face.ts'
import { createSearchPreferenceBook } from '../src/client/search-preferences.ts'
import { createFilesStore } from '../src/client/store.ts'
import { CURRENT_FILE_SCROLL } from '../src/client/features/current-file-scroll.ts'

const SESSION = 's-1' as SessionId
const ROOT = '/work/app'
const PANE = 'pane-1' as PaneId
const TAB = 'tab-1' as TabId

describe('scroll the current file row into view', () => {
  it('centers the row', () => {
    expect(CURRENT_FILE_SCROLL).toEqual({ block: 'center', inline: 'nearest' })
  })

  it('passes the centering options when the activated tab row is drawn', async () => {
    const instance = createFilesStore().create()
    const list = vi.fn(async () => ({
      ok: true as const,
      value: { entries: [{ name: 'README.md', type: 'file', size: 12 }], truncated: false },
    }))
    const watch = vi.fn(() =>
      (async function* () {
        yield 'ready'
      })(),
    )
    const face = filesFace(
      list as never,
      watch as never,
      { getSnapshot: () => () => true, subscribe: () => () => {} },
      () => ({ getSnapshot: () => ({ address: '', params: undefined, revision: 0 }), subscribe: () => () => {} }),
      vi.fn() as never,
      createSearchPreferenceBook(createSnapshotStore<unknown>({})),
    )(SESSION, instance, () => () => {})
    const controller = new AbortController()
    const release = face.attach(PANE, TAB, controller.signal)
    const stopHold = face.hold(PANE, ROOT)
    for (let i = 0; i < 20 && instance.getSnapshot().byPane[PANE]?.tree?.levels[ROOT]?.kind !== 'ready'; i++) {
      await new Promise((resolve) => setTimeout(resolve, 5))
    }
    const body = document.createElement('div')
    face.bodyDrawn(PANE, sessionFileAddress(SESSION, `${ROOT}/README.md`), body)
    const row = document.createElement('button')
    const scroll = vi.fn()
    Object.assign(row, { scrollIntoView: scroll })
    face.currentDrawn(PANE, row)
    expect(scroll).toHaveBeenCalledWith(CURRENT_FILE_SCROLL)
    stopHold()
    release()
    controller.abort()
  })
})
