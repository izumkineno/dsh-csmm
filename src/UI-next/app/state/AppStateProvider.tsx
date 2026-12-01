import { useReducer, type ReactNode } from 'react'
import { appReducer } from './reducer'
import { DispatchProvider } from './DispatchContext'
import { StateProvider } from './StateContext'
import type { AppState } from './types'

export function AppStateProvider({
  initialState,
  children,
}: {
  initialState: AppState
  children: ReactNode
}) {
  const [state, dispatch] = useReducer(appReducer, initialState)
  return (
    <DispatchProvider dispatch={dispatch}>
      <StateProvider state={state}>{children}</StateProvider>
    </DispatchProvider>
  )
}
