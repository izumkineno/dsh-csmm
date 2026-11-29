import test from 'node:test'
import assert from 'node:assert/strict'
import type { AppState, Bootstrap, CopyStrings, HostPort, Scope } from '../../../src/UI/contracts'
import { HostError } from '../../../src/client/hostPort'
import { commitCommands, createWriteQueue } from '../../../src/UI/viewmodel/commit'
import { makeInitialState } from '../../../src/UI/viewmodel/state'

const GLOBAL: Scope = { kind: 'global', id: null }
const WORKSPACE: Scope = { kind: 'workspace', id: 'ws-1' }

function bootstrap(groups: Bootstrap['groups'] = []): Bootstrap {
  return {
    workspaces: [{ id: 'ws-1', title: 'repo', path: 'E:/repo', trusted: true, current: true }],
    sections: [],
    skills: [],
    servers: [],
    groups,
    customs: [],
    activeGroup: {},
    disabledPrompts: [],
    copy: {} as CopyStrings,
  }
}

function stateFor(scope: Scope = GLOBAL): AppState {
  const state = makeInitialState(bootstrap())
  state.scope = { ...scope }
  return state
}

function hostWith(send: (command: Record<string, unknown>) => void, load?: (scope: Scope) => Promise<Bootstrap>): HostPort {
  return {
    bootstrap: () => bootstrap(),
    testConnection: async () => ({ status: 'connected', tools: [], message: '', toast: '' }),
    send: async (command) => { send(command) },
    load: load ? async (scope) => load(scope) : undefined,
  }
}

test('commitCommands sends every command and reloads once', async () => {
  let state = stateFor()
  const sent: Record<string, unknown>[] = []
  let loads = 0
  const loaded = bootstrap([{ id: 'g2', name: '新组', scope: GLOBAL, enabled: true, items: [] }])
  const host = hostWith(() => undefined, async () => { loads += 1; return loaded })
  host.send = async (command) => { sent.push(command) }
  const result = await commitCommands({
    host,
    getState: () => state,
    setState: (updater) => { state = updater(state) },
    toast: (message) => { throw new Error(message) },
    workspaceRoot: () => undefined,
  }, [{ type: 'one' }, { type: 'two' }])
  assert.deepEqual(sent, [{ type: 'one' }, { type: 'two' }])
  assert.equal(loads, 1)
  assert.equal(state.groups.length, 1)
  assert.deepEqual(result, { applied: 2, failed: [], scopeChanged: false })
})

test('commitCommands does not apply a stale bootstrap after the scope changed', async () => {
  let state = stateFor(GLOBAL)
  const sent: Record<string, unknown>[] = []
  let loads = 0
  const host = hostWith(() => undefined, async () => { loads += 1; return bootstrap() })
  host.send = async (command) => {
    sent.push(command)
    state = { ...state, scope: { ...WORKSPACE } }
  }
  const result = await commitCommands({
    host,
    getState: () => state,
    setState: (updater) => { state = updater(state) },
    toast: (message) => { throw new Error(message) },
    workspaceRoot: () => 'E:/repo',
  }, [{ type: 'one' }])
  assert.equal(sent.length, 1)
  assert.equal(loads, 0)
  assert.equal(state.scope.kind, 'workspace')
  assert.equal(result.scopeChanged, true)
})

test('commitCommands preserves HostError codes without duplicating an existing prefix', async () => {
  let state = stateFor()
  const failures: unknown[] = [
    new HostError('E_REVISION', 409, 'revision conflict: expected 42, current 43'),
    new HostError('E_LOCKED', 423, 'E_LOCKED: another save is running'),
    new Error('disk full'),
  ]
  const host = hostWith((command) => { throw failures[Number(command.seq)] })
  const result = await commitCommands({
    host,
    getState: () => state,
    setState: (updater) => { state = updater(state) },
    toast: (message) => { throw new Error(message) },
    workspaceRoot: () => undefined,
  }, [{ seq: 0 }, { seq: 1 }, { seq: 2 }], { continueOnError: true })
  assert.equal(result.applied, 0)
  assert.deepEqual(result.failed.map((failure) => failure.error), [
    'E_REVISION: revision conflict: expected 42, current 43',
    'E_LOCKED: another save is running',
    'disk full',
  ])
})

/** 模拟 hostPort.send：发送前锁定 revision，落盘后 +1；并发时后到者撞 E_REVISION。 */
function revisionHost(): { host: HostPort; sent: string[]; revision: () => number } {
  let revision = 0
  const sent: string[] = []
  const host = hostWith(() => undefined)
  host.send = async (command) => {
    const expected = revision
    sent.push(String(command.type))
    await new Promise((resolve) => setTimeout(resolve, 5))
    if (expected !== revision) {
      throw new Error('E_REVISION: revision conflict (expected ' + expected + ', current ' + revision + ')')
    }
    revision += 1
  }
  return { host, sent, revision: () => revision }
}

function runtimeFor(host: HostPort, initial: AppState) {
  let state = initial
  return {
    host,
    getState: () => state,
    setState: (updater: (prev: AppState) => AppState) => { state = updater(state) },
    toast: (message: string) => { throw new Error(message) },
    workspaceRoot: () => undefined,
  }
}

test('createWriteQueue serializes commits so the follower sees the new revision', async () => {
  const { host, sent, revision } = revisionHost()
  const runtime = runtimeFor(host, stateFor())
  const queue = createWriteQueue()
  const [first, second] = await Promise.all([
    queue.run(() => commitCommands(runtime, [{ type: 'group.save' }])),
    queue.run(() => commitCommands(runtime, [{ type: 'skill.policy' }])),
  ])
  assert.deepEqual(sent, ['group.save', 'skill.policy'])
  assert.equal(revision(), 2)
  assert.deepEqual(first.failed, [])
  assert.deepEqual(second.failed, [])
  assert.equal(first.applied, 1)
  assert.equal(second.applied, 1)
})

test('concurrent commits without the queue collide on the same revision', async () => {
  const { host, revision } = revisionHost()
  const runtime = runtimeFor(host, stateFor())
  const [a, b] = await Promise.all([
    commitCommands(runtime, [{ type: 'group.save' }]),
    commitCommands(runtime, [{ type: 'skill.policy' }]),
  ])
  assert.equal(revision(), 1)
  assert.equal(a.applied + b.applied, 1)
  const failure = [...a.failed, ...b.failed][0]
  assert.ok(failure)
  assert.match(failure.error, /E_REVISION/)
})

test('a failed queued task does not block the next one', async () => {
  const queue = createWriteQueue()
  await assert.rejects(queue.run(async () => { throw new Error('boom') }), /boom/)
  const value = await queue.run(async () => 42)
  assert.equal(value, 42)
})
