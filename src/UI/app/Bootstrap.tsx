/** 初始快照门：加载、错误与就绪三态。 */

import type { Snapshot } from '../../shared/types'
import { formatHostError } from '../../shared/lib/errors'
import { ThemeBridge } from '../theme/ThemeBridge'
import { BootScreen } from '../view/BootScreen'

export type PanelBootState =
  | { status: 'loading' }
  | { status: 'error'; error: unknown }
  | { status: 'ready'; snapshot: Snapshot }

export type PendingPanelBootState = Exclude<PanelBootState, { status: 'ready' }>

/** 初始 bootstrap 的门：只负责 loading/error 两种未就绪状态。 */
export function Bootstrap({
  state,
  onRetry,
}: {
  state: PendingPanelBootState
  onRetry?: () => void
}) {
  const message = state.status === 'error' ? formatHostError(state.error) : undefined
  return (
    <ThemeBridge>
      <BootScreen status={state.status} message={message} onRetry={onRetry} />
    </ThemeBridge>
  )
}
