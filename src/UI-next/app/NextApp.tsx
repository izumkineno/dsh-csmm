import { Layout, Tabs, Typography } from 'antd'
import type { ReactNode } from 'react'
import type { PageTab } from './state/types'
import { useDispatch } from './state/DispatchContext'
import { useUi } from './state/StateContext'
import { GroupsPage } from '../features/groups/GroupsPage'
import { McpPage } from '../features/mcp/McpPage'
import { PromptsPage } from '../features/prompts/PromptsPage'
import { SkillsPage } from '../features/skills/SkillsPage'

const TABS = [
  { key: 'prompt', label: '提示词', children: <PromptsPage /> },
  { key: 'skill', label: '技能', children: <SkillsPage /> },
  { key: 'mcp', label: 'MCP', children: <McpPage /> },
  { key: 'manage', label: '配置集', children: <GroupsPage /> },
] satisfies { key: PageTab; label: string; children: ReactNode }[]

function isPageTab(key: string): key is PageTab {
  return key === 'prompt' || key === 'skill' || key === 'mcp' || key === 'manage'
}

export function NextApp() {
  const ui = useUi()
  const dispatch = useDispatch()
  return (
    <Layout style={{ height: '100%' }}>
      <Layout.Header style={{ display: 'flex', alignItems: 'center' }}>
        <Typography.Title level={4} style={{ margin: 0, color: 'inherit' }}>
          CSMM
        </Typography.Title>
      </Layout.Header>
      <Layout.Content style={{ padding: 24, overflow: 'auto' }}>
        <Tabs
          activeKey={ui.tab}
          items={TABS}
          onChange={(key) => {
            if (isPageTab(key)) dispatch({ type: 'ui/tabChanged', tab: key })
          }}
        />
      </Layout.Content>
    </Layout>
  )
}
