import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { BootScreen } from '../../../src/UI-next/view/BootScreen'

describe('BootScreen', () => {
  it('shows the loading state', () => {
    render(<BootScreen status="loading" />)
    expect(screen.getByText('正在连接 DSH 宿主…')).toBeInTheDocument()
  })

  it('shows the error state and calls retry', async () => {
    const onRetry = vi.fn()
    const user = userEvent.setup()
    render(<BootScreen status="error" message="E_HTTP" onRetry={onRetry} />)

    expect(screen.getByText('无法连接 DSH 宿主')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /重\s*试/ }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })
})
