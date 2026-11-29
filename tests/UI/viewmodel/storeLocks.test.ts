import test from 'node:test'
import assert from 'node:assert/strict'
import type {
  AppState,
  Bootstrap,
  CopyStrings,
  HostPort,
  Scope,
  StoreLockInspection,
} from '../../../src/UI/contracts'
import type { ActionContext, SyncResult } from '../../../src/UI/viewmodel/action-context'
import { createModalActions } from '../../../src/UI/viewmodel/actions/modals'
import { cloneState, makeInitialState } from '../../../src/UI/viewmodel/state'

const GLOBAL: Scope = { kind: 'global', id: null }

const EMPTY: Bootstrap = {
  workspaces: [],
  sections: [],
  skills: [],
  servers: [],
  groups: [],
  customs: [],
  activeGroup: {},
  disabledPrompts: [],
  copy: {} as CopyStrings,
}

const stale: StoreLockInspection = {
  kind: 'global',
  status: 'stale',
  path: 'E:/state/global/store.lock',
  pid: 123,
  createdAt: '2026-01-01T00:00:00.000Z',
  mtimeMs: 1,
  size: 12,
  fingerprint: '1:12:3',
  removable: true,
  reason: '进程 123 已退出，锁是残留',
}

const held: StoreLockInspection = {
  kind: 'workspace',
  id: 'ws-1',
  status: 'held',
  path: 'E:/state/ws-1/store.lock',
  pid: 456,
  mtimeMs: 1,
  size: 12,
  fingerprint: '1:12:4',
  removable: false,
  reason: '锁由存活进程 456 持有',
}

interface HarnessOptions {
  readonly listStoreLocks?: (scope?: Scope) => Promise<StoreLockInspection[]>
  readonly clearStoreLock?: (
    kind: 'global' | 'workspace',
    id: string | undefined,
    expectedFingerprint: string,
  ) => Promise<{ cleared: boolean }>
}

function harness(options: HarnessOptions = {}) {
  let state: AppState = makeInitialState({ ...EMPTY })
  state.scope = { ...GLOBAL }
  const commands: Record<string, unknown>[] = []
  const host: HostPort = {
    bootstrap: () => ({ ...EMPTY }),
    testConnection: async () => ({ status: 'connected', tools: [], message: '', toast: '' }),
    listStoreLocks: options.listStoreLocks,
    clearStoreLock: options.clearStoreLock,
  }
  const mutate = (fn: (s: AppState) => void) => {
    const next = cloneState(state)
    fn(next)
    state = next
  }
  const toast = (message: string) => mutate((s) => {
    s.toasts.push({ id: s.toasts.length + 1, msg: message })
  })
  const ctx: ActionContext = {
    getState: () => state,
    mutate,
    host,
    sync: (command) => { commands.push(command) },
    syncMany: async (list) => {
      commands.push(...list)
      return { applied: list.length, failed: [], scopeChanged: false } satisfies SyncResult
    },
    pushToast: (s, message) => {
      const id = s.toasts.length + 1
      s.toasts.push({ id, msg: message })
      return id
    },
    toast,
  }
  return {
    actions: createModalActions(ctx),
    get state() { return state },
    commands,
    messages: () => state.toasts.map((item) => item.msg),
  }
}

test('openStoreLocks 打开面板并加载全局与工作区锁', async () => {
  const calls: Array<Scope | undefined> = []
  const h = harness({
    listStoreLocks: async (scope) => {
      calls.push(scope)
      return [stale, held]
    },
  })
  h.actions.openStoreLocks()
  assert.equal(h.state.modal?.type, 'storeLocks')
  await h.actions.refreshStoreLocks()
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(calls.length, 2)
  assert.equal(h.state.storeLocks.status, 'ready')
  assert.deepEqual(h.state.storeLocks.locks.map((lock) => lock.kind), ['global', 'workspace'])
  assert.equal(h.state.storeLocks.error, null)
})

test('refreshStoreLocks 把宿主异常保留为错误状态', async () => {
  const h = harness({ listStoreLocks: async () => { throw new Error('scan failed') } })
  await h.actions.refreshStoreLocks()
  assert.equal(h.state.storeLocks.status, 'error')
  assert.match(h.state.storeLocks.error ?? '', /scan failed/)
  assert.deepEqual(h.state.storeLocks.locks, [])
})

test('refreshStoreLocks 在宿主没有诊断接口时给出明确错误', async () => {
  const h = harness()
  await h.actions.refreshStoreLocks()
  assert.equal(h.state.storeLocks.status, 'error')
  assert.match(h.state.storeLocks.error ?? '', /宿主未提供存储锁诊断接口/)
})

test('clearStoreLock 成功后刷新列表并提示，不发送写命令', async () => {
  let locks: StoreLockInspection[] = [stale]
  const clearCalls: Array<['global' | 'workspace', string | undefined, string]> = []
  const h = harness({
    listStoreLocks: async () => locks,
    clearStoreLock: async (kind, id, fingerprint) => {
      clearCalls.push([kind, id, fingerprint])
      locks = []
      return { cleared: true }
    },
  })
  await h.actions.refreshStoreLocks()
  const ok = await h.actions.clearStoreLock(stale)
  assert.equal(ok, true)
  assert.deepEqual(clearCalls, [['global', undefined, '1:12:3']])
  assert.deepEqual(h.state.storeLocks.locks, [])
  assert.equal(h.state.storeLocks.clearingKey, null)
  assert.equal(h.commands.length, 0)
  assert.ok(h.messages().some((message) => message.includes('已清理残留存储锁')))
})

test('clearStoreLock 失败时保留列表并报告 E_LOCKED 指引', async () => {
  const h = harness({
    listStoreLocks: async () => [stale],
    clearStoreLock: async () => { throw new Error('E_LOCKED: 存储锁仍在使用') },
  })
  await h.actions.refreshStoreLocks()
  const ok = await h.actions.clearStoreLock(stale)
  assert.equal(ok, false)
  assert.equal(h.state.storeLocks.locks.length, 1)
  assert.equal(h.state.storeLocks.clearingKey, null)
  assert.equal(h.commands.length, 0)
  const text = h.messages().join('\n')
  assert.match(text, /清理存储锁失败/)
  assert.match(text, /存储锁被占用或残留/)
  assert.match(text, /（E_LOCKED）/)
})
