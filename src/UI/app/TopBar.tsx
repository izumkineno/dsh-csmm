/** 顶部工具栏：刷新、存储锁与主题切换。 */

import { ReloadOutlined } from '@ant-design/icons'
import { Button, Tag, Tooltip, Typography } from 'antd'
import { scopeLabel } from '../shared/lib/scope'
import { selectCopy } from './state/selectors'
import { useSession, useSessionSelector } from './state/StateContext'

export interface TopBarProps {
  refreshing: boolean
  onRefresh: () => void
  /** 当前作用域是已信任工作区时，顶栏显示取消信任入口。 */
  trustedWorkspaceTitle?: string
  onRevokeTrust?: () => void
}

export function TopBar({
  refreshing,
  onRefresh,
  trustedWorkspaceTitle,
  onRevokeTrust,
}: TopBarProps) {
  const session = useSession()
  const copy = useSessionSelector(selectCopy)
  const label = scopeLabel(session.scope, session.workspaces)
  const hint = copy?.scopeHint?.trim() || '当前作用域'
  const appTag = copy?.appTag?.trim()

  return (
    <header className="csmm-topbar">
      <div className="csmm-topbar-heading">
        <Typography.Title level={1} style={{ fontSize: 15, lineHeight: 1.4, margin: 0 }}>
          提示词、技能与 MCP
        </Typography.Title>
        <Tooltip title={hint}>
          <Tag className="csmm-scope-tag">{label}</Tag>
        </Tooltip>
        {appTag ? <Tag color="processing">{appTag}</Tag> : null}
      </div>
      <div className="csmm-topbar-actions">
        {trustedWorkspaceTitle && onRevokeTrust ? (
          <Tooltip
            title={`「${trustedWorkspaceTitle}」已信任；取消后只读取全局层，不再注入该工作区配置或探测其 MCP`}
          >
            <Button
              aria-label="取消信任当前工作区"
              danger
              onClick={onRevokeTrust}
              size="small"
              type="text"
            >
              取消信任
            </Button>
          </Tooltip>
        ) : null}
        <Button icon={<ReloadOutlined />} loading={refreshing} onClick={onRefresh}>
          刷新
        </Button>
      </div>
    </header>
  )
}
