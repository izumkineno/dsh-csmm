import type { ReactNode } from 'react'
import type { PanelHost } from '../data/host'
import { ThemeBridge } from '../theme/ThemeBridge'
import { CommandQueueProvider } from './CommandQueueProvider'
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
          <CommandQueueProvider host={host}>{children}</CommandQueueProvider>
        </AppStateProvider>
      </PanelHostProvider>
    </ThemeBridge>
  )
}
