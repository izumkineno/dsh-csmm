/** 全局与工作区作用域切换栏。 */

import { FolderOutlined, GlobalOutlined } from '@ant-design/icons'
import { Badge, Menu, Select, Tag, Typography } from 'antd'
import type { MenuProps } from 'antd'
import type { CatalogState } from './state/types'
import type { Scope, WorkspaceRecord } from '../../shared/types'
import { isSameScope, scopeKey } from '../shared/lib/scope'
import { selectCatalogCounts } from './state/selectors'
import { useCatalog, useCatalogSelector, useSession } from './state/StateContext'

function scopeResourceCount(catalog: CatalogState, scope: Scope): number {
  const key = scopeKey(scope)
  const groups = catalog.groups.filter((group) => scopeKey(group.scope) === key).length
  const customs = catalog.customs.filter((custom) => scopeKey(custom.scope) === key).length
  return groups + customs
}

function scopeItem(
  scope: Scope,
  title: string,
  subtitle: string,
  trusted: boolean,
  active: boolean,
  count: number,
) {
  return {
    key: scopeKey(scope),
    icon: scope.kind === 'global' ? <GlobalOutlined /> : <FolderOutlined />,
    label: (
      <div className="csmm-scope-item">
        <div className="csmm-scope-item-main">
          <div className="csmm-scope-item-title">
            <span className="csmm-scope-name" title={title}>
              {title}
            </span>
            {active ? <Tag color="processing">当前</Tag> : null}
            {!trusted ? <Tag color="warning">未信任</Tag> : null}
          </div>
          <span className="csmm-scope-path" title={subtitle}>
            {subtitle}
          </span>
        </div>
        <Badge
          className="csmm-scope-count"
          count={count}
          showZero
          size="small"
          color="var(--csmm-faint)"
        />
      </div>
    ),
  }
}

export function parseScopeKey(key: string): Scope {
  if (key === 'global:') return { kind: 'global' }
  if (key.startsWith('workspace:')) return { kind: 'workspace', id: key.slice('workspace:'.length) }
  return { kind: 'global' }
}

export function ScopeRail({ onSwitchScope }: { onSwitchScope: (scope: Scope) => void }) {
  const session = useSession()
  const catalog = useCatalog()
  const counts = useCatalogSelector(selectCatalogCounts)
  const globalScope: Scope = { kind: 'global' }
  const items: MenuProps['items'] = [
    scopeItem(
      globalScope,
      '全局',
      '全局作用域',
      true,
      isSameScope(session.scope, globalScope),
      scopeResourceCount(catalog, globalScope),
    ),
    ...session.workspaces.map((workspace: WorkspaceRecord) => {
      const scope: Scope = { kind: 'workspace', id: workspace.id }
      return scopeItem(
        scope,
        workspace.title,
        workspace.path,
        workspace.trusted === true,
        isSameScope(session.scope, scope),
        scopeResourceCount(catalog, scope),
      )
    }),
  ]

  return (
    <div className="csmm-scope-rail">
      <Typography.Text strong className="csmm-scope-heading">
        作用域
      </Typography.Text>
      <Menu
        aria-label="作用域列表"
        inlineIndent={8}
        items={items}
        mode="inline"
        onClick={({ key }) => onSwitchScope(parseScopeKey(key))}
        selectedKeys={[scopeKey(session.scope)]}
        style={{ background: 'transparent', borderInlineEnd: 'none' }}
      />
      <Typography.Text type="secondary" className="csmm-scope-total">
        共 {counts.groups} 个分组
      </Typography.Text>
    </div>
  )
}

export function ScopeSelect({ onSwitchScope }: { onSwitchScope: (scope: Scope) => void }) {
  const session = useSession()
  const options = [
    { value: scopeKey({ kind: 'global' }), label: '全局' },
    ...session.workspaces.map((workspace) => ({
      value: scopeKey({ kind: 'workspace', id: workspace.id }),
      label: workspace.trusted === true ? workspace.title : `${workspace.title}（未信任）`,
    })),
  ]

  return (
    <Select
      aria-label="选择作用域"
      onChange={(key: string) => onSwitchScope(parseScopeKey(key))}
      options={options}
      popupMatchSelectWidth={false}
      style={{ width: '100%' }}
      value={scopeKey(session.scope)}
    />
  )
}
