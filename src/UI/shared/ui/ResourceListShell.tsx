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
            description={
              searching ? '没有匹配的条目' : groups.length > 1 ? '本组暂无条目' : emptyText
            }
          />
        ),
      })),
    [emptyText, groups, renderItem, searching],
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
      <Typography.Text strong className="csmm-resource-list-title">
        {title}
      </Typography.Text>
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
        <Skeleton active paragraph={{ rows: 4 }} />
      ) : groups.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={emptyText} />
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
