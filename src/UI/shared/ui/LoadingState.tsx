/** 载入态骨架。 */

import { Skeleton } from 'antd'

export interface LoadingStateProps {
  rows?: number
  title?: boolean
  label?: string
  className?: string
}

export function LoadingState({
  rows = 4,
  title = true,
  label = '正在加载',
  className,
}: LoadingStateProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      className={['csmm-loading-state', className].filter(Boolean).join(' ')}
    >
      <Skeleton active title={title} paragraph={{ rows }} />
    </div>
  )
}
