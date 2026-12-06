/** 单例写命令队列的 React 上下文。 */

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { PanelHost } from '../data/host'
import { scopeKey } from '../shared/lib/scope'
import { createCommandQueue, type CommandQueue } from './commandQueue'
import { useDispatch } from './state/DispatchContext'
import { useSession } from './state/StateContext'

const CommandQueueContext = createContext<CommandQueue | null>(null)

/**
 * 写队列的宿主。队列实例由 provider 持有，整个 App 只有一条串行链；
 * 作用域键由 provider 在作用域变化后同步给队列，用于丢弃迟到的刷新。
 */
export function CommandQueueProvider({ host, children }: { host: PanelHost; children: ReactNode }) {
  const dispatch = useDispatch()
  const session = useSession()
  const [queue] = useState(() =>
    createCommandQueue({
      host,
      initialScopeKey: scopeKey(session.scope),
      onStarted: () => dispatch({ type: 'write/started' }),
      onFinished: (result) => dispatch({ type: 'write/succeeded', result }),
      onSnapshot: (snapshot, scope) => dispatch({ type: 'bootstrap/loaded', snapshot, scope }),
      onRefreshError: (error) => dispatch({ type: 'ui/errorRaised', error }),
      onError: (error) => dispatch({ type: 'write/failed', error }),
    }),
  )

  useEffect(() => {
    queue.setHost(host)
  }, [host, queue])

  useEffect(() => {
    queue.setScopeKey(scopeKey(session.scope))
  }, [queue, session.scope])

  return <CommandQueueContext.Provider value={queue}>{children}</CommandQueueContext.Provider>
}

export function useCommandQueueContext(): CommandQueue {
  const queue = useContext(CommandQueueContext)
  if (!queue) throw new Error('useCommandQueue 必须在 CommandQueueProvider 内使用')
  return queue
}
