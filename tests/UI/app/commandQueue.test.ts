import { describe, expect, it, vi } from 'vitest'
import type { Bootstrap, CommandInput } from '../../../src/shared/types'
import { createCommandQueue, type CommandQueueRuntime } from '../../../src/UI/app/commandQueue'
import { createBootstrap, createSnapshot } from '../fixtures/snapshot'

const GLOBAL = { kind: 'global' as const }
const WORKSPACE = { kind: 'workspace' as const, id: 'w1' }

function command(name: string): CommandInput {
  return { type: 'mcp.toggle', scope: GLOBAL, name }
}

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function runtime(patch: Partial<CommandQueueRuntime> = {}): CommandQueueRuntime {
  return {
    host: {
      send: vi.fn(async () => undefined),
      load: vi.fn(async () => createBootstrap()),
      snapshot: vi.fn(async () => createSnapshot()),
    },
    initialScopeKey: 'global:',
    ...patch,
  }
}

describe('createCommandQueue', () => {
  it('serializes concurrent runs so the second send waits for the first', async () => {
    const gates = [deferred<void>(), deferred<void>()]
    let active = 0
    let maxActive = 0
    const sent: string[] = []
    const send = vi.fn(async (item: CommandInput) => {
      active += 1
      maxActive = Math.max(maxActive, active)
      const index = item.type === 'mcp.toggle' && item.name === 'b' ? 1 : 0
      await gates[index].promise
      active -= 1
      sent.push(item.type === 'mcp.toggle' ? item.name : '')
    })
    const queue = createCommandQueue(runtime({ host: { ...runtime().host, send } }))

    const first = queue.run([command('a')], { scope: GLOBAL })
    const second = queue.run([command('b')], { scope: GLOBAL })
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1))

    gates[0].resolve()
    await first
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2))
    gates[1].resolve()
    await second

    expect(maxActive).toBe(1)
    expect(sent).toEqual(['a', 'b'])
  })

  it('stops at the first failed command and keeps the HostError code', async () => {
    const send = vi.fn(async (item: CommandInput) => {
      if (item.type === 'mcp.toggle' && item.name === 'b') {
        throw Object.assign(new Error('storage busy'), { code: 'E_LOCKED' })
      }
    })
    const load = vi.fn(async () => createBootstrap())
    const queue = createCommandQueue(runtime({ host: { ...runtime().host, send, load } }))

    const result = await queue.run([command('a'), command('b'), command('c')], {
      scope: GLOBAL,
    })

    expect(send).toHaveBeenCalledTimes(2)
    expect(result.applied).toBe(1)
    expect(result.failed).toEqual([
      {
        index: 1,
        command: command('b'),
        error: '存储锁被占用或残留；稍后重试，或到配置集页工具栏打开「存储锁」检查（E_LOCKED）',
      },
    ])
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('keeps the queue usable after a failed run', async () => {
    let failOnce = true
    const send = vi.fn(async (item: CommandInput) => {
      if (failOnce && item.type === 'mcp.toggle' && item.name === 'a') {
        failOnce = false
        throw Object.assign(new Error('storage busy'), { code: 'E_LOCKED' })
      }
    })
    const queue = createCommandQueue(runtime({ host: { ...runtime().host, send } }))

    const first = await queue.run([command('a')], { scope: GLOBAL })
    const second = await queue.run([command('b')], { scope: GLOBAL })

    expect(first.failed).toHaveLength(1)
    expect(second.applied).toBe(1)
    expect(second.failed).toHaveLength(0)
    expect(send).toHaveBeenCalledTimes(2)
  })

  it('continues after failures when continueOnError is true', async () => {
    const send = vi.fn(async (item: CommandInput) => {
      if (item.type === 'mcp.toggle' && item.name === 'b') throw new Error('boom')
    })
    const queue = createCommandQueue(runtime({ host: { ...runtime().host, send } }))

    const result = await queue.run(
      [command('a'), command('b'), command('c')],
      {
        scope: GLOBAL,
      },
      { continueOnError: true },
    )

    expect(send).toHaveBeenCalledTimes(3)
    expect(result.applied).toBe(2)
    expect(result.failed).toHaveLength(1)
  })

  it('marks scopeChanged and skips the refresh when scope changed during sends', async () => {
    const send = vi.fn()
    const load = vi.fn(async () => createBootstrap())
    const queue = createCommandQueue(
      runtime({
        host: { ...runtime().host, send, load },
        initialScopeKey: 'global:',
      }),
    )
    send.mockImplementation(async () => {
      queue.setScopeKey('workspace:w1')
    })

    const result = await queue.run([command('a')], { scope: GLOBAL })

    expect(result.scopeChanged).toBe(true)
    expect(send).toHaveBeenCalledTimes(1)
    expect(load).not.toHaveBeenCalled()
  })

  it('drops a late snapshot when scope changes while loading', async () => {
    let current = 'global:'
    const gate = deferred<Bootstrap>()
    const load = vi.fn(() => gate.promise)
    const snapshot = vi.fn(async () => createSnapshot())
    const onSnapshot = vi.fn()
    const queue = createCommandQueue(
      runtime({
        host: { ...runtime().host, load, snapshot },
        initialScopeKey: current,
        onSnapshot,
      }),
    )

    const pending = queue.run([command('a')], { scope: GLOBAL })
    await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(1))
    current = 'workspace:w1'
    queue.setScopeKey(current)
    gate.resolve(createBootstrap())

    const result = await pending
    expect(result.scopeChanged).toBe(true)
    expect(onSnapshot).not.toHaveBeenCalled()
  })

  it('sends every command in one run and reloads only once', async () => {
    const send = vi.fn(async (_item: CommandInput) => undefined)
    const load = vi.fn(async () => createBootstrap())
    const queue = createCommandQueue(runtime({ host: { ...runtime().host, send, load } }))

    const result = await queue.run([command('a'), command('b')], { scope: GLOBAL })

    expect(result).toEqual({ applied: 2, failed: [], scopeChanged: false })
    expect(send).toHaveBeenCalledTimes(2)
    expect(send.mock.calls.map(([item]) => (item.type === 'mcp.toggle' ? item.name : ''))).toEqual([
      'a',
      'b',
    ])
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('reloads once and emits the new snapshot on success', async () => {
    const next = createSnapshot({ revision: 9 })
    const load = vi.fn(async () => createBootstrap())
    const snapshot = vi.fn(async () => next)
    const onSnapshot = vi.fn()
    const onFinished = vi.fn()
    const queue = createCommandQueue(
      runtime({
        host: { ...runtime().host, load, snapshot },
        initialScopeKey: 'workspace:w1',
        onSnapshot,
        onFinished,
      }),
    )

    const result = await queue.run([command('a')], {
      scope: WORKSPACE,
      workspaceRoot: 'E:/w1',
    })

    expect(result).toEqual({ applied: 1, failed: [], scopeChanged: false })
    expect(load).toHaveBeenCalledWith(WORKSPACE, 'E:/w1')
    expect(snapshot).toHaveBeenCalledTimes(1)
    expect(onSnapshot).toHaveBeenCalledWith(next, WORKSPACE)
    expect(onFinished).toHaveBeenCalledWith(result)
  })

  it('reports refresh failures without losing applied commands', async () => {
    const onRefreshError = vi.fn()
    const load = vi.fn(async () => {
      throw Object.assign(new Error('read failed'), { code: 'E_STATE' })
    })
    const queue = createCommandQueue(runtime({ host: { ...runtime().host, load }, onRefreshError }))

    const result = await queue.run([command('a')], { scope: GLOBAL })

    expect(result.applied).toBe(1)
    expect(result.failed).toEqual([])
    expect(onRefreshError).toHaveBeenCalledWith('宿主状态未就绪，请刷新后重试（E_STATE）')
  })

  it('finishes a timed-out command exactly once so pending can return to zero', async () => {
    const timeout = Object.assign(new Error('宿主请求超时（20000ms）（E_HTTP）'), {
      code: 'E_HTTP',
    })
    const send = vi.fn(async () => {
      throw timeout
    })
    const onFinished = vi.fn()
    const onError = vi.fn()
    const queue = createCommandQueue(
      runtime({ host: { ...runtime().host, send }, onFinished, onError }),
    )

    const result = await queue.run([command('a')], { scope: GLOBAL })

    expect(result.applied).toBe(0)
    expect(result.failed).toEqual([
      { index: 0, command: command('a'), error: '宿主请求超时（20000ms）（E_HTTP）' },
    ])
    // 命令级失败走 onFinished（write/succeeded）这一条终态回调；onError 只给队列级异常。
    expect(onError).not.toHaveBeenCalled()
    expect(onFinished).toHaveBeenCalledTimes(1)
    expect(onFinished).toHaveBeenCalledWith(result)
  })

  it('routes an unexpected scope failure to onError exactly once and never onFinished', async () => {
    const onFinished = vi.fn()
    const onError = vi.fn()
    const send = vi.fn(async () => undefined)
    const queue = createCommandQueue(
      runtime({ host: { ...runtime().host, send }, onFinished, onError }),
    )

    const run = queue.run([command('a')], { scope: null as unknown as typeof GLOBAL })
    await expect(run).rejects.toBeInstanceOf(TypeError)

    expect(send).not.toHaveBeenCalled()
    expect(onError).toHaveBeenCalledTimes(1)
    expect(onError.mock.calls[0]?.[0]).toMatch(/E_UNEXPECTED/)
    // 两个终态回调都发会让 pending 减两次，这里必须只有 onError。
    expect(onFinished).not.toHaveBeenCalled()
  })
})
