import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { NextApp } from '../../../src/UI-next/app/NextApp'
import { AppProviders } from '../../../src/UI-next/app/AppProviders'
import { useRegisterDirty } from '../../../src/UI-next/app/DirtyState'
import { createAppStateFromSnapshot } from '../../../src/UI-next/app/state/reducer'
import type { PanelHost } from '../../../src/UI-next/data/host'
import { createFakePanelHost } from '../fixtures/host'
import { createSnapshot } from '../fixtures/snapshot'

const workspace = { id: 'w1', title: '工作区一', path: 'E:/w1', trusted: false }

function DirtyProbe() {
  useRegisterDirty('shell-test', true)
  return null
}

function snapshot(revision: number) {
  return createSnapshot({
    revision,
    bootstrap: {
      workspaces: [workspace],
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
  }, 15000)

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
  }, 15000)
})
