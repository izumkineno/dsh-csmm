import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { createAppStateFromSnapshot } from '../../../../src/UI/app/state/reducer'
import { PreviewPanel } from '../../../../src/UI/features/preview/PreviewPanel'
import { selectPreviewModel } from '../../../../src/UI/features/preview/selectors'
import { createSnapshot } from '../../fixtures/snapshot'

function emptyModel() {
  const state = createAppStateFromSnapshot(createSnapshot())
  return selectPreviewModel(state.session, state.catalog)
}

describe('PreviewPanel', { timeout: 60000 }, () => {
  it('shows a loading state while the preview data is being read', () => {
    render(<PreviewPanel model={emptyModel()} loading onCopy={() => undefined} />)

    expect(screen.getByRole('status', { name: '正在读取预览数据' })).toBeInTheDocument()
    expect(screen.queryByText('当前作用域没有生效配置集')).not.toBeInTheDocument()
  })

  it('shows a readable error and retries', async () => {
    const user = userEvent.setup()
    const onRetry = vi.fn()
    render(
      <PreviewPanel
        model={emptyModel()}
        error="宿主不可达"
        onRetry={onRetry}
        onCopy={() => undefined}
      />,
    )

    expect(screen.getByText('预览数据读取失败')).toBeInTheDocument()
    expect(screen.getByText('宿主不可达（E_UNEXPECTED）')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /重.?试/ }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('explains the master gate and links to the groups page when no group is effective', async () => {
    const user = userEvent.setup()
    const onOpenGroups = vi.fn()
    render(
      <PreviewPanel model={emptyModel()} onOpenGroups={onOpenGroups} onCopy={() => undefined} />,
    )

    expect(screen.getByText('当前作用域没有生效配置集')).toBeInTheDocument()
    expect(screen.getByText(/配置集是总闸/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '去配置集启用' }))
    expect(onOpenGroups).toHaveBeenCalledTimes(1)
  })
})
