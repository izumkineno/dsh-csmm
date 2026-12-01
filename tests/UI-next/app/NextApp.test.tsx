import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { createSnapshot } from '../fixtures/snapshot'
import { NextApp } from '../../../src/UI-next/app/NextApp'
import { AppStateProvider } from '../../../src/UI-next/app/state/AppStateProvider'
import { createAppStateFromSnapshot } from '../../../src/UI-next/app/state/reducer'

const snapshot = createSnapshot({ revision: 3 })

describe('NextApp', () => {
  it('shows the four tabs, reads bootstrap and switches to MCP', async () => {
    const user = userEvent.setup()
    render(
      <AppStateProvider initialState={createAppStateFromSnapshot(snapshot)}>
        <NextApp />
      </AppStateProvider>,
    )
    expect(screen.getByRole('tab', { name: '提示词' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'MCP' })).toBeInTheDocument()
    expect(screen.getByText('当前宿主 revision 3')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'MCP' }))
    expect(screen.getByText('MCP 页迁移中')).toBeInTheDocument()
  })
})
