import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { AppProviders } from '../../../src/UI-next/app/AppProviders'
import { useRegisterDirty } from '../../../src/UI-next/app/DirtyState'
import { PageTabs } from '../../../src/UI-next/app/PageTabs'
import { createAppStateFromSnapshot } from '../../../src/UI-next/app/state/reducer'
import { createFakePanelHost } from '../fixtures/host'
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

function DirtyProbe() {
  useRegisterDirty('page-tabs-test', true)
  return null
}

function renderTabs() {
  render(
    <AppProviders host={createFakePanelHost()} initialState={createAppStateFromSnapshot(snapshot)}>
      <PageTabs />
    </AppProviders>,
  )
}

describe('PageTabs', () => {
  it('shows counts and switches tabs', async () => {
    const user = userEvent.setup()
    renderTabs()
    const promptTab = screen.getByRole('tab', { name: /提示词/ })
    expect(within(promptTab).getByText('3')).toBeInTheDocument()
    expect(within(promptTab).getByText('提示词')).toBeInTheDocument()
    expect(within(screen.getByRole('tab', { name: /技能/ })).getByText('2')).toBeInTheDocument()
    expect(within(screen.getByRole('tab', { name: /MCP/ })).getByText('1')).toBeInTheDocument()
    expect(within(screen.getByRole('tab', { name: /配置集/ })).getByText('4')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: /技能/ }))
    expect(screen.getByRole('tab', { name: /技能/ })).toHaveAttribute('aria-selected', 'true')
  })

  it('asks before switching away from a dirty page', async () => {
    const user = userEvent.setup()
    render(
      <AppProviders
        host={createFakePanelHost()}
        initialState={createAppStateFromSnapshot(snapshot)}
      >
        <PageTabs />
        <DirtyProbe />
      </AppProviders>,
    )
    const promptTab = screen.getByRole('tab', { name: /提示词/ })
    const skillTab = screen.getByRole('tab', { name: /技能/ })

    await user.click(skillTab)
    expect((await screen.findAllByText('有未保存的更改')).length).toBeGreaterThan(0)
    expect(promptTab).toHaveAttribute('aria-selected', 'true')
    await user.click(screen.getByRole('button', { name: /继续编辑/ }))
    await waitFor(() => expect(screen.queryAllByText('有未保存的更改')).toHaveLength(0))
    expect(promptTab).toHaveAttribute('aria-selected', 'true')

    await user.click(skillTab)
    await user.click(await screen.findByRole('button', { name: /放弃更改并切换/ }))
    await waitFor(() => expect(skillTab).toHaveAttribute('aria-selected', 'true'))
  })
})
