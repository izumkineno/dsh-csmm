import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { NextApp } from '../../../src/UI/app/NextApp'
import { AppProviders } from '../../../src/UI/app/AppProviders'
import { useRegisterDirty } from '../../../src/UI/app/DirtyState'
import { createAppStateFromSnapshot } from '../../../src/UI/app/state/reducer'
import type { DshSkill } from '../../../src/shared/types'
import type { PanelHost } from '../../../src/UI/data/host'
import { createFakePanelHost } from '../fixtures/host'
import { createSnapshot } from '../fixtures/snapshot'

const workspace = { id: 'w1', title: '工作区一', path: 'E:/w1', trusted: false }

function DirtyProbe() {
  useRegisterDirty('shell-test', true)
  return null
}

function snapshot(revision: number, trusted = false) {
  return createSnapshot({
    revision,
    bootstrap: {
      workspaces: [{ ...workspace, trusted }],
      sections: [{ name: 'p1', source: 'prompt', tokens: 1, kind: 'section', text: '' }],
      groups: [{ id: 'g1', name: '默认组', scope: { kind: 'global' }, enabled: true, items: [] }],
    },
  })
}

describe('AppShell', () => {
  it('refreshes in place, switches scope with the workspace root and focuses the main region', async () => {
    const user = userEvent.setup()
    const initial = snapshot(3)
    const refreshed = snapshot(4)
    const switched = snapshot(5)
    const load = vi.fn()
    load.mockResolvedValueOnce(refreshed.bootstrap).mockResolvedValueOnce(switched.bootstrap)
    const snapshotFn = vi.fn()
    snapshotFn.mockResolvedValueOnce(refreshed).mockResolvedValueOnce(switched)
    const host = createFakePanelHost({
      load: load as PanelHost['load'],
      snapshot: snapshotFn as PanelHost['snapshot'],
    })

    render(
      <AppProviders host={host} initialState={createAppStateFromSnapshot(initial)}>
        <NextApp />
      </AppProviders>,
    )

    expect(screen.getByRole('link', { name: '跳到主内容' })).toHaveAttribute('href', '#csmm-main')
    expect(screen.getByRole('heading', { name: '提示词' })).toBeInTheDocument()
    expect(screen.getAllByText('未信任').length).toBeGreaterThan(0)

    const topbar = screen.getByText('提示词、技能与 MCP').closest('header')
    if (!topbar) throw new Error('topbar not found')
    await user.click(within(topbar).getByRole('button', { name: /刷新/ }))
    await waitFor(() => expect(load).toHaveBeenCalledTimes(1))
    expect(load).toHaveBeenNthCalledWith(1, { kind: 'global' }, undefined)
    expect(snapshotFn).toHaveBeenCalledTimes(1)

    await user.click(screen.getByText('工作区一'))
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2))
    expect(load).toHaveBeenNthCalledWith(2, { kind: 'workspace', id: 'w1' }, 'E:/w1')

    await user.click(screen.getByRole('tab', { name: /技能/ }))
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('main')))
  }, 60000)

  it('shows DSH skill and MCP counts without opening those pages', async () => {
    const dsh: DshSkill = {
      name: 'dsh-one',
      description: 'DSH 技能说明',
      source: 'bundled',
      provider: 'DSH',
      model: true,
      user: true,
      origin: 'global',
      rootPriority: 10,
      rootLabel: '内置根',
      canDisable: true,
      policy: 'on',
      policyFrom: 'default',
      disabled: false,
    }
    const host = createFakePanelHost({
      listDshSkills: vi.fn(async () => ({ scannedAt: '', skills: [dsh], errors: [] })),
    })
    const withServer = createSnapshot({
      bootstrap: {
        servers: [
          {
            name: 'm1',
            label: 'M1',
            scope: 'global',
            transport: 'stdio',
            tokens: 1,
            auth: 'none',
            tools: [],
            instructions: '',
          },
        ],
      },
    })

    render(
      <AppProviders host={host} initialState={createAppStateFromSnapshot(withServer)}>
        <NextApp />
      </AppProviders>,
    )

    const skillTab = screen.getByRole('tab', { name: /技能/ })
    const mcpTab = screen.getByRole('tab', { name: /MCP/ })
    expect(within(mcpTab).getByText('1')).toBeInTheDocument()
    await waitFor(() => expect(within(skillTab).getByText('1')).toBeInTheDocument())
  }, 60000)

  it('offers trust for an untrusted workspace and sends trust.set', async () => {
    const user = userEvent.setup()
    const untrusted = snapshot(3)
    const trusted = createSnapshot({
      revision: 4,
      bootstrap: {
        workspaces: [{ ...workspace, trusted: true }],
        sections: [{ name: 'p1', source: 'prompt', tokens: 1, kind: 'section', text: '' }],
        groups: [{ id: 'g1', name: '默认组', scope: { kind: 'global' }, enabled: true, items: [] }],
      },
    })
    const load = vi.fn(async () => untrusted.bootstrap)
    const snapshotFn = vi.fn().mockResolvedValueOnce(untrusted).mockResolvedValueOnce(trusted)
    const send = vi.fn(async () => undefined)
    const host = createFakePanelHost({
      load: load as PanelHost['load'],
      snapshot: snapshotFn as PanelHost['snapshot'],
      send: send as PanelHost['send'],
    })
    render(
      <AppProviders host={host} initialState={createAppStateFromSnapshot(untrusted)}>
        <NextApp />
      </AppProviders>,
    )

    await user.click(screen.getByText('工作区一'))
    expect(
      await screen.findByText('工作区未受信任，当前处于受限模式（W_TRUST）'),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '信任此工作区' }))
    await user.click(await screen.findByRole('button', { name: '信任并加载' }))
    await waitFor(() =>
      expect(send).toHaveBeenCalledWith(
        { type: 'trust.set', workspaceId: 'w1', trusted: true, expectedRevision: 3 },
        'E:/w1',
      ),
    )
    await waitFor(() => expect(screen.queryByText('当前工作区尚未信任')).not.toBeInTheDocument())
  }, 60000)

  it('revokes trust from the top bar and switches back to global', async () => {
    const user = userEvent.setup()
    const trusted = snapshot(3, true)
    const revoked = snapshot(4, false)
    const global = createSnapshot({ revision: 5 })
    const load = vi.fn(async () => global.bootstrap)
    const snapshotFn = vi
      .fn()
      .mockResolvedValueOnce(trusted)
      .mockResolvedValueOnce(revoked)
      .mockResolvedValueOnce(global)
    const send = vi.fn(async () => undefined)
    const host = createFakePanelHost({
      load: load as PanelHost['load'],
      snapshot: snapshotFn as PanelHost['snapshot'],
      send: send as PanelHost['send'],
    })
    render(
      <AppProviders host={host} initialState={createAppStateFromSnapshot(trusted)}>
        <NextApp />
      </AppProviders>,
    )

    await user.click(screen.getByText('工作区一'))
    const topbar = screen.getByText('提示词、技能与 MCP').closest('header')
    if (!topbar) throw new Error('topbar not found')
    await user.click(await within(topbar).findByRole('button', { name: '取消信任当前工作区' }))
    await user.click(await screen.findByRole('button', { name: '取消信任' }))
    await waitFor(() =>
      expect(send).toHaveBeenCalledWith(
        { type: 'trust.set', workspaceId: 'w1', trusted: false, expectedRevision: 3 },
        'E:/w1',
      ),
    )
    await waitFor(() => expect(load).toHaveBeenNthCalledWith(3, { kind: 'global' }, undefined))
    expect(screen.queryByRole('button', { name: '取消信任当前工作区' })).not.toBeInTheDocument()
  }, 60000)

  it('guards workspace switches even for an unselected MCP tool draft', async () => {
    const user = userEvent.setup()
    const initial = createAppStateFromSnapshot(snapshot(3))
    initial.mcp.filterDirty = { first: true, second: false }
    initial.mcp.selectedKey = 'second'
    const load = vi.fn(async () => snapshot(4).bootstrap)
    const host = createFakePanelHost({ load })
    render(
      <AppProviders host={host} initialState={initial}>
        <NextApp />
      </AppProviders>,
    )
    await user.click(screen.getByText('工作区一'))
    await user.click(await screen.findByRole('button', { name: /继续编辑/ }))
    expect(load).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.queryAllByText('有未保存的更改')).toHaveLength(0))
    await user.click(screen.getByText('工作区一'))
    await user.click(await screen.findByRole('button', { name: /放弃更改并继续/ }))
    await waitFor(() => expect(load).toHaveBeenCalledWith({ kind: 'workspace', id: 'w1' }, 'E:/w1'))
  }, 60000)

  it('asks before refreshing when a page has unsaved changes', async () => {
    const user = userEvent.setup()
    const load = vi.fn(async () => snapshot(4).bootstrap)
    const snapshotFn = vi.fn(async () => snapshot(4))
    const host = createFakePanelHost({
      load: load as PanelHost['load'],
      snapshot: snapshotFn as PanelHost['snapshot'],
    })
    render(
      <AppProviders host={host} initialState={createAppStateFromSnapshot(snapshot(3))}>
        <NextApp />
        <DirtyProbe />
      </AppProviders>,
    )

    const topbar = screen.getByText('提示词、技能与 MCP').closest('header')
    if (!topbar) throw new Error('topbar not found')
    await user.click(within(topbar).getByRole('button', { name: /刷新/ }))
    expect((await screen.findAllByText('有未保存的更改')).length).toBeGreaterThan(0)
    expect(load).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: /继续编辑/ }))
    await waitFor(() => expect(screen.queryAllByText('有未保存的更改')).toHaveLength(0))
    expect(load).not.toHaveBeenCalled()

    await user.click(within(topbar).getByRole('button', { name: /刷新/ }))
    await user.click(await screen.findByRole('button', { name: /放弃更改并继续/ }))
    await waitFor(() => expect(load).toHaveBeenCalledTimes(1))
  }, 60000)
})
