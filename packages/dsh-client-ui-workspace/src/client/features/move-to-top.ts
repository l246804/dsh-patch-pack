/**
 * Workspace menu shortcut that moves one Workspace to the top of its visible
 * sibling order without dragging.
 */
import type { WorkspaceId, WorkspaceView } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { MenuContribution } from '@deepseek-ai/dsh-client-ui-context-menu/client'
import type { SessionGroupBy } from '../stores.ts'
import { owningParentFolder } from '../tree.ts'

/** Inputs that wire the Move to top contribution to the workspace browser. */
export interface MoveToTopMenuDeps {
  /** Host Workspace list and order mutation. */
  readonly workspaces: {
    readonly list: ObservableSnapshot<{ readonly items: readonly WorkspaceView[] }>
    insertBefore(workspaceId: WorkspaceId, beforeWorkspaceId?: WorkspaceId): Promise<void>
  }
  /** Current grouping mode: tree mode moves to the top of the sibling group. */
  readonly groupBy: () => SessionGroupBy
  /** Whether the current Peer may reorder one Workspace. */
  readonly access: (workspaceId: WorkspaceId) => ObservableSnapshot<boolean>
  /** Reactive inputs that re-resolve the menu while it stays open. */
  readonly observe: (workspaceId: WorkspaceId) => readonly ObservableSnapshot<unknown>[]
  /** Localized copy for the action and its failure notice. */
  readonly t: (key: 'menu.moveToTop' | 'menu.moveToTopFailed') => string
}

/**
 * Find the Workspace that must precede the target to move it to the top of its
 * visible sibling order. Flat grouping treats every Workspace as a sibling;
 * tree grouping keeps each Workspace under its nearest registered ancestor, so
 * only siblings compete for the top slot.
 * @param workspaces - Workspaces in Host display order.
 * @param workspaceId - Workspace requested to move.
 * @param nested - whether the browser groups Workspaces as a directory tree.
 * @returns the anchor Workspace id, or undefined when the target is unknown or already first.
 */
export function moveToTopAnchor(
  workspaces: readonly WorkspaceView[],
  workspaceId: WorkspaceId,
  nested: boolean,
): WorkspaceId | undefined {
  const target = workspaces.find((workspace) => workspace.workspaceId === workspaceId)
  if (target === undefined) return undefined
  const siblings = nested ? siblingWorkspaces(workspaces, target) : workspaces
  const top = siblings[0]
  return top === undefined || top.workspaceId === workspaceId ? undefined : top.workspaceId
}

/** Workspaces that share the target's nearest registered ancestor. */
function siblingWorkspaces(workspaces: readonly WorkspaceView[], target: WorkspaceView): readonly WorkspaceView[] {
  const idsByPath = new Map(workspaces.map((workspace) => [workspace.path, workspace.workspaceId]))
  const paths = [...idsByPath.keys()]
  const parentOf = (workspace: WorkspaceView): WorkspaceId | undefined => {
    const parentPath = owningParentFolder(workspace.path, paths)
    return parentPath === undefined ? undefined : idsByPath.get(parentPath)
  }
  const parent = parentOf(target)
  return workspaces.filter((workspace) => parentOf(workspace) === parent)
}

/**
 * Build the Workspace menu contribution for the Move to top action. The action
 * is offered only when the Peer may reorder the Workspace and the Workspace is
 * not already first among its visible siblings.
 * @param deps - workspace list, access, locale, and grouping mode.
 * @returns the context menu contribution registered by the plugin.
 */
export function moveToTopMenuContribution(deps: MoveToTopMenuDeps): MenuContribution<'workspace'> {
  return {
    id: 'workspace.moveToTop',
    target: 'workspace',
    order: 150,
    observe: ({ workspaceId }) => deps.observe(workspaceId),
    resolve: ({ workspaceId }) => {
      if (!deps.access(workspaceId).getSnapshot()) return []
      const anchor = moveToTopAnchor(
        deps.workspaces.list.getSnapshot().items,
        workspaceId,
        deps.groupBy() === 'workspace-tree',
      )
      if (anchor === undefined) return []
      return [
        {
          id: 'moveToTop',
          label: deps.t('menu.moveToTop'),
          icon: { key: 'workspace.moveToTop' },
          failureLabel: deps.t('menu.moveToTopFailed'),
          run: () => deps.workspaces.insertBefore(workspaceId, anchor),
        },
      ]
    },
  }
}
