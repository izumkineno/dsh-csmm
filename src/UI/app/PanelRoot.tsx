/** 面板挂载根：等待首个快照后交给 AppShell。 */

import { useMemo, type ReactNode } from 'react'
import type { Snapshot } from '../../shared/types'
import type { PanelHost } from '../data/host'
import { AppProviders } from './AppProviders'
import { Bootstrap, type PanelBootState } from './Bootstrap'
import { createAppStateFromSnapshot } from './state/reducer'

function ReadyPanelRoot({
  host,
  snapshot,
  children,
}: {
  host: PanelHost
  snapshot: Snapshot
  children: ReactNode
}) {
  const initialState = useMemo(() => createAppStateFromSnapshot(snapshot), [snapshot])
  return (
    <AppProviders host={host} initialState={initialState}>
      {children}
    </AppProviders>
  )
}

/** 入口 await 首个快照后交给本组件；loading/error 与已就绪面板共用同一层。 */
export function PanelRoot({
  host,
  boot,
  onRetry,
  children,
}: {
  host: PanelHost
  boot: PanelBootState
  onRetry?: () => void
  children: ReactNode
}) {
  if (boot.status !== 'ready') return <Bootstrap state={boot} onRetry={onRetry} />
  return (
    <ReadyPanelRoot host={host} snapshot={boot.snapshot}>
      {children}
    </ReadyPanelRoot>
  )
}
