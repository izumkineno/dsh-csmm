/** 独立预览的启动屏。 */

import { Button, Result, Spin, Typography } from 'antd'

export interface BootScreenProps {
  status: 'loading' | 'error'
  message?: string
  onRetry?: () => void
}

export function BootScreen({ status, message, onRetry }: BootScreenProps): React.ReactElement {
  if (status === 'loading') {
    return (
      <div
        role="status"
        aria-live="polite"
        style={{
          alignItems: 'center',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
          justifyContent: 'center',
          minHeight: 240,
          padding: 48,
        }}
      >
        <Spin size="large" />
        <Typography.Text type="secondary">正在连接 DSH 宿主…</Typography.Text>
      </div>
    )
  }

  return (
    <Result
      status="error"
      title="无法连接 DSH 宿主"
      subTitle={message ?? '宿主 RPC 不可达'}
      extra={
        <Button type="primary" onClick={onRetry}>
          重试
        </Button>
      }
    />
  )
}
