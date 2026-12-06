/** 空态展示。 */

import type { ReactNode } from 'react'
import { Empty } from 'antd'

export interface EmptyStateProps {
  title?: ReactNode
  description?: ReactNode
  action?: ReactNode
  className?: string
}

export function EmptyState({
  title = '暂无数据',
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div className={['csmm-empty-state', className].filter(Boolean).join(' ')}>
      <Empty
        image={Empty.PRESENTED_IMAGE_SIMPLE}
        description={
          <span className="csmm-empty-state-copy">
            <span className="csmm-empty-state-title">{title}</span>
            {description ? (
              <span className="csmm-empty-state-description">{description}</span>
            ) : null}
          </span>
        }
      >
        {action}
      </Empty>
    </div>
  )
}
