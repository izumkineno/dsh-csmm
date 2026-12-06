import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createMcpRuntime } from '../../../src/host/mcp/runtime'
import type { McpBackend, McpRuntimeDoc, ProbeReport } from '../../../src/host/mcp/types'
import type {
  McpServerRecord,
  ServerSecrets,
  StoreDocument,
} from '../../../src/shared/types'

const SECRET = 'super-secret-value'

function makeDoc(servers: McpServerRecord[], workspaces: StoreDocument['workspaces'] = []): StoreDocument {
  return {
    schemaVersion: 1,
    revision: 1,
    workspaces,
    activeGroup: {},
    groups: [],
    customs: [],
    skills: [],
    servers,
    skillPolicy: [],
  }
}

function makeServer(overrides: Partial<McpServerRecord> = {}): McpServerRecord {
  return {
    name: 'echo',
    label: 'Echo',
    scope: 'global',
    transport: 'http',
    tokens: 0,
    auth: 'none',
    tools: [{ name: 'search', on: true }],
    instructions: '',
    url: 'http://127.0.0.1:9/mcp',
    ...overrides,
  }
}

function connected(tools: ProbeReport['tools'] = []): ProbeReport {
  return {
    status: 'connected',
    protocolVersion: '2025-06-18',
    serverInfo: { name: 'echo-server', version: '1.2.3' },
    tools,
    latencyMs: 12,
  }
}

interface Harness {
  docs: McpRuntimeDoc[]
  calls: Array<{ server: McpServerRecord; secrets: ServerSecrets }>
  backend: McpBackend
}

function harness(
  servers: McpServerRecord[],
  options: {
    workspaces?: StoreDocument['workspaces']
    probe?: McpBackend['probe']
    loadSecrets?: () => Promise<ServerSecrets>
  } = {},
): Harness {
  const docs: McpRuntimeDoc[] = [
    { scope: { kind: 'global' }, doc: makeDoc(servers, options.workspaces ?? []) },
  ]
  const calls: Harness['calls'] = []
  const backend: McpBackend = {
    probe: async (server, loaded, probeOptions) => {
      calls.push({ server, secrets: loaded })
      if (options.probe) return options.probe(server, loaded, probeOptions)
      return connected([{ name: 'search', description: 'Search things' }])
    },
  }
  return { docs, calls, backend }
}

function runtimeFor(state: Harness, loadSecrets?: () => Promise<ServerSecrets>) {
  return createMcpRuntime({
    deps: {
      loadDocs: async () => state.docs,
      loadSecrets: loadSecrets ?? (async () => ({ env: {}, headers: {} })),
    },
    backend: state.backend,
    now: () => 1000,
  })
}

test('probe connects, merges configured tool switches and caches health', async () => {
  const state = harness([makeServer()])
  const runtime = runtimeFor(state)
  await runtime.start()
  const outcome = await runtime.probe('echo')
  assert.equal(outcome.status, 'connected')
  assert.equal(outcome.toolCount, 1)
  assert.equal(outcome.tools[0]?.name, 'search')
  assert.equal(outcome.tools[0]?.on, true)
  assert.equal(outcome.protocolVersion, '2025-06-18')
  assert.match(outcome.message, /已连接 echo-server 1\.2\.3（协议 2025-06-18），发现 1 个工具，耗时 12 ms/)
  const snapshot = runtime.snapshot()
  assert.deepEqual(snapshot.health['global:echo'], {
    health: 'ready',
    toolCount: 1,
    lastProbeAt: 1000,
  })
  assert.ok(snapshot.revision > 0)
  assert.equal(state.calls.length, 1)
})

test('probe failure records error health and keeps the probe status', async () => {
  const state = harness([makeServer()], {
    probe: async () => ({
      status: 'timeout',
      code: 'E_MCP_TIMEOUT',
      message: 'MCP initialize 超时',
      tools: [],
      latencyMs: 15000,
    }),
  })
  const runtime = runtimeFor(state)
  await runtime.start()
  const outcome = await runtime.probe('echo')
  assert.equal(outcome.status, 'timeout')
  assert.equal(outcome.code, 'E_MCP_TIMEOUT')
  assert.equal(outcome.toast, '连接超时')
  const health = runtime.snapshot().health['global:echo']
  assert.equal(health?.health, 'error')
  assert.equal(health?.lastError?.code, 'E_MCP_TIMEOUT')
})

test('auth failures stay auth instead of degrading to transport', async () => {
  const state = harness([makeServer()], {
    probe: async () => ({
      status: 'auth',
      code: 'E_MCP_AUTH',
      tools: [],
      latencyMs: 5,
    }),
  })
  const runtime = runtimeFor(state)
  await runtime.start()
  const outcome = await runtime.probe('echo')
  assert.equal(outcome.status, 'auth')
  assert.equal(outcome.code, 'E_MCP_AUTH')
  assert.equal(runtime.snapshot().health['global:echo']?.health, 'error')
})

