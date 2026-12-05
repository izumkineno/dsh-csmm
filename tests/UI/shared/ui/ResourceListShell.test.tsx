import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ResourceListShell } from '../../../../src/UI/shared/ui/ResourceListShell'

const STORAGE_KEY = 'dsh-csmm:ui:v2:groups:global:test'

const groups = [
  { key: 'a', label: '组 A', items: ['A1', 'A2'] },
  { key: 'b', label: '组 B', items: ['B1'] },
]

function Harness({
  initialKeys = [],
  loading = false,
  error = null,
  onRetry,
  emptyGroups = false,
}: {
  initialKeys?: string[]
  loading?: boolean
  error?: string | null
  onRetry?: () => void
  emptyGroups?: boolean
}) {
  const [query, setQuery] = useState('')
  const [activeKey, setActiveKey] = useState(initialKeys)
  return (
    <ResourceListShell
      title="测试资源"
      groups={emptyGroups ? [] : groups}
      query={query}
      onQueryChange={setQuery}
      activeKey={activeKey}
      onActiveKeyChange={setActiveKey}
      renderItem={(item) => <button type="button">{item}</button>}
      loading={loading}
      error={error}
      onRetry={onRetry}
      emptyText="没有资源"
      storageKey={STORAGE_KEY}
    />
  )
}

function PortalHarness() {
  const [target, setTarget] = useState<HTMLDivElement | null>(null)
  const [query, setQuery] = useState('')
  return (
    <div>
      <div className="test-toolbar-target" ref={setTarget} />
      <ResourceListShell
        title="测试资源"
        groups={groups}
        query={query}
        onQueryChange={setQuery}
        activeKey={['a', 'b']}
        onActiveKeyChange={() => {}}
        renderItem={(item) => <button type="button">{item}</button>}
        storageKey={STORAGE_KEY}
        searchTarget={target}
      />
    </div>
  )
}

describe('ResourceListShell', () => {
  beforeEach(() => window.localStorage.clear())

  it('portals the search box into the page toolbar target', () => {
    const { container } = render(<PortalHarness />)
    const target = container.querySelector('.test-toolbar-target')
    expect(target?.querySelector('input[type="search"]')).not.toBeNull()
  })

  it('renders groups, counts, valid aria-controls targets and persists collapse state', async () => {
    const user = userEvent.setup()
    render(<Harness />)

    expect(screen.getByText('测试资源')).toBeInTheDocument()
    expect(screen.getByText('组 A')).toBeInTheDocument()
    expect(screen.getByText('B1')).toBeInTheDocument()
    expect(screen.getByText('B1')).not.toBeVisible()

    for (const control of document.querySelectorAll('[aria-controls]')) {
      expect(document.getElementById(control.getAttribute('aria-controls')!)).not.toBeNull()
    }

    await user.click(screen.getByText('组 A'))
    expect(screen.getByText('A1')).toBeVisible()
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY)!)).toEqual(['a'])
  })

  it('forces every group open while searching and restores the persisted keys on clear', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const search = screen.getByRole('searchbox')

    await user.click(screen.getByText('组 A'))
    expect(screen.getByText('B1')).not.toBeVisible()

    await user.type(search, 'B')
    expect(screen.getByText('B1')).toBeVisible()

    await user.click(screen.getByText('组 A'))
    expect(screen.getByText('B1')).toBeVisible()

    await user.clear(search)
    expect(screen.getByText('B1')).not.toBeVisible()
    expect(screen.getByText('A1')).toBeVisible()
  })

  it('restores all groups when clearing search before any collapse state was saved', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const search = screen.getByRole('searchbox')

    await user.type(search, 'A')
    expect(screen.getByText('A1')).toBeVisible()
    await user.clear(search)

    expect(screen.getByText('A1')).toBeVisible()
    expect(screen.getByText('B1')).toBeVisible()
  })

  it('shows loading, error and empty states without rendering an empty list', async () => {
    const user = userEvent.setup()
    const retry = vi.fn()
    const { rerender } = render(<Harness loading />)
    expect(document.querySelector('.ant-skeleton, .csmm-skeleton')).not.toBeNull()

    rerender(<Harness error="加载失败" onRetry={retry} />)
    expect(screen.getByText('加载失败')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /重\s*试/ }))
    expect(retry).toHaveBeenCalledOnce()

    rerender(<Harness emptyGroups />)
    expect(screen.getByText('没有资源')).toBeInTheDocument()
  })
})
