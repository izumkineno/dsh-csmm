import { Badge, Tabs } from 'antd'
import type { PageTab } from './state/types'
import { selectCatalogCounts } from './state/selectors'
import { useCatalogSelector } from './state/StateContext'
import { useDispatch } from './state/DispatchContext'
import { selectUiTab } from './state/selectors'
import { useUiSelector } from './state/StateContext'

function countBadge(count: number) {
  return <Badge count={count} showZero size="small" color="var(--csmm-faint)" />
}

function isPageTab(key: string): key is PageTab {
  return key === 'prompt' || key === 'skill' || key === 'mcp' || key === 'manage'
}

export function PageTabs() {
  const counts = useCatalogSelector(selectCatalogCounts)
  const tab = useUiSelector(selectUiTab)
  const dispatch = useDispatch()
  const items = [
    {
      key: 'prompt',
      label: (
        <span className="csmm-tab-label">
          提示词
          {countBadge(counts.promptSections + counts.contexts + counts.tools + counts.customs)}
        </span>
      ),
    },
    {
      key: 'skill',
      label: (
        <span className="csmm-tab-label">
          技能
          {countBadge(counts.pluginSkills + counts.dshSkills)}
        </span>
      ),
    },
    { key: 'mcp', label: <span className="csmm-tab-label">MCP{countBadge(counts.servers)}</span> },
    {
      key: 'manage',
      label: <span className="csmm-tab-label">配置集{countBadge(counts.groups)}</span>,
    },
  ]

  return (
    <div className="csmm-page-tabs">
      <Tabs
        activeKey={tab}
        items={items}
        onChange={(key) => {
          if (isPageTab(key)) dispatch({ type: 'ui/tabChanged', tab: key })
        }}
        tabBarGutter={18}
        tabBarStyle={{ marginBottom: 0 }}
      />
    </div>
  )
}
