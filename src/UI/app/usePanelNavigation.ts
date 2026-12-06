/** 面板级导航：刷新与作用域切换共用请求序号。 */

import { useCallback, useRef, useState } from 'react'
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
 * 该 hook 只由 AppShell 调用一次，TopBar/ScopeRail 通过 props 使用同一实例。
 */
export function usePanelNavigation(): PanelNavigation {
  const host = usePanelHost()
  const dispatch = useDispatch()
  const session = useSession()
  const [refreshing, setRefreshing] = useState(false)
  const requestId = useRef(0)

  const reload = useCallback(
    async (scope: Scope) => {
      const id = requestId.current + 1
      requestId.current = id
      setRefreshing(true)
      dispatch({ type: 'bootstrap/loading' })
      try {
        const root = workspaceRoot(session.workspaces, scope)
        await host.load(scope, root)
        const snapshot = await host.snapshot()
        if (id !== requestId.current) return
        dispatch({ type: 'bootstrap/loaded', snapshot, scope })
      } catch (error) {
        if (id !== requestId.current) return
        dispatch({ type: 'bootstrap/failed', error: formatHostError(error) })
      } finally {
        if (id === requestId.current) setRefreshing(false)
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
