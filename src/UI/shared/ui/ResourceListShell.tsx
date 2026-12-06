/** 分组、搜索、折叠与空/错/载的列表壳。 */

import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { SearchOutlined } from '@ant-design/icons'
import { Alert, Button, Collapse, Empty, Input, Listy, Skeleton, Typography } from 'antd'
import { isStringArray, useLocalStorage } from '../hooks/useLocalStorage'

export interface ResourceListGroup<T> {
  key: string
  label: string
  items: T[]
}

export interface ResourceListShellProps<T> {
  title: string
  groups: Array<ResourceListGroup<T>>
  query: string
  onQueryChange(value: string): void
  activeKey: string[]
  onActiveKeyChange(keys: string[]): void
  renderItem(item: T, groupKey: string): ReactNode
  loading?: boolean
  error?: string | null
  onRetry?(): void
  emptyText?: string
  /** 空态下的主操作；列表有分组但全空时也会显示。 */
  emptyAction?: ReactNode
  storageKey: string
  /** 把搜索框渲染到页面工具栏的挂载点；为空时渲染在列表内。 */
  searchTarget?: HTMLElement | null
}

/** 分组、搜索、折叠、计数与空/错/载的唯一列表壳；不承载业务行。 */
export function ResourceListShell<T>({
  title,
  groups,
  query,
  onQueryChange,
  activeKey,
  onActiveKeyChange,
  renderItem,
  loading = false,
  error = null,
  onRetry,
  emptyText = '暂无数据',
  emptyAction,
  storageKey,
  searchTarget = null,
}: ResourceListShellProps<T>) {
  const [storedKeys, setStoredKeys] = useLocalStorage<string[]>(storageKey, [], isStringArray)
  const hydrated = useRef(false)

  useEffect(() => {
    if (hydrated.current) return
    hydrated.current = true
    if (activeKey.length === 0 && storedKeys.length > 0) onActiveKeyChange(storedKeys)
  }, [activeKey, onActiveKeyChange, storedKeys])

  const searching = query.trim().length > 0
  const allEmpty = groups.every((group) => group.items.length === 0)
  const effectiveActiveKey = searching ? groups.map((group) => group.key) : activeKey

  const items = useMemo(
    () =>
      groups.map((group) => ({
        key: group.key,
        forceRender: true,
        label: (
          <span className="csmm-resource-list-group-label">
            <span>{group.label}</span>
            <span className="csmm-resource-list-count">{group.items.length}</span>
          </span>
        ),
        children: group.items.length ? (
          <Listy
            items={group.items}
            virtual={false}
            rowKey={(_, index) => `${group.key}:${index}`}
            itemRender={(item) => (
              <div className="csmm-resource-list-item">{renderItem(item, group.key)}</div>
            )}
          />
        ) : (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={searching ? '没有匹配的条目' : '本组暂无条目'}
          />
        ),
      })),
    [emptyAction, emptyText, groups, renderItem, searching],
  )

  const handleQueryChange = (value: string) => {
    const wasSearching = searching
    onQueryChange(value)
    if (wasSearching && value.trim() === '') {
      const restore = storedKeys.length ? storedKeys : groups.map((group) => group.key)
      onActiveKeyChange(restore)
    }
  }

  const handleActiveKeyChange = (keys: string[]) => {
    if (searching) return
    setStoredKeys(keys)
    onActiveKeyChange(keys)
  }

  const search = (
    <Input.Search
      allowClear
      aria-label={`搜索${title}`}
      searchIcon={<SearchOutlined aria-label="搜索" />}
      placeholder={`搜索${title}`}
      value={query}
      onChange={(event) => handleQueryChange(event.target.value)}
    />
  )

  return (
    <section className="csmm-resource-list" aria-label={title}>
      <Typography.Title level={3} aria-label={`${title}列表`} className="csmm-resource-list-title">
        {title}
      </Typography.Title>
      {searchTarget ? createPortal(search, searchTarget) : search}
      {error ? (
        <Alert
          type="error"
          showIcon
          title={error}
          action={
            onRetry ? (
              <Button size="small" onClick={onRetry}>
                重试
              </Button>
            ) : undefined
          }
        />
      ) : loading ? (
        <div role="status" aria-live="polite" aria-label={`正在加载${title}`}>
          <Skeleton active paragraph={{ rows: 4 }} />
          <span className="csmm-visually-hidden">正在加载{title}</span>
        </div>
      ) : groups.length === 0 || allEmpty ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={searching ? '没有匹配的条目' : emptyText}
        >
          {searching ? undefined : emptyAction}
        </Empty>
      ) : (
        <Collapse
          activeKey={effectiveActiveKey}
          items={items}
          onChange={(keys) =>
            handleActiveKeyChange(Array.isArray(keys) ? keys.map(String) : [String(keys)])
          }
        />
      )}
    </section>
  )
}
