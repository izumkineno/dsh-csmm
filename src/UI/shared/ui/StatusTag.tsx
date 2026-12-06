/** 状态标签。 */

import type { ReactNode } from 'react'
import { Tag } from 'antd'

export type StatusTone = 'success' | 'processing' | 'warning' | 'error' | 'default'

export interface StatusTagProps {
  tone?: StatusTone
  children: ReactNode
  className?: string
}

export function StatusTag({ tone = 'default', children, className }: StatusTagProps) {
  return (
    <Tag color={tone === 'default' ? undefined : tone} className={className}>
      {children}
    </Tag>
  )
}
