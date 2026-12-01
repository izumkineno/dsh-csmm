import { useState } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { useConfirm } from '../../../../src/UI-next/shared/hooks/useConfirm'
import { ThemeBridge } from '../../../../src/UI-next/theme/ThemeBridge'

function Inner() {
  const confirm = useConfirm()
  const [result, setResult] = useState('idle')

  return (
    <>
      <button
        type="button"
        onClick={() => {
          void confirm({
            title: '删除该服务器？',
            content: '不可撤销',
            danger: true,
            okText: '删除',
          }).then((value) => setResult(String(value)))
        }}
      >
        打开确认
      </button>
      <span data-testid="result">{result}</span>
    </>
  )
}

function Harness() {
  return (
    <ThemeBridge>
      <Inner />
    </ThemeBridge>
  )
}

describe('useConfirm', () => {
  it('resolves true from the confirm button and mounts inside the panel root', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: '打开确认' }))

    const dialog = await screen.findByRole('dialog')
    expect(dialog.querySelector('.csmm-modal-confirm-title')).toHaveTextContent('删除该服务器？')
    expect(document.querySelector('.csmm-root')!.contains(dialog)).toBe(true)
    expect(dialog.querySelector('.csmm-btn-dangerous')).not.toBeNull()

    await user.click(screen.getByRole('button', { name: /删\s*除/ }))
    await waitFor(() => expect(screen.getByTestId('result')).toHaveTextContent('true'))
  })

  it('resolves false when cancelled', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: '打开确认' }))
    await screen.findByRole('dialog')

    await user.click(screen.getByRole('button', { name: /取\s*消/ }))
    await waitFor(() => expect(screen.getByTestId('result')).toHaveTextContent('false'))
  })
})
