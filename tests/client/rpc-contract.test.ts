import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  HostError,
  RPC_TIMEOUT_MS,
  RpcTimeoutError,
  commandScope,
  createRpcSession,
} from '../../src/client/rpc'
import type { Command, McpServerRecord, Scope, Snapshot } from '../../src/shared/types'
import { assertHostError, withFetch } from './wire-harness'

interface Manifest {
  workspaceRoot: string
  initialSnapshot: Snapshot
}

const manifest = JSON.parse(
  readFileSync(new URL('../fixtures/host-wire/manifest.json', import.meta.url), 'utf8'),
) as Manifest

const globalScope: Scope = { kind: 'global' }
const workspaceScope: Scope = { kind: 'workspace', id: 'ws-demo' }
const toggle: Command = {
  type: 'mcp.toggle',
  scope: globalScope,
  name: 'demo-server',
  expectedRevision: 7,
}

function snapshotFor(root: string, revision: number): Snapshot {
  const base = manifest.initialSnapshot
  return {
    ...base,
    revision,
    bootstrap: {
      ...base.bootstrap,
      workspaces: base.bootstrap.workspaces.map((workspace) =>
        workspace.id === 'ws-demo' ? { ...workspace, path: root } : workspace,
      ),
    },
  }
}

test('commandScope derives the destination scope', () => {
  const copy: Command = {
    type: 'skill.copy',
    from: globalScope,
    to: workspaceScope,
    names: ['demo-skill'],
    expectedRevision: 7,
  }
  const trust: Command = { type: 'trust.set', workspaceId: 'ws-demo', trusted: true, expectedRevision: 7 }

  assert.deepEqual(commandScope(copy), workspaceScope)
  assert.deepEqual(commandScope(toggle), globalScope)
  assert.equal(commandScope(trust), undefined)
})

test('revision and send require an initial snapshot', async () => {
  const session = createRpcSession()
  assert.throws(
    () => session.revision(),
    (error: unknown) => error instanceof HostError && error.code === 'E_STATE',
  )

  const captured = await withFetch([], () => session.send(toggle))
  assert.equal(captured.calls.length, 0)
  assertHostError(captured.error, 'E_STATE', undefined)
})

test('load and snapshot keep the workspace root and update the revision', async () => {
  const session = createRpcSession(manifest.initialSnapshot, manifest.workspaceRoot)
  const nextRoot = 'E:/fixtures/dsh-csmm-workspace-2'
  const captured = await withFetch(
    [
      { status: 200, body: { ok: true, snapshot: snapshotFor(nextRoot, 9) } },
      { status: 200, body: { ok: true, snapshot: snapshotFor(nextRoot, 9) } },
      { status: 200, body: { ok: true, snapshot: snapshotFor(nextRoot, 10) } },
    ],
    async () => {
      const bootstrap = await session.load(globalScope, nextRoot)
      assert.equal(bootstrap.workspaces[0]?.path, nextRoot)
      assert.equal(session.revision(), 9)

      const snapshot = await session.snapshot(workspaceScope)
      assert.equal(snapshot.revision, 9)

      const dispatched = await session.dispatch(toggle)
      assert.equal(dispatched.revision, 10)
      return session.revision()
    },
  )

  assert.equal(captured.error, undefined)
  assert.equal(captured.value, 10)
  assert.deepEqual(captured.calls.map((call) => call.body), [
    { method: 'snapshot', scope: globalScope, workspaceRoot: nextRoot },
    { method: 'snapshot', scope: workspaceScope, workspaceRoot: nextRoot },
    {
      method: 'dispatch',
      command: { ...toggle, expectedRevision: 9 },
      scope: globalScope,
      workspaceRoot: nextRoot,
    },
  ])
})

