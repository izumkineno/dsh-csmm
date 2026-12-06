/** token 统计展示。 */

import type { ReactNode } from 'react'
import { Typography } from 'antd'
import { formatNumber } from '../lib/format'

export interface TokenStatProps {
  tokens: number
  label?: ReactNode
  className?: string
}

export function TokenStat({ tokens, label = 'tok', className }: TokenStatProps) {
  return (
    <span className={['csmm-token-stat', className].filter(Boolean).join(' ')}>
      <Typography.Text strong>{formatNumber(tokens)}</Typography.Text>
      <Typography.Text type="secondary">{label}</Typography.Text>
    </span>
  )
}
