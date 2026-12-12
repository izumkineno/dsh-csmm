/** 面板级导航：刷新与作用域切换共用请求序号。 */

import { useCallback } from 'react'
import type { Scope, WorkspaceRecord } from '../../shared/types'
import { formatHostError } from '../../shared/lib/errors'
import { isSameScope } from '../shared/lib/scope'
import { usePanelHost } from './PanelHostProvider'
import { useDispatch } from './state/DispatchContext'
import { useSession } from './state/StateContext'

function workspaceRoot(workspaces: readonly WorkspaceRecord[], scope: Scope): string | undefined {
  if (scope.kind !== 'workspace' || !scope.id) return undefined
  return workspaces.find((workspace) => workspace.id === scope.id)?.path
}

export interface PanelNavigation {
  refresh: () => Promise<void>
  switchScope: (scope: Scope) => Promise<void>
  refreshing: boolean
}

/**
 * 面板级导航：刷新与作用域切换共用一条请求序号，迟到的 load/snapshot 直接丢弃。
 * Shell 与页内刷新分别调用，reducer 只采纳最后一次请求的结果。
 */
export function usePanelNavigation(): PanelNavigation {
  const host = usePanelHost()
  const dispatch = useDispatch()
  const session = useSession()
  const refreshing = session.bootstrap.status === 'loading'

  const reload = useCallback(
    async (scope: Scope) => {
      const request = Symbol()
      dispatch({ type: 'bootstrap/loading', request })
      try {
        const root = workspaceRoot(session.workspaces, scope)
        await host.load(scope, root)
        const snapshot = await host.snapshot()
        dispatch({ type: 'bootstrap/loaded', snapshot, scope, request })
      } catch (error) {
        dispatch({ type: 'bootstrap/failed', error: formatHostError(error), request })
      }
    },
    [dispatch, host, session.workspaces],
  )

  const switchScope = useCallback(
    async (scope: Scope) => {
      if (isSameScope(session.scope, scope)) return
      dispatch({ type: 'scope/changed', scope })
      await reload(scope)
    },
    [dispatch, reload, session.scope],
  )

  const refresh = useCallback(async () => {
    await reload(session.scope)
  }, [reload, session.scope])

  return { refresh, switchScope, refreshing }
}
