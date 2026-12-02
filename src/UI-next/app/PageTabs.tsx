import { Badge, Tabs } from 'antd'
import { selectPromptCounts } from '../features/prompts/selectors'
import type { PageTab } from './state/types'
import {
  selectCatalogCounts,
  selectCustoms,
  selectSections,
  selectScope,
  selectUiTab,
} from './state/selectors'
import { useCatalogSelector, useSessionSelector, useUiSelector } from './state/StateContext'
import { useDispatch } from './state/DispatchContext'

function countBadge(count: number) {
  return (
    <Badge count={count} overflowCount={9999} showZero size="small" color="var(--csmm-faint)" />
  )
}

function isPageTab(key: string): key is PageTab {
  return key === 'prompt' || key === 'skill' || key === 'mcp' || key === 'manage'
}

export function PageTabs() {
  const counts = useCatalogSelector(selectCatalogCounts)
  const scope = useSessionSelector(selectScope)
  const customs = useCatalogSelector(selectCustoms)
  const sections = useCatalogSelector(selectSections)
  const live = useSessionSelector((session) => session.livePrompts.prompts)
  const promptCount = selectPromptCounts(customs, sections, live, scope).all
  const tab = useUiSelector(selectUiTab)
  const dispatch = useDispatch()
  const items = [
    {
      key: 'prompt',
      label: (
        <span className="csmm-tab-label">
          提示词
          {countBadge(promptCount)}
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
