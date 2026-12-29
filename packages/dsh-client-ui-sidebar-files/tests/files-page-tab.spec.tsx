// @vitest-environment jsdom
/** The files page replaces its tab when a file opens, so the page does not stay behind. */
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { useSyncExternalStore } from 'react'
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import type { PaneId, TabId } from '@deepseek-ai/dsh-client-ui-dockkit/client'
import type { SidebarRightTabActions, SidebarRightTabInfo } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { createFilesStore } from '../src/client/store.ts'
import { FilesBody, type FilesBodyProps } from '../src/client/FilesBody.tsx'
import { zh } from '../src/client/locales.ts'

vi.mock('@deepseek-ai/dsh-client-ui-primitives/client', () => {
  const Icon = () => null
  const Block = ({ children }: { children?: unknown }) => children ?? null
  return {
    IconPauseOutlineRegular: Icon,
    IconPlayOutlineRegular: Icon,
    IconRefreshOutlineRegular: Icon,
    IconSearchOutlineRegular: Icon,
    PathLabel: Block,
    Tooltip: Block,
  }
})

const SESSION = 's-test' as SessionId
const ROOT = '/work/app'
const PANE = 'pane-1' as PaneId
const TAB = 'tab-1' as TabId

afterEach(cleanup)

function mountFilesBody(isFloating: boolean) {
  const store = createFilesStore().create()
  const tabActions = {
    bindCommands: vi.fn(() => vi.fn()),
    openResource: vi.fn<SidebarRightTabActions['openResource']>(),
    openTab: vi.fn<SidebarRightTabActions['openTab']>(),
    close: vi.fn<SidebarRightTabActions['close']>(),
  }
  const tabInfo = (): SidebarRightTabInfo => ({
    sidebar: { expanded: true, fullscreen: false },
    panel: { id: PANE, isFloating },
    tab: {
      id: TAB,
      kind: 'files',
      contentId: 'sidebar://files',
      title: '文件',
      visible: true,
      navigation: { address: 'sidebar://files', params: undefined, revision: 1 },
      signal: new AbortController().signal,
      actions: tabActions,
    },
  })
  let navigatorInput: { onOpen: (address: string) => void } | undefined
  const t = (key: keyof typeof zh) => zh[key]
  const props = {
    useTabInfo: tabInfo,
    sessionId: SESSION,
    useSession: (select: (s: { cwd: string }) => unknown) => select({ cwd: ROOT }),
    useProjection: () => undefined,
    useStore: (select: (s: ReturnType<typeof store.getSnapshot>) => unknown) =>
      select(
        useSyncExternalStore(
          (listener) => store.subscribe(listener),
          () => store.getSnapshot(),
        ),
      ),
    actions: store.actions,
    refresh: vi.fn(),
    focus: vi.fn(),
    placeBeside: vi.fn(() => () => {}),
    reveal: vi.fn(),
    setAutoRefresh: vi.fn(),
    renderSlot: () => null,
    renderFactorySlot: (name: string, input: object) => {
      if (name === 'sidebar.files.navigator') navigatorInput = input as { onOpen: (address: string) => void }
      return null
    },
    t,
    useContextMenu: () => ({ getTriggerProps: () => ({}) }),
  }
  const view = render(<FilesBody {...(props as unknown as FilesBodyProps)} />)
  return { view, store, tabActions, navigatorInput: () => navigatorInput }
}

describe('files page tab replacement', () => {
  it('shows the search toggle as expanded once the pane has a tree', () => {
    const h = mountFilesBody(false)
    act(() => {
      h.store.actions.start(PANE, ROOT)
    })
    const toggle = h.view.getByRole('button', { name: zh['search.placeholder'] })
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
  })

  it('hides the search bar again through the header toggle', () => {
    const h = mountFilesBody(false)
    act(() => {
      h.store.actions.start(PANE, ROOT)
    })
    act(() => {
      fireEvent.click(h.view.getByRole('button', { name: zh['search.placeholder'] }))
    })
    expect(h.store.getSnapshot().byPane[PANE]?.searchBarOpen).toBe(false)
  })

  it.each([false, true])('opens a file in the files page tab and closes the page (floating: %s)', (isFloating) => {
    const h = mountFilesBody(isFloating)
    act(() => {
      h.navigatorInput()?.onOpen('dsh-resource://file/session/s-test//work/app/README.md')
    })
    expect(h.tabActions.openResource).toHaveBeenCalledExactlyOnceWith(
      'dsh-resource://file/session/s-test//work/app/README.md',
      { replaceTab: true },
    )
  })
})
