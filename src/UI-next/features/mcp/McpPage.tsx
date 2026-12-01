import { Alert, Space, Typography } from 'antd'
import { selectRevision } from '../../app/state/selectors'
import { useSessionSelector } from '../../app/state/StateContext'

export function McpPage() {
  const revision = useSessionSelector(selectRevision)
  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <Typography.Title level={4} style={{ margin: 0 }}>
        MCP
      </Typography.Title>
      <Typography.Text type="secondary">当前宿主 revision {revision}</Typography.Text>
      <Alert
        type="info"
        showIcon
        title="MCP 页迁移中"
        description="状态骨架已接入宿主 bootstrap；服务列表、表单与测试连接将在 MCP 试点落地。"
      />
    </Space>
  )
}
