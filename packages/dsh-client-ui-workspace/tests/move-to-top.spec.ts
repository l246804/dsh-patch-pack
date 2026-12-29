import { describe, expect, it, vi } from 'vite-plus/test'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { EnvironmentId, WorkspaceId, WorkspaceView } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type {} from '../src/client/contract/slots.ts'
import { moveToTopAnchor, moveToTopMenuContribution } from '../src/client/features/move-to-top.ts'
import { zh } from '../src/client/locales.ts'
import type { SessionGroupBy } from '../src/client/stores.ts'

const wid = (id: string) => id as WorkspaceId

const workspace = (id: string, path = `/projects/${id}`): WorkspaceView => ({
  workspaceId: wid(id),
  defaultEnvironmentId: `env-${id}` as EnvironmentId,
  path,
  title: id,
  sessionIds: [],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
})

function snapshotStore<T>(initial: T): ObservableSnapshot<T> & { set(value: T): void } {
  let value = initial
  return {
    getSnapshot: () => value,
    subscribe: () => () => {},
    set: (next: T) => {
      value = next
    },
  }
}

const target = (workspaceId: string) => ({
  workspaceId: wid(workspaceId),
  path: `/projects/${workspaceId}`,
  displayTitle: workspaceId,
})

function bench(options: {
  workspaces: readonly WorkspaceView[]
  groupBy?: SessionGroupBy
  allowed?: boolean
  insertBefore?: (workspaceId: WorkspaceId, beforeWorkspaceId?: WorkspaceId) => Promise<void>
}) {
  const list = snapshotStore<{ readonly items: readonly WorkspaceView[] }>({ items: options.workspaces })
  const access = snapshotStore(options.allowed ?? true)
  const insertBefore = vi.fn(options.insertBefore ?? (async () => {}))
  let groupBy = options.groupBy ?? 'workspace'
  const observer = snapshotStore(0)
  const observe = vi.fn((_workspaceId: WorkspaceId) => [
    list as ObservableSnapshot<unknown>,
    access as ObservableSnapshot<unknown>,
    observer,
  ])
  const contribution = moveToTopMenuContribution({
    workspaces: { list, insertBefore },
    groupBy: () => groupBy,
    access: () => access,
    observe,
    t: (key) => zh[key],
  })
  const resolve = async (workspaceId: string) =>
    await contribution.resolve(target(workspaceId), new AbortController().signal)
  return {
    access,
    contribution,
    insertBefore,
    list,
    observe,
    resolve,
    setGroupBy: (mode: SessionGroupBy) => {
      groupBy = mode
    },
  }
}

describe('moveToTopAnchor', () => {
  it('returns the first flat sibling when the target is below it', () => {
    const workspaces = [workspace('a'), workspace('b'), workspace('c')]
    expect(moveToTopAnchor(workspaces, wid('c'), false)).toBe('a')
    expect(moveToTopAnchor(workspaces, wid('b'), false)).toBe('a')
  })

  it('returns undefined for the first Workspace, an unknown Workspace, and an empty list', () => {
    const workspaces = [workspace('a'), workspace('b')]
    expect(moveToTopAnchor(workspaces, wid('a'), false)).toBeUndefined()
    expect(moveToTopAnchor(workspaces, wid('missing'), false)).toBeUndefined()
    expect(moveToTopAnchor([], wid('a'), false)).toBeUndefined()
  })

  it('keeps tree grouping within the nearest registered ancestor', () => {
    const root = workspace('root', '/w/root')
    const child1 = workspace('child1', '/w/root/one')
    const child2 = workspace('child2', '/w/root/two')
    const other = workspace('other', '/w/other')
    const workspaces = [child1, root, child2, other]
    expect(moveToTopAnchor(workspaces, wid('child2'), true)).toBe('child1')
    expect(moveToTopAnchor(workspaces, wid('other'), true)).toBe('root')
    expect(moveToTopAnchor(workspaces, wid('root'), true)).toBeUndefined()
    expect(moveToTopAnchor(workspaces, wid('child1'), true)).toBeUndefined()
    expect(moveToTopAnchor(workspaces, wid('other'), false)).toBe('child1')
  })
})

describe('moveToTopMenuContribution', () => {
  it('registers one workspace menu contribution between edit and delete', () => {
    const b = bench({ workspaces: [workspace('a'), workspace('b')] })
    expect(b.contribution).toMatchObject({ id: 'workspace.moveToTop', target: 'workspace', order: 150 })
  })

  it('offers Move to top on a lower Workspace and sends the top sibling as the anchor', async () => {
    const b = bench({ workspaces: [workspace('a'), workspace('b'), workspace('c')] })
    const actions = await b.resolve('c')
    expect(actions).toHaveLength(1)
    expect(actions[0]).toMatchObject({
      id: 'moveToTop',
      label: '移至顶部',
      icon: { key: 'workspace.moveToTop' },
      failureLabel: '移至顶部失败，请稍后重试',
    })
    await actions[0]!.run?.()
    expect(b.insertBefore).toHaveBeenCalledWith('c', 'a')
  })

  it('hides the action when the Workspace is already first', async () => {
    const b = bench({ workspaces: [workspace('a'), workspace('b')] })
    expect(await b.resolve('a')).toEqual([])
  })

  it('hides the action without reorder access', async () => {
    const b = bench({ workspaces: [workspace('a'), workspace('b')], allowed: false })
    expect(await b.resolve('b')).toEqual([])
  })

  it('moves to the first sibling in tree grouping', async () => {
    const b = bench({
      workspaces: [
        workspace('root', '/w/root'),
        workspace('child1', '/w/root/one'),
        workspace('child2', '/w/root/two'),
      ],
      groupBy: 'workspace-tree',
    })
    const actions = await b.resolve('child2')
    await actions[0]!.run?.()
    expect(b.insertBefore).toHaveBeenCalledWith('child2', 'child1')
  })

  it('withdraws the action when the Workspace becomes first while the menu stays open', async () => {
    const b = bench({ workspaces: [workspace('a'), workspace('b')] })
    expect(await b.resolve('b')).toHaveLength(1)
    b.list.set({ items: [workspace('b'), workspace('a')] })
    expect(await b.resolve('b')).toEqual([])
  })

  it('observes the workspace list, access, and view sources for the target', async () => {
    const b = bench({ workspaces: [workspace('a'), workspace('b')] })
    expect(b.contribution.observe?.(target('b'))).toEqual(expect.arrayContaining([b.list, b.access]))
    expect(b.observe).toHaveBeenCalledWith(wid('b'))
  })

  it('surfaces a Host refusal through the menu failure label', async () => {
    const b = bench({
      workspaces: [workspace('a'), workspace('b')],
      insertBefore: async () => {
        throw new Error('reorder rejected')
      },
    })
    const actions = await b.resolve('b')
    await expect(actions[0]!.run?.()).rejects.toThrow('reorder rejected')
    expect(actions[0]!.failureLabel).toBe('移至顶部失败，请稍后重试')
  })
})
