import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ErrorBoundary } from '../../../src/UI/app/ErrorBoundary'

let shouldThrow = true

function Flaky() {
  if (shouldThrow) throw new Error('boom')
  return <div>恢复了</div>
}

describe('ErrorBoundary', () => {
  it('contains a region error and can retry', async () => {
    const user = userEvent.setup()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    shouldThrow = true
    render(
      <ErrorBoundary title="主内容区渲染出错了">
        <Flaky />
      </ErrorBoundary>,
    )
    expect(screen.getByText('主内容区渲染出错了')).toBeInTheDocument()
    expect(screen.getByText('boom（E_UNEXPECTED）')).toBeInTheDocument()
    shouldThrow = false
    await user.click(screen.getByRole('button', { name: /重\s*试/ }))
    expect(screen.getByText('恢复了')).toBeInTheDocument()
  })
})
