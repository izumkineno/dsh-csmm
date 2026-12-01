import { useState } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { PanelDrawer } from '../../../../src/UI-next/shared/ui/PanelDrawer'
import { ThemeBridge } from '../../../../src/UI-next/theme/ThemeBridge'

function Harness() {
  const [open, setOpen] = useState(true)
  return (
    <ThemeBridge>
      <PanelDrawer open={open} title="面板抽屉" onClose={() => setOpen(false)}>
        <button type="button">内部按钮</button>
      </PanelDrawer>
    </ThemeBridge>
  )
}

describe('PanelDrawer', () => {
  it('traps focus, closes on Escape and releases panel scroll', async () => {
    const user = userEvent.setup()
    render(<Harness />)

    const dialog = await screen.findByRole('dialog')
    expect(screen.getByText('面板抽屉')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '内部按钮' })).toBeInTheDocument()
    const drawer = dialog.closest('.csmm-drawer')
    await waitFor(() => expect(drawer?.contains(document.activeElement)).toBe(true))
    const root = document.querySelector<HTMLElement>('.csmm-root')!
    expect(root.style.overflow).toBe('hidden')

    await user.tab()
    expect(dialog.contains(document.activeElement)).toBe(true)

    await user.keyboard('{Escape}')
    await waitFor(() => {
      const current = screen.queryByRole('dialog')
      if (current) expect(current).not.toBeVisible()
    })
    await waitFor(() => expect(root.style.overflow).toBe(''))
  })
})
