import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { AppProviders } from '../../../src/UI-next/app/AppProviders'
import { NextApp } from '../../../src/UI-next/app/NextApp'
import { createAppStateFromSnapshot } from '../../../src/UI-next/app/state/reducer'
import { createFakePanelHost } from '../fixtures/host'
import { createSnapshot } from '../fixtures/snapshot'

const snapshot = createSnapshot({ revision: 3 })

describe('NextApp', () => {
  it('shows the four tabs, reads bootstrap and switches to MCP', async () => {
    const user = userEvent.setup()
    render(
      <AppProviders
        host={createFakePanelHost()}
        initialState={createAppStateFromSnapshot(snapshot)}
      >
        <NextApp />
      </AppProviders>,
    )
    expect(screen.getByRole('tab', { name: /提示词/ })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /MCP/ })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '提示词' })).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: /MCP/ }))
    expect(screen.getByRole('heading', { name: 'MCP 服务器' })).toBeInTheDocument()
  })
})
