/** 错误展示、重试与复制。 */

import { useState, type ReactNode } from 'react'
import { Button, Result, Space } from 'antd'
import { useCopy } from '../hooks/useCopy'
import { formatHostError } from '../lib/errors'

export interface ErrorStateProps {
  error: unknown
  title?: ReactNode
  onRetry?: () => void
  className?: string
}

/** 错误展示、重试与复制；错误文案统一带宿主 code。 */
export function ErrorState({ error, title = '加载失败', onRetry, className }: ErrorStateProps) {
  const text = formatHostError(error)
  const copy = useCopy()
  const [copied, setCopied] = useState(false)

  return (
    <div className={['csmm-error-state', className].filter(Boolean).join(' ')}>
      <Result
        status="error"
        title={title}
        subTitle={text}
        extra={
          <Space wrap>
            {onRetry ? (
              <Button type="primary" onClick={onRetry}>
                重试
              </Button>
            ) : null}
            <Button
              onClick={() => {
                void copy(text).then((ok) => {
                  if (ok) setCopied(true)
                })
              }}
            >
              {copied ? '已复制' : '复制错误'}
            </Button>
          </Space>
        }
      />
    </div>
  )
}
