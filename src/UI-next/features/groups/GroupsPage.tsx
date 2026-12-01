import { Alert, Space, Typography } from 'antd'
import { selectRevision } from '../../app/state/selectors'
import { useSessionSelector } from '../../app/state/StateContext'

export function GroupsPage() {
  const revision = useSessionSelector(selectRevision)
  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <Typography.Title level={4} style={{ margin: 0 }}>
        配置集
      </Typography.Title>
      <Typography.Text type="secondary">当前宿主 revision {revision}</Typography.Text>
      <Alert
        type="info"
        showIcon
        title="配置集页迁移中"
        description="状态骨架已接入宿主 bootstrap；分组、来源与策略编辑将在后续工作包落地。"
      />
    </Space>
  )
}
