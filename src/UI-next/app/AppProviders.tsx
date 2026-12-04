import type { ReactNode } from 'react'
import type { PanelHost } from '../data/host'
import { ThemeBridge } from '../theme/ThemeBridge'
import { CommandQueueProvider } from './CommandQueueProvider'
import { DirtyProvider } from './DirtyState'
import { PanelHostProvider } from './PanelHostProvider'
import type { AppState } from './state/types'
import { AppStateProvider } from './state/AppStateProvider'

export function AppProviders({
  host,
  initialState,
  children,
}: {
  host: PanelHost
  initialState: AppState
  children: ReactNode
}) {
  return (
    <ThemeBridge>
      <PanelHostProvider host={host}>
        <AppStateProvider initialState={initialState}>
          <DirtyProvider>
            <CommandQueueProvider host={host}>{children}</CommandQueueProvider>
          </DirtyProvider>
        </AppStateProvider>
      </PanelHostProvider>
    </ThemeBridge>
  )
}