test('an empty nextRoot clears the workspace root', async () => {
  const session = createRpcSession(manifest.initialSnapshot, 'E:/one')
  const captured = await withFetch(
    [
      { status: 200, body: { ok: true, snapshot: snapshotFor('E:/one', 1) } },
      { status: 200, body: { ok: true, snapshot: snapshotFor('E:/one', 2) } },
    ],
    async () => {
      await session.load(globalScope, '')
      await session.load(globalScope)
    },
  )

  assert.equal(captured.error, undefined)
  assert.equal(captured.calls.length, 2)
  for (const call of captured.calls) {
    const body = call.body as Record<string, unknown>
    assert.equal(Object.prototype.hasOwnProperty.call(body, 'workspaceRoot'), false)
  }
})

test('send stamps the current revision and keeps the latest root', async () => {
  const session = createRpcSession(manifest.initialSnapshot, 'E:/one')
  const command: Command = {
    type: 'mcp.toggle',
    scope: globalScope,
    name: 'demo-server',
    expectedRevision: 1,
  }
  const captured = await withFetch(
    [
      { status: 200, body: { ok: true, snapshot: snapshotFor('E:/two', 8) } },
      { status: 200, body: { ok: true, snapshot: snapshotFor('E:/two', 9) } },
    ],
    async () => {
      await session.send(command, 'E:/two')
      await session.send(command)
    },
  )

  assert.equal(captured.error, undefined)
  assert.equal(captured.calls.length, 2)
  const [firstCall, secondCall] = captured.calls
  assert.ok(firstCall && secondCall)
  const first = firstCall.body as {
    workspaceRoot?: string
    command: { expectedRevision: number }
    scope: Scope
  }
  const second = secondCall.body as {
    workspaceRoot?: string
    command: { expectedRevision: number }
  }

  assert.equal(first.workspaceRoot, 'E:/two')
  assert.equal(first.command.expectedRevision, 7)
  assert.deepEqual(first.scope, globalScope)
  assert.equal(second.workspaceRoot, 'E:/two')
  assert.equal(second.command.expectedRevision, 8)
  assert.equal(command.expectedRevision, 1)
  assert.equal(session.revision(), 9)
})

test('snapshot() returns the cached snapshot without a request', async () => {
  const session = createRpcSession(manifest.initialSnapshot, 'E:/one')
  assert.equal((await session.snapshot()).revision, 7)

  const captured = await withFetch(
    [{ status: 200, body: { ok: true, snapshot: snapshotFor('E:/one', 8) } }],
    async () => session.snapshot(globalScope),
  )

  assert.equal(captured.error, undefined)
  assert.equal(captured.calls.length, 1)
  assert.equal((await session.snapshot()).revision, 8)
})

test('requests carry the JSON content type and the RPC client header', async () => {
  const session = createRpcSession(manifest.initialSnapshot, 'E:/one')
  const captured = await withFetch(
    [{ status: 200, body: { ok: true, snapshot: snapshotFor('E:/one', 8) } }],
    () => session.load(globalScope),
  )

  assert.equal(captured.error, undefined)
  const call = captured.calls[0]
  assert.ok(call)
  assert.equal(call.contentType, 'application/json')
  assert.equal(call.headers['x-dsh-csmm-rpc'], '1')
})

const probeOutcome = {
  status: 'connected',
  tools: [{ name: 'echo', on: true }],
  message: '已连接，发现 1 个工具',
  toast: '连接成功',
  protocolVersion: '2025-06-18',
  serverInfo: { name: 'demo', version: '1.0.0' },
  toolCount: 1,
  latencyMs: 12,
}

test('testConnection posts the saved record and unwraps the probe outcome', async () => {
  const session = createRpcSession(manifest.initialSnapshot, manifest.workspaceRoot)
  const server: McpServerRecord = {
    name: 'demo',
    label: 'Demo',
    scope: 'global',
    transport: 'stdio',
    tokens: 0,
    auth: 'none',
    tools: [],
    instructions: '',
  }
  const captured = await withFetch([{ status: 200, body: { ok: true, outcome: probeOutcome } }], () =>
    session.testConnection(server),
  )
  assert.equal(captured.error, undefined)
  assert.deepEqual(captured.value, probeOutcome)
  assert.deepEqual(captured.calls[0]?.body, {
    method: 'testConnection',
    server,
    workspaceRoot: manifest.workspaceRoot,
  })
})

