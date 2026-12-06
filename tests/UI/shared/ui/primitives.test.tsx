import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DeleteOutlined } from '@ant-design/icons'
import { describe, expect, it, vi } from 'vitest'
import { ThemeBridge } from '../../../../src/UI/theme/ThemeBridge'
import { DetailHeader } from '../../../../src/UI/shared/ui/DetailHeader'
import { EmptyState } from '../../../../src/UI/shared/ui/EmptyState'
import { EntityRow } from '../../../../src/UI/shared/ui/EntityRow'
import { ErrorState } from '../../../../src/UI/shared/ui/ErrorState'
import { IconButton } from '../../../../src/UI/shared/ui/IconButton'
import { LoadingState } from '../../../../src/UI/shared/ui/LoadingState'
import { StatusTag } from '../../../../src/UI/shared/ui/StatusTag'
import { TokenStat } from '../../../../src/UI/shared/ui/TokenStat'

function renderInTheme(node: React.ReactNode) {
  return render(<ThemeBridge>{node}</ThemeBridge>)
}

describe('shared UI primitives', () => {
  it('IconButton exposes its label to assistive technology', () => {
    renderInTheme(<IconButton label="删除服务器" icon={<DeleteOutlined />} />)
    expect(screen.getByRole('button', { name: '删除服务器' })).toBeInTheDocument()
  })

  it('IconButton shows the hint instead of a native title tooltip', async () => {
    const user = userEvent.setup()
    renderInTheme(<IconButton label="测试连接" hint="通过宿主真实探测" icon={<DeleteOutlined />} />)
    const button = screen.getByRole('button', { name: '测试连接' })
    expect(button).not.toHaveAttribute('title')

    await user.hover(button)
    const tooltip = await screen.findByText('通过宿主真实探测')
    expect(tooltip).toBeInTheDocument()
    const container = document.querySelector('.csmm-root .csmm-tooltip .csmm-tooltip-container')
    expect(container).toHaveTextContent('测试连接')
    expect(container).toHaveTextContent('通过宿主真实探测')
  })

  it('renders status, empty, loading and token states with their semantics', () => {
    renderInTheme(
      <>
        <StatusTag tone="success">已连接</StatusTag>
        <EmptyState title="暂无服务器" description="先添加一台" action={<button>添加</button>} />
        <LoadingState label="正在加载服务器" />
        <TokenStat tokens={1234} />
      </>,
    )
    expect(screen.getByText('已连接')).toHaveClass('csmm-tag')
    expect(screen.getByText('暂无服务器')).toBeInTheDocument()
    expect(screen.getByText('先添加一台')).toBeInTheDocument()
    expect(screen.getByRole('status', { name: '正在加载服务器' })).toBeInTheDocument()
    expect(screen.getByText('1,234')).toBeInTheDocument()
    expect(screen.getByText('tok')).toBeInTheDocument()
  })

  it('DetailHeader keeps actions in their own region', async () => {
    const user = userEvent.setup()
    const onAction = vi.fn()
    renderInTheme(
      <DetailHeader
        title="服务器 A"
        status={<StatusTag tone="warning">未测试</StatusTag>}
        meta="stdio · 3 个工具"
        actions={<button onClick={onAction}>编辑</button>}
      />,
    )
    expect(screen.getByRole('heading', { name: '服务器 A' })).toBeInTheDocument()
    expect(screen.getByText('stdio · 3 个工具')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '编辑' }))
    expect(onAction).toHaveBeenCalledTimes(1)
  })

  it('EntityRow selects from the main button and keeps actions outside it', async () => {
    const user = userEvent.setup()
    const onSelect = vi.fn()
    const onDelete = vi.fn()
    renderInTheme(
      <EntityRow
        title="服务器 A"
        status={<StatusTag>已连接</StatusTag>}
        selected
        onSelect={onSelect}
        actions={<IconButton label="删除服务器 A" icon={<DeleteOutlined />} onClick={onDelete} />}
      />,
    )
    const main = screen.getByRole('button', { name: /^服务器 A/ })
    expect(main).toHaveAttribute('aria-pressed', 'true')
    await user.click(main)
    await user.click(screen.getByRole('button', { name: '删除服务器 A' }))
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(onDelete).toHaveBeenCalledTimes(1)
  })

  it('ErrorState shows the host code, retries and offers a copy action', async () => {
    const user = userEvent.setup()
    const onRetry = vi.fn()
    renderInTheme(<ErrorState error={{ code: 'E_LOCKED', message: 'busy' }} onRetry={onRetry} />)
    expect(screen.getByText(/E_LOCKED/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '复制错误' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /重\s*试/ }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })
})
