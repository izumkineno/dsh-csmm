/** 四页页签、计数与溢出菜单。 */

import { EllipsisOutlined } from '@ant-design/icons'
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
import { useConfirm } from '../shared/hooks/useConfirm'
import { useDirtyGuard } from '../shared/hooks/useDirtyGuard'
import { useAnyDirty } from './DirtyState'

function countBadge(count: number) {
  return (
    <Badge count={count} overflowCount={9999} showZero size="small" color="var(--csmm-muted)" />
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
  const confirm = useConfirm()
  const dirty = useAnyDirty()
  const guard = useDirtyGuard(dirty, () =>
    confirm({
      title: '有未保存的更改',
      content: '切换页签会丢失当前未保存的编辑。',
      okText: '放弃更改并切换',
      cancelText: '继续编辑',
    }),
  )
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
    <nav className="csmm-page-tabs" aria-label="资源页签">
      <Tabs
        activeKey={tab}
        aria-label="资源页签"
        locale={{ dropdownAriaLabel: '更多页签' }}
        more={{ icon: <EllipsisOutlined aria-label="更多页签" /> }}
        items={items}
        onChange={(key) => {
          if (!isPageTab(key) || key === tab) return
          void guard().then((ok) => {
            if (ok) dispatch({ type: 'ui/tabChanged', tab: key })
          })
        }}
        tabBarGutter={18}
        tabBarStyle={{ marginBottom: 0 }}
      />
    </nav>
  )
}
