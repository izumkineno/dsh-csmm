import { Alert, Space, Typography } from 'antd'
import { selectRevision } from '../../app/state/selectors'
import { useSessionSelector } from '../../app/state/StateContext'

export function PromptsPage() {
  const revision = useSessionSelector(selectRevision)
  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <Typography.Title level={4} style={{ margin: 0 }}>
        提示词
      </Typography.Title>
      <Typography.Text type="secondary">当前宿主 revision {revision}</Typography.Text>
      <Alert
        type="info"
        showIcon
        title="提示词页迁移中"
        description="状态骨架已接入宿主 bootstrap；列表、详情与编辑器将在后续工作包落地。"
      />
    </Space>
  )
}