test('testConnection rejects an envelope without outcome', async () => {
  const session = createRpcSession(manifest.initialSnapshot, manifest.workspaceRoot)
  const server: McpServerRecord = {
    name: 'demo',
    label: 'Demo',
    scope: 'global',
    transport: 'stdio',
    tokens: 0,
    auth: 'none',
    tools: [],
    instructions: '',
  }
  const missing = await withFetch([{ status: 200, body: { ok: true } }], () =>
    session.testConnection(server),
  )
  assert.equal(missing.value, undefined)
  assert.match((missing.error as Error).message, /outcome missing from response/)
})

test('listPrompts keeps a real empty catalog', async () => {
  const session = createRpcSession(manifest.initialSnapshot, manifest.workspaceRoot)
  const captured = await withFetch([{ status: 200, body: { ok: true, prompts: [] } }], () =>
    session.listPrompts(),
  )

  assert.equal(captured.error, undefined)
  assert.deepEqual(captured.value, [])
})

test('listPrompts rejects an envelope without prompts', async () => {
  const session = createRpcSession(manifest.initialSnapshot, manifest.workspaceRoot)
  const captured = await withFetch([{ status: 200, body: { ok: true } }], () => session.listPrompts())

  assertHostError(captured.error, 'E_PROTOCOL', undefined)
  assert.match((captured.error as Error).message, /prompts missing from response/)
})

test('the default request timeout is 30 seconds', () => {
  assert.equal(RPC_TIMEOUT_MS, 30_000)
})

/** 挂起的 fetch：只监听 abort，用来证明超时真的中断了请求而不是等它自己返回。 */
function hangFetch(observed: { aborted: boolean }): typeof fetch {
  return (_input, init) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        observed.aborted = true
        reject(new DOMException('The operation was aborted.', 'AbortError'))
      })
    })
}

test('a hung request aborts at the injected timeout and throws RpcTimeoutError', async () => {
  const session = createRpcSession(manifest.initialSnapshot, 'E:/one', { timeoutMs: 20 })
  const observed = { aborted: false }
  const original = globalThis.fetch
  globalThis.fetch = hangFetch(observed)
  try {
    await assert.rejects(
      session.load(globalScope),
      (error: unknown) => {
        assert.ok(error instanceof RpcTimeoutError)
        assert.equal(error.timeoutMs, 20)
        assert.equal(error.code, 'E_HTTP')
        assert.match(error.message, /宿主请求超时（20ms）/)
        return true
      },
    )
    assert.equal(observed.aborted, true)
  } finally {
    globalThis.fetch = original
  }
})

test('non-abort network failures pass through unchanged', async () => {
  const session = createRpcSession(manifest.initialSnapshot, 'E:/one', { timeoutMs: 200 })
  const failure = new TypeError('fetch failed')
  const original = globalThis.fetch
  globalThis.fetch = async () => {
    throw failure
  }
  try {
    await assert.rejects(session.load(globalScope), (error: unknown) => error === failure)
  } finally {
    globalThis.fetch = original
  }
})

test('MCP timeout outcomes stay visible to the client', async () => {
  const session = createRpcSession(manifest.initialSnapshot, manifest.workspaceRoot)
  const outcome = {
    status: 'timeout' as const,
    tools: [],
    toolCount: 0,
    latencyMs: 0,
    message: 'MCP initialize 超时',
    toast: '连接超时',
    code: 'E_MCP_TIMEOUT' as const,
  }
  const server = (manifest.initialSnapshot.bootstrap.servers[0] ?? {
    name: 'demo',
    label: 'demo',
    scope: 'global',
    status: 'disconnected',
    transport: 'stdio',
    tokens: 0,
    auth: 'none',
    tools: [],
    instructions: '',
  }) as never
  const tested = await withFetch([{ status: 200, body: { ok: true, outcome } }], () =>
    session.testConnection(server),
  )
  assert.equal(tested.error, undefined)
  assert.deepEqual(tested.value, outcome)
})