import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { PageTabs } from '../../../src/UI-next/app/PageTabs'
import { AppStateProvider } from '../../../src/UI-next/app/state/AppStateProvider'
import { createAppStateFromSnapshot } from '../../../src/UI-next/app/state/reducer'
import { createSnapshot } from '../fixtures/snapshot'

const snapshot = createSnapshot({
  bootstrap: {
    sections: [
      { name: 'p1', source: 'prompt', tokens: 1, kind: 'section', text: '' },
      { name: 'p2', source: 'prompt', tokens: 1, kind: 'section', text: '' },
      { name: 'c1', source: 'context', tokens: 1, kind: 'context', text: '' },
    ],
    skills: [
      {
        name: 's1',
        label: 'S1',
        scope: 'global',
        bytes: 1,
        model: true,
        user: true,
        desc: '',
        tokens: 1,
      },
      {
        name: 's2',
        label: 'S2',
        scope: 'global',
        bytes: 1,
        model: true,
        user: true,
        desc: '',
        tokens: 1,
      },
    ],
    servers: [
      {
        name: 'm1',
        label: 'M1',
        scope: 'global',
        status: 'connected',
        transport: 'stdio',
        tokens: 1,
        auth: 'none',
        tools: [],
        instructions: '',
      },
    ],
    groups: [
      { id: 'g1', name: 'G1', scope: { kind: 'global' }, enabled: true, items: [] },
      { id: 'g2', name: 'G2', scope: { kind: 'global' }, enabled: true, items: [] },
      { id: 'g3', name: 'G3', scope: { kind: 'global' }, enabled: true, items: [] },
      { id: 'g4', name: 'G4', scope: { kind: 'global' }, enabled: true, items: [] },
    ],
  },
})

describe('PageTabs', () => {
  it('shows counts and switches tabs', async () => {
    const user = userEvent.setup()
    render(
      <AppStateProvider initialState={createAppStateFromSnapshot(snapshot)}>
        <PageTabs />
      </AppStateProvider>,
    )
    const promptTab = screen.getByRole('tab', { name: /提示词/ })
    expect(within(promptTab).getByText('3')).toBeInTheDocument()
    expect(within(promptTab).getByText('提示词')).toBeInTheDocument()
    expect(within(screen.getByRole('tab', { name: /技能/ })).getByText('2')).toBeInTheDocument()
    expect(within(screen.getByRole('tab', { name: /MCP/ })).getByText('1')).toBeInTheDocument()
    expect(within(screen.getByRole('tab', { name: /配置集/ })).getByText('4')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: /技能/ }))
    expect(screen.getByRole('tab', { name: /技能/ })).toHaveAttribute('aria-selected', 'true')
  })
})
