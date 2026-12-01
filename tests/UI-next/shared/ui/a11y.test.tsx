import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DeleteOutlined } from '@ant-design/icons'
import { describe, expect, it, vi } from 'vitest'
import { ThemeBridge } from '../../../../src/UI-next/theme/ThemeBridge'
import { DetailHeader } from '../../../../src/UI-next/shared/ui/DetailHeader'
import { EmptyState } from '../../../../src/UI-next/shared/ui/EmptyState'
import { EntityRow } from '../../../../src/UI-next/shared/ui/EntityRow'
import { ErrorState } from '../../../../src/UI-next/shared/ui/ErrorState'
import { IconButton } from '../../../../src/UI-next/shared/ui/IconButton'
import { KeyValueEditor } from '../../../../src/UI-next/shared/ui/KeyValueEditor'
import { LoadingState } from '../../../../src/UI-next/shared/ui/LoadingState'
import { MarkdownView } from '../../../../src/UI-next/shared/ui/MarkdownView'
import { ResourceListShell } from '../../../../src/UI-next/shared/ui/ResourceListShell'
import { StatusTag } from '../../../../src/UI-next/shared/ui/StatusTag'
import { TokenStat } from '../../../../src/UI-next/shared/ui/TokenStat'

function Gallery() {
  return (
    <ThemeBridge>
      <IconButton label="刷新" icon={<DeleteOutlined />} />
      <DetailHeader
        title="服务器 A"
        status={<StatusTag tone="success">已连接</StatusTag>}
        meta="stdio · 3 个工具"
        actions={<button type="button">编辑</button>}
      />
      <EntityRow
        title="服务器 B"
        status={<StatusTag>未测试</StatusTag>}
        onSelect={() => {}}
        actions={<IconButton label="删除服务器 B" icon={<DeleteOutlined />} />}
      />
      <ErrorState error={{ code: 'E_LOCKED', message: 'busy' }} onRetry={() => {}} />
      <KeyValueEditor value={[{ key: 'A', value: '1' }]} onChange={() => {}} />
      <ResourceListShell
        title="测试资源"
        groups={[{ key: 'a', label: '组 A', items: ['A1'] }]}
        query=""
        onQueryChange={() => {}}
        activeKey={['a']}
        onActiveKeyChange={() => {}}
        renderItem={(item) => <button type="button">{item}</button>}
        storageKey="dsh-csmm:test:a11y"
      />
      <EmptyState title="暂无数据" />
      <LoadingState label="正在加载" />
      <TokenStat tokens={1234} />
      <MarkdownView source="[文档](https://example.com)" />
    </ThemeBridge>
  )
}

describe('shared UI keyboard walk', () => {
  it('reaches every interactive shared control in DOM order with a usable name', async () => {
    const user = userEvent.setup()
    render(<Gallery />)

    const expected: Array<string | RegExp> = [
      '刷新',
      '编辑',
      /^服务器 B/,
      '删除服务器 B',
      /^重\s*试$/,
      '复制错误',
      '键 1',
      '值 1',
      '删除第 1 行',
      '添加一行',
      '搜索测试资源',
      '搜索',
      /组 A/,
      'A1',
      '文档',
    ]

    for (const name of expected) {
      await user.tab()
      expect(document.activeElement).toHaveAccessibleName(name)
    }
  })

  it('activates a row and an icon action from the keyboard', async () => {
    const user = userEvent.setup()
    const onSelect = vi.fn()
    const onDelete = vi.fn()
    render(
      <ThemeBridge>
        <EntityRow
          title="服务器 B"
          onSelect={onSelect}
          actions={<IconButton label="删除服务器 B" icon={<DeleteOutlined />} onClick={onDelete} />}
        />
      </ThemeBridge>,
    )

    screen.getByRole('button', { name: /^服务器 B/ }).focus()
    await user.keyboard('{Enter}')
    expect(onSelect).toHaveBeenCalledTimes(1)

    screen.getByRole('button', { name: '删除服务器 B' }).focus()
    await user.keyboard(' ')
    expect(onDelete).toHaveBeenCalledTimes(1)
  })
})
