import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { PanelRoot } from '../../../src/UI-next/app/PanelRoot'
import { createFakePanelHost } from '../fixtures/host'
import { createSnapshot } from '../fixtures/snapshot'

describe('PanelRoot', () => {
  it('renders the bootstrap loading gate', () => {
    render(
      <PanelRoot boot={{ status: 'loading' }} host={createFakePanelHost()}>
        <div>面板内容</div>
      </PanelRoot>,
    )
    expect(screen.getByRole('status')).toHaveTextContent('正在连接 DSH 宿主')
    expect(screen.queryByText('面板内容')).not.toBeInTheDocument()
  })

  it('renders the bootstrap error gate with a retry callback', async () => {
    const user = userEvent.setup()
    const onRetry = vi.fn()
    render(
      <PanelRoot
        boot={{ status: 'error', error: new Error('E_TRUST') }}
        host={createFakePanelHost()}
        onRetry={onRetry}
      >
        <div>面板内容</div>
      </PanelRoot>,
    )
    expect(screen.getByText('先信任工作区（E_TRUST）')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /重\s*试/ }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('mounts the panel after the first snapshot', () => {
    render(
      <PanelRoot
        boot={{ status: 'ready', snapshot: createSnapshot({ revision: 9 }) }}
        host={createFakePanelHost()}
      >
        <div>面板内容</div>
      </PanelRoot>,
    )
    expect(screen.getByText('面板内容')).toBeInTheDocument()
  })
})