test('untrusted workspace stdio servers are refused before connecting', async () => {
  const server = makeServer({
    name: 'local',
    scope: 'workspace',
    wsId: 'w1',
    transport: 'stdio',
    command: 'node',
    args: ['server.js'],
    url: undefined,
  })
  const state = harness([server], { workspaces: [{ id: 'w1', trusted: false }] })
  const runtime = runtimeFor(state)
  await runtime.start()
  const outcome = await runtime.probe('local', { kind: 'workspace', id: 'w1' })
  assert.equal(outcome.status, 'error')
  assert.equal(outcome.code, 'E_MCP_WORKSPACE_UNTRUSTED')
  assert.equal(outcome.toast, '请先信任当前工作区')
  assert.equal(state.calls.length, 0)
})

test('probing an unknown server reports E_MCP_NOT_FOUND without touching the backend', async () => {
  const state = harness([makeServer()])
  const runtime = runtimeFor(state)
  await runtime.start()
  await assert.rejects(runtime.probe('missing'), (error: unknown) => {
    assert.equal((error as { code?: string }).code, 'E_MCP_NOT_FOUND')
    return true
  })
  assert.equal(state.calls.length, 0)
})

test('concurrent probes for one server share a single backend call', async () => {
  let release: (() => void) | undefined
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  let calls = 0
  const state = harness([makeServer()], {
    probe: async () => {
      calls += 1
      await gate
      return connected([{ name: 'search' }])
    },
  })
  const runtime = runtimeFor(state)
  await runtime.start()
  const first = runtime.probe('echo')
  const second = runtime.probe('echo')
  release?.()
  const [left, right] = await Promise.all([first, second])
  assert.equal(calls, 1)
  assert.equal(left.status, 'connected')
  assert.deepEqual(right, left)
})

test('secret loading failures surface as E_MCP_SECRET and never leak values', async () => {
  const state = harness([makeServer()])
  const runtime = runtimeFor(state, async () => {
    throw new Error('cannot read ' + SECRET)
  })
  await runtime.start()
  await assert.rejects(runtime.probe('echo'), (error: unknown) => {
    assert.equal((error as { code?: string }).code, 'E_MCP_SECRET')
    assert.doesNotMatch((error as Error).message, new RegExp(SECRET))
    return true
  })
  const health = runtime.snapshot().health['global:echo']
  assert.equal(health?.health, 'error')
  assert.equal(health?.lastError?.code, 'E_MCP_SECRET')
})

test('backend exceptions are normalized and scrubbed against configured secrets', async () => {
  const state = harness([makeServer()], {
    probe: async () => {
      throw new Error('bad handshake: ' + SECRET)
    },
  })
  const runtime = runtimeFor(state, async () => ({ env: { TOKEN: SECRET }, headers: {} }))
  await runtime.start()
  const outcome = await runtime.probe('echo')
  assert.equal(outcome.status, 'error')
  assert.doesNotMatch(outcome.message, new RegExp(SECRET))
  assert.match(outcome.message, /\[redacted\]/)
})

test('start reads disabled servers as disabled and enabled ones as unknown', async () => {
  const state = harness([
    makeServer({ name: 'off', enabled: false }),
    makeServer({ name: 'on' }),
  ])
  const runtime = runtimeFor(state)
  await runtime.start()
  const health = runtime.snapshot().health
  assert.equal(health['global:off']?.health, 'disabled')
  assert.equal(health['global:on']?.health, 'unknown')
  assert.equal(health['global:on']?.toolCount, 0)
})

test('configuration commands reset cached health and deletes drop the record', async () => {
  const state = harness([makeServer()])
  const runtime = runtimeFor(state)
  await runtime.start()
  await runtime.probe('echo')
  assert.equal(runtime.snapshot().health['global:echo']?.health, 'ready')
  state.docs[0]!.doc = makeDoc([makeServer({ enabled: false })])
  await runtime.handleCommand({ type: 'mcp.toggle', name: 'echo', scope: { kind: 'global' }, expectedRevision: 1 })
  assert.equal(runtime.snapshot().health['global:echo']?.health, 'disabled')
  assert.equal(runtime.snapshot().health['global:echo']?.toolCount, 0)
  state.docs[0]!.doc = makeDoc([])
  await runtime.handleCommand({ type: 'mcp.delete', name: 'echo', scope: { kind: 'global' }, expectedRevision: 1 })
  assert.equal(runtime.snapshot().health['global:echo'], undefined)
})

test('group commands do not reload MCP records; stop clears the projection', async () => {
  const state = harness([makeServer()])
  const runtime = runtimeFor(state)
  await runtime.start()
  const before = state.docs
  await runtime.handleCommand({ type: 'group.save', scope: { kind: 'global' }, group: { id: 'g', name: 'g', scope: { kind: 'global' }, enabled: true, items: [] }, expectedRevision: 1 } as never)
  assert.equal(state.docs, before)
  const revision = runtime.snapshot().revision
  runtime.stop()
  assert.deepEqual(runtime.snapshot().health, {})
  assert.ok(runtime.snapshot().revision > revision)
})
