import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { useToast } from '../../../../src/UI-next/shared/hooks/useToast'
import { ThemeBridge } from '../../../../src/UI-next/theme/ThemeBridge'

function Inner() {
  const toast = useToast()
  return (
    <>
      <button type="button" onClick={() => toast.success('已保存')}>
        成功提示
      </button>
      <button
        type="button"
        onClick={() =>
          toast.undo('已删除 3 个工具', () => {
            toast.success('已撤销')
          })
        }
      >
        撤销提示
      </button>
    </>
  )
}

describe('useToast', () => {
  it('renders message and undo notification feedback through App context', async () => {
    const user = userEvent.setup()
    render(
      <ThemeBridge>
        <Inner />
      </ThemeBridge>,
    )

    await user.click(screen.getByRole('button', { name: '成功提示' }))
    expect(await screen.findByText('已保存')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '撤销提示' }))
    expect(await screen.findByText('已删除 3 个工具')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^撤\s*销$/ }))
    await waitFor(() => expect(screen.getByText('已撤销')).toBeInTheDocument())
  })
})
