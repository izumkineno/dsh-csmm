import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { CommandInput } from '../../../../src/shared/types'
import { CommandQueueProvider } from '../../../../src/UI-next/app/CommandQueueProvider'
import { AppStateProvider } from '../../../../src/UI-next/app/state/AppStateProvider'
import { createAppStateFromSnapshot } from '../../../../src/UI-next/app/state/reducer'
import { selectRevision } from '../../../../src/UI-next/app/state/selectors'
import { useSessionSelector } from '../../../../src/UI-next/app/state/StateContext'
import type { PanelHost } from '../../../../src/UI-next/data/host'
import { useCommandQueue } from '../../../../src/UI-next/shared/hooks/useCommandQueue'
import { createBootstrap, createSnapshot } from '../../fixtures/snapshot'

const WORKSPACE = { kind: 'workspace' as const, id: 'w1' }
const COMMAND: CommandInput = { type: 'mcp.toggle', scope: WORKSPACE, name: 'm1' }

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

describe('useCommandQueue', () => {
  it('uses the current scope and workspace root, and refreshes the revision', async () => {
    const gate = deferred<void>()
    const next = createSnapshot({ revision: 6 })
    const host = {
      send: vi.fn(() => gate.promise),
      load: vi.fn(async () => createBootstrap()),
      snapshot: vi.fn(async () => next),
    } as unknown as PanelHost
    const initial = createAppStateFromSnapshot(
      createSnapshot({
        revision: 5,
        bootstrap: {
          workspaces: [{ id: 'w1', title: 'W1', path: 'E:/w1', trusted: true }],
        },
      }),
      WORKSPACE,
    )
    const wrapper = ({ children }: { children: ReactNode }) => (
      <AppStateProvider initialState={initial}>
        <CommandQueueProvider host={host}>{children}</CommandQueueProvider>
      </AppStateProvider>
    )
    const { result } = renderHook(
      () => ({
        queue: useCommandQueue(),
        revision: useSessionSelector(selectRevision),
      }),
      { wrapper },
    )

    let pending!: Promise<unknown>
    act(() => {
      pending = result.current.queue.run([COMMAND])
    })
    expect(result.current.queue.pending).toBe(true)

    gate.resolve()
    await act(async () => {
      await pending
    })

    expect(result.current.queue.pending).toBe(false)
    expect(result.current.revision).toBe(6)
    expect(host.send).toHaveBeenCalledWith(COMMAND, 'E:/w1')
    expect(host.load).toHaveBeenCalledWith(WORKSPACE, 'E:/w1')
  })
})
