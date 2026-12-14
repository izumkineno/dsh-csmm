import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { CommandInput } from '../../../../src/shared/types'
import { CommandQueueProvider } from '../../../../src/UI/app/CommandQueueProvider'
import { AppStateProvider } from '../../../../src/UI/app/state/AppStateProvider'
import { createAppStateFromSnapshot } from '../../../../src/UI/app/state/reducer'
import { selectRevision } from '../../../../src/UI/app/state/selectors'
import { useSessionSelector } from '../../../../src/UI/app/state/StateContext'
import type { PanelHost } from '../../../../src/UI/data/host'
import { useCommandQueue } from '../../../../src/UI/shared/hooks/useCommandQueue'
import { createBootstrap, createSnapshot } from '../../fixtures/snapshot'

const WORKSPACE = { kind: 'workspace' as const, id: 'w1' }
const COMMAND: CommandInput = { type: 'mcp.toggle', scope: WORKSPACE, name: 'm1' }

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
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

  it('releases pending after a timed-out send', async () => {
    const gate = deferred<void>()
    const host = {
      send: vi.fn(() => gate.promise),
      load: vi.fn(async () => createBootstrap()),
      snapshot: vi.fn(async () => createSnapshot({ revision: 5 })),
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
    const { result } = renderHook(() => useCommandQueue(), { wrapper })

    let pending!: Promise<unknown>
    act(() => {
      pending = result.current.run([COMMAND])
    })
    expect(result.current.pending).toBe(true)
    await vi.waitFor(() => expect(host.send).toHaveBeenCalledTimes(1))

    gate.reject(new Error('宿主请求超时（20ms）（E_HTTP）'))
    let outcome: { failed: unknown[] } | undefined
    await act(async () => {
      outcome = (await pending) as { failed: unknown[] }
    })

    // 超时被队列归一为失败结果，write/pending 必须回零，否则后续写入永远排队。
    expect(outcome?.failed).toHaveLength(1)
    expect(result.current.pending).toBe(false)
  })
})
