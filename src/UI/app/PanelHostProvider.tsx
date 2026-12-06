/** 向 UI 注入宿主适配接口。 */

import { createContext, useContext, type ReactNode } from 'react'
import type { PanelHost } from '../data/host'

const PanelHostContext = createContext<PanelHost | null>(null)

export function PanelHostProvider({ host, children }: { host: PanelHost; children: ReactNode }) {
  return <PanelHostContext.Provider value={host}>{children}</PanelHostContext.Provider>
}

export function usePanelHost(): PanelHost {
  const host = useContext(PanelHostContext)
  if (!host) throw new Error('usePanelHost 必须在 PanelHostProvider 内使用')
  return host
}
