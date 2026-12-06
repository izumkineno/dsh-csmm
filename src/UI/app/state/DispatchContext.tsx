/** 只暴露 dispatch 的上下文，避免全树重渲染。 */

import { createContext, useContext, type Dispatch, type ReactNode } from 'react'
import type { AppAction } from './types'

const DispatchContext = createContext<Dispatch<AppAction> | null>(null)

export function DispatchProvider({
  dispatch,
  children,
}: {
  dispatch: Dispatch<AppAction>
  children: ReactNode
}) {
  return <DispatchContext.Provider value={dispatch}>{children}</DispatchContext.Provider>
}

export function useDispatch(): Dispatch<AppAction> {
  const dispatch = useContext(DispatchContext)
  if (!dispatch) throw new Error('useDispatch 必须在 DispatchProvider 内使用')
  return dispatch
}
