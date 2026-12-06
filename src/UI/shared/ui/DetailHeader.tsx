/** 详情页头：标题、返回、操作与元信息。 */

import type { ReactNode } from 'react'
import { Space, Typography } from 'antd'

export interface DetailHeaderProps {
  title: ReactNode
  status?: ReactNode
  meta?: ReactNode
  actions?: ReactNode
  className?: string
}

export function DetailHeader({ title, status, meta, actions, className }: DetailHeaderProps) {
  return (
    <header className={['csmm-detail-header', className].filter(Boolean).join(' ')}>
      <div className="csmm-detail-header-main">
        <Space size="small" wrap>
          <Typography.Title level={3} className="csmm-detail-header-title">
            {title}
          </Typography.Title>
          {status}
        </Space>
        {meta ? <div className="csmm-detail-header-meta">{meta}</div> : null}
      </div>
      {actions ? (
        <Space className="csmm-detail-header-actions" wrap>
          {actions}
        </Space>
      ) : null}
    </header>
  )
}
