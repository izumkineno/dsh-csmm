import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import { test } from 'node:test'
import { createRpcHandler, handleRpc, type McpRuntimeApi } from '../../src/host/http'
import { McpRuntimeError } from '../../src/host/mcp/errors'
import { scopePaths } from '../../src/host/paths'
import { CsmmService } from '../../src/host/service'
import type { RpcRequest, Scope } from '../../src/shared/types'

function makeService(): CsmmService {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-csmm-http-'))
  const global = scopePaths(path.join(root, 'global'))
  return new CsmmService({
    global,
    workspaces: [{ id: 'ws-1', title: 'repo', path: path.join(root, 'repo'), trusted: false }],
  })
}

function deps(service: CsmmService) {
  return { service: async () => service }
}

const TRANSPORT_HEADERS = {
  host: '127.0.0.1:58344',
  'content-type': 'application/json; charset=utf-8',
  'x-dsh-csmm-rpc': '1',
}

interface HandlerResult {
  status: number
  body: { ok: boolean; error?: { code: string }; snapshot?: { revision: number } }
}

/** Drive createRpcHandler with a fake POST request and capture the written envelope. */
async function runHandler(init: { headers?: Record<string, string> } = {}): Promise<HandlerResult> {
  const handler = createRpcHandler(deps(makeService()))
  const req = Object.assign(
    Readable.from([
      Buffer.from(JSON.stringify({ method: 'snapshot', scope: { kind: 'global' } })),
    ]),
    { method: 'POST', headers: init.headers ?? TRANSPORT_HEADERS },
  ) as unknown as IncomingMessage
  let status = 0
  let raw = ''
  const res = {
    writeHead(code: number) {
      status = code
    },
    end(chunk?: string) {
      raw = String(chunk ?? '')
    },
  } as unknown as ServerResponse
  await handler(req, res)
  return { status, body: JSON.parse(raw) as HandlerResult['body'] }
}

test('createRpcHandler rejects a non-loopback Host', async () => {
  const result = await runHandler({ headers: { ...TRANSPORT_HEADERS, host: 'evil.example:58344' } })
  assert.equal(result.status, 403)
  assert.equal(result.body.error?.code, 'E_ORIGIN')
})

test('createRpcHandler rejects a request without a Host header', async () => {
  const { host: _host, ...headers } = TRANSPORT_HEADERS
  const result = await runHandler({ headers })
  assert.equal(result.status, 403)
  assert.equal(result.body.error?.code, 'E_ORIGIN')
})

test('createRpcHandler rejects a cross-origin Origin header', async () => {
  const result = await runHandler({
    headers: { ...TRANSPORT_HEADERS, origin: 'http://evil.example' },
  })
  assert.equal(result.status, 403)
  assert.equal(result.body.error?.code, 'E_ORIGIN')
})

test('createRpcHandler rejects a request without the RPC client header', async () => {
  const { 'x-dsh-csmm-rpc': _client, ...headers } = TRANSPORT_HEADERS
  const result = await runHandler({ headers })
  assert.equal(result.status, 403)
  assert.equal(result.body.error?.code, 'E_ORIGIN')
})

test('createRpcHandler rejects a non-JSON content type', async () => {
  const result = await runHandler({
    headers: { ...TRANSPORT_HEADERS, 'content-type': 'text/plain' },
  })
  assert.equal(result.status, 415)
  assert.equal(result.body.error?.code, 'E_CONTENT_TYPE')
})

test('createRpcHandler accepts a same-origin loopback request', async () => {
  const result = await runHandler({
    headers: { ...TRANSPORT_HEADERS, origin: 'http://127.0.0.1:58344' },
  })
  assert.equal(result.status, 200)
  assert.equal(result.body.ok, true)
  assert.equal(result.body.snapshot?.revision, 0)
})

test('createRpcHandler accepts an IPv6 loopback Host without Origin', async () => {
  const result = await runHandler({ headers: { ...TRANSPORT_HEADERS, host: '[::1]:58344' } })
  assert.equal(result.status, 200)
  assert.equal(result.body.ok, true)
})

test('snapshot returns ok with a snapshot body', async () => {
  const service = makeService()
  const result = await handleRpc(deps(service), {
    method: 'snapshot',
    scope: { kind: 'global' },
  })
  assert.equal(result.status, 200)
  const body = result.body as { ok: boolean; snapshot: { revision: number } }
  assert.equal(body.ok, true)
  assert.equal(body.snapshot.revision, 0)
})


test('skillTexts validates names and returns plugin bodies', async () => {
  const service = makeService()
  service.dispatch({
    type: 'skill.save',
    scope: { kind: 'global' },
    skill: {
      name: 'alpha', label: 'Alpha', scope: 'global', bytes: 1,
      model: true, user: false, desc: 'd', text: 'BODY',
    },
    expectedRevision: 0,
  })
  const ok = await handleRpc(deps(service), { method: 'skillTexts', names: ['alpha', 'missing'] })
  assert.equal(ok.status, 200)
  assert.deepEqual(ok.body, { ok: true, texts: { alpha: 'BODY' }, missing: ['missing'] })

  for (const names of [[], [''], ['ok', 1], 'alpha']) {
    const bad = await handleRpc(deps(service), { method: 'skillTexts', names } as unknown as RpcRequest)
    assert.equal(bad.status, 400)
    assert.equal((bad.body as { error: { code: string } }).error.code, 'E_PAYLOAD')
  }
  const many = Array.from({ length: 501 }, (_, index) => 's' + index)
  const tooMany = await handleRpc(deps(service), { method: 'skillTexts', names: many })
  assert.equal(tooMany.status, 400)
})

test('dispatch applies a command and returns the new revision', async () => {
  const service = makeService()
  const request: RpcRequest = {
    method: 'dispatch',
    command: {
      type: 'group.none',
      scope: { kind: 'global' },
      expectedRevision: 0,
    },
  }
  const result = await handleRpc(deps(service), request)
  assert.equal(result.status, 200)
  const body = result.body as { ok: boolean; snapshot: { revision: number; bootstrap: { activeGroup: Record<string, string> } } }
  assert.equal(body.ok, true)
  assert.equal(body.snapshot.revision, 1)
  assert.equal(body.snapshot.bootstrap.activeGroup['global:'], '')
})

function probeServer(name: string, scope: 'global' | 'workspace' = 'global') {
  return {
    name,
    label: name,
    scope,
    transport: 'http' as const,
    tokens: 0,
    auth: 'none' as const,
    tools: [],
    instructions: '',
    url: 'http://127.0.0.1:9/mcp',
  }
}

function fakeRuntime(overrides: Partial<McpRuntimeApi> = {}): McpRuntimeApi {
  return {
    snapshot: () => ({
      health: { 'global:x': { health: 'ready', toolCount: 1, lastProbeAt: 5 } },
      revision: 3,
    }),
    probe: async () => ({
      status: 'connected',
      toolCount: 1,
      tools: [{ name: 'echo', on: true }],
      message: '已连接',
      toast: '连接成功',
      latencyMs: 12,
    }),
    handleCommand: async () => undefined,
    ...overrides,
  }
}

test('testConnection refuses to fake a result when no runtime is injected', async () => {
  const service = makeService()
  const result = await handleRpc(deps(service), {
    method: 'testConnection',
    server: probeServer('x'),
  })
  assert.equal(result.status, 500)
  const body = result.body as { ok: boolean; error: { code: string; message: string } }
  assert.equal(body.ok, false)
  assert.equal(body.error.code, 'E_MCP_INTERNAL')
  assert.doesNotMatch(body.error.message, /未提供/)
})

test('testConnection returns the runtime outcome for the resolved scope', async () => {
  const service = makeService()
  const calls: Array<{ name: string; scope?: Scope }> = []
  const runtime = fakeRuntime({
    probe: async (name, scope) => {
      calls.push({ name, scope })
      return {
        status: 'connected',
        toolCount: 1,
        tools: [{ name: 'echo', on: true }],
        message: '已连接',
        toast: '连接成功',
        latencyMs: 42,
      }
    },
  })
  const result = await handleRpc(
    { ...deps(service), runtime },
    { method: 'testConnection', server: probeServer('x') },
  )
  assert.equal(result.status, 200)
  assert.deepEqual(calls, [{ name: 'x', scope: { kind: 'global' } }])
  const body = result.body as { ok: boolean; outcome: { status: string; toolCount: number; latencyMs: number } }
  assert.equal(body.ok, true)
  assert.equal(body.outcome.status, 'connected')
  assert.equal(body.outcome.toolCount, 1)
  assert.equal(body.outcome.latencyMs, 42)
})

test('testConnection maps a thrown runtime error to a structured outcome', async () => {
  const service = makeService()
  const runtime = fakeRuntime({
    probe: async () => {
      throw new McpRuntimeError('E_MCP_TIMEOUT', 'MCP initialize 超时')
    },
  })
  const result = await handleRpc(
    { ...deps(service), runtime },
    { method: 'testConnection', server: probeServer('x') },
  )
  assert.equal(result.status, 200)
  const body = result.body as {
    ok: boolean
    outcome: { status: string; code: string; message: string; toolCount: number; latencyMs: number }
  }
  assert.equal(body.ok, true)
  assert.equal(body.outcome.status, 'error')
  assert.equal(body.outcome.code, 'E_MCP_TIMEOUT')
  assert.equal(body.outcome.toolCount, 0)
  assert.equal(body.outcome.latencyMs, 0)
  assert.match(body.outcome.message, /超时/)
})

test('snapshot reports MCP servers as unknown and removed MCP RPCs are rejected', async () => {
  const service = makeService()
  service.dispatch({
    type: 'mcp.save',
    scope: { kind: 'global' },
    expectedRevision: 0,
    server: probeServer('x'),
  })
  const snapshot = await handleRpc(deps(service), { method: 'snapshot' })
  assert.equal(snapshot.status, 200)
  const body = snapshot.body as {
    snapshot: {
      bootstrap: {
        mcpServers: Array<{ serverKey: string; health: string; toolCount: number }>
      }
    }
  }
  assert.equal(body.snapshot.bootstrap.mcpServers[0]?.serverKey, 'global:x')
  assert.equal(body.snapshot.bootstrap.mcpServers[0]?.health, 'unknown')
  assert.equal(body.snapshot.bootstrap.mcpServers[0]?.toolCount, 0)
  assert.equal('runtime' in body.snapshot, false)

  const removed = await handleRpc(deps(service), {
    method: 'mcpCatalog',
    name: 'x',
    scope: { kind: 'global' },
  } as unknown as RpcRequest)
  assert.equal(removed.status, 400)
  assert.equal((removed.body as { error: { code: string } }).error.code, 'E_KIND')
})

test('mcp.save notifies the runtime with the applied command', async () => {
  const service = makeService()
  const commands: string[] = []
  const result = await handleRpc(
    {
      ...deps(service),
      runtime: fakeRuntime(),
      onChanged: (command) => {
        if (command) commands.push(command.type)
      },
    },
    {
      method: 'dispatch',
      command: {
        type: 'mcp.save',
        scope: { kind: 'global' },
        expectedRevision: 0,
        server: { ...probeServer('x'), command: 'node', args: ['server.js'] } as never,
        secrets: { env: { TOKEN: 'secret' }, headers: {} },
      },
    },
  )
  assert.equal(result.status, 200)
  assert.deepEqual(commands, ['mcp.save'])
  const saved = (await handleRpc(deps(service), { method: 'snapshot' })).body as {
    snapshot: { bootstrap: { servers: Array<{ name: string; envKeys?: string[] }> } }
  }
  assert.equal(saved.snapshot.bootstrap.servers[0].envKeys?.[0], 'TOKEN')
})

test('promptList returns the host assembly and fails when the catalog is missing', async () => {
  const service = makeService()
  const result = await handleRpc(
    { ...deps(service), promptList: async () => [{ name: 'p', text: 'hello', tokens: 2, kind: 'section' as const }] },
    { method: 'promptList' },
  )
  assert.equal(result.status, 200)
  const body = result.body as { ok: boolean; prompts: Array<{ name: string; tokens: number }> }
  assert.equal(body.ok, true)
  assert.deepEqual(body.prompts, [{ name: 'p', text: 'hello', tokens: 2, kind: 'section' }])

  // 宿主接入了目录但确实没有段：空目录是合法结果，不能变成失败。
  const empty = await handleRpc(
    { ...deps(service), promptList: async () => [] },
    { method: 'promptList' },
  )
  assert.equal(empty.status, 200)
  assert.deepEqual((empty.body as { prompts: unknown[] }).prompts, [])

  // 宿主没接入目录：这是“读不到”，必须可判别地失败，不能伪装成空目录。
  const missing = await handleRpc(deps(service), { method: 'promptList' })
  assert.equal(missing.status, 409)
  const failure = missing.body as { ok: boolean; error: { code: string; message: string } }
  assert.equal(failure.ok, false)
  assert.equal(failure.error.code, 'E_STATE')
  assert.match(failure.error.message, /宿主未接入提示词目录/)
})

test('skillCatalog returns the DSH registry skills for the requested scope', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-csmm-http-scan-'))
  const global = scopePaths(path.join(root, 'global'))
  const calls: Array<{ cwd?: string }> = []
  const service = new CsmmService({
    global,
    registry: {
      list: async (options) => {
        calls.push(options)
        return [{
          name: 'http-one',
          description: 'HTTP 技能',
          whenToUse: '通过 HTTP 提供技能时',
          source: 'user-dsh',
          provider: 'filesystem',
          invocation: { modelInvocable: true, userInvocable: false },
        }]
      },
      get: async (name) => (name === 'http-one'
        ? {
            name: 'http-one',
            description: 'HTTP 技能',
            whenToUse: '通过 HTTP 提供技能时',
            source: 'user-dsh',
            provider: 'filesystem',
            invocation: { modelInvocable: true, userInvocable: false },
            content: '# HTTP 正文',
          }
        : undefined),
    },
  })

  const result = await handleRpc(deps(service), {
    method: 'skillCatalog',
    scope: { kind: 'global' },
  })
  assert.equal(result.status, 200)
  const body = result.body as {
    ok: boolean
    catalog: { skills: Array<{ name: string; description: string; model: boolean; user: boolean }> }
  }
  assert.equal(body.ok, true)
  assert.deepEqual(calls, [{}])
  assert.deepEqual(body.catalog.skills.map((s) => s.name), ['http-one'])
  assert.equal(body.catalog.skills[0].description, 'HTTP 技能')
  assert.equal(body.catalog.skills[0].model, true)
  assert.equal(body.catalog.skills[0].user, false)

  const detail = await handleRpc(deps(service), {
    method: 'skillDetail',
    skillName: 'http-one',
    scope: { kind: 'global' },
  })
  assert.equal(detail.status, 200)
  const detailBody = detail.body as { detail: { skill?: { name: string; content: string } } }
  assert.equal(detailBody.detail.skill?.name, 'http-one')
  assert.equal(detailBody.detail.skill?.content, '# HTTP 正文')

  const missing = await handleRpc(deps(service), { method: 'skillDetail' })
  assert.equal(missing.status, 400)
})

test('skillCatalog reports a registry read failure instead of an empty catalog', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-csmm-http-scan-fail-'))
  const service = new CsmmService({
    global: scopePaths(path.join(root, 'global')),
    registry: {
      list: async () => {
        throw new Error('registry down')
      },
      get: async () => undefined,
    },
  })

  const result = await handleRpc(deps(service), {
    method: 'skillCatalog',
    scope: { kind: 'global' },
  })
  assert.equal(result.status, 409)
  const body = result.body as { ok: boolean; error: { code: string; message: string } }
  assert.equal(body.ok, false)
  assert.equal(body.error.code, 'E_STATE')
  assert.match(body.error.message, /DSH 技能目录读取失败/)
  assert.match(body.error.message, /registry down/)
})


function storeLockService() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-csmm-http-lock-'))
  const global = scopePaths(path.join(root, 'global'))
  const workspace = { id: 'ws-1', paths: scopePaths(path.join(root, 'state', 'ws-1')) }
  const service = new CsmmService({
    global,
    workspace,
    workspaces: [{ id: 'ws-1', title: 'repo', path: path.join(root, 'repo'), trusted: false }],
    workspaceRoot: path.join(root, 'repo'),
  })
  return { service, global, workspace, root }
}

test('storeLocks lists global and workspace locks and rejects a mismatched workspace id', async () => {
  const { service, workspace } = storeLockService()
  const globalOnly = await handleRpc(deps(service), { method: 'storeLocks' })
  assert.equal(globalOnly.status, 200)
  const globalBody = globalOnly.body as { locks: Array<{ kind: string; status: string }> }
  assert.deepEqual(
    globalBody.locks.map((lock) => [lock.kind, lock.status]),
    [['global', 'absent'], ['workspace', 'absent']],
  )

  fs.mkdirSync(path.dirname(workspace.paths.lock), { recursive: true })
  fs.writeFileSync(workspace.paths.lock, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }))
  const scoped = await handleRpc(deps(service), {
    method: 'storeLocks',
    scope: { kind: 'workspace', id: 'ws-1' },
  })
  assert.equal(scoped.status, 200)
  const scopedBody = scoped.body as { locks: Array<{ kind: string; id?: string; status: string }> }
  assert.deepEqual(
    scopedBody.locks.map((lock) => [lock.kind, lock.id, lock.status]),
    [['global', undefined, 'absent'], ['workspace', 'ws-1', 'held']],
  )

  const mismatch = await handleRpc(deps(service), {
    method: 'storeLocks',
    scope: { kind: 'workspace', id: 'ws-2' },
  })
  assert.equal(mismatch.status, 400)
  assert.equal((mismatch.body as { error: { code: string } }).error.code, 'E_PAYLOAD')

  const missingId = await handleRpc(deps(service), {
    method: 'storeLocks',
    scope: { kind: 'workspace' },
  })
  assert.equal(missingId.status, 400)
  assert.equal((missingId.body as { error: { code: string } }).error.code, 'E_PAYLOAD')
  assert.equal(fs.existsSync(workspace.paths.lock), true)
})

test('storeLockClear validates payload, refuses live locks with 423 and clears stale ones', async () => {
  const { service, global, workspace } = storeLockService()
  const invalid = await handleRpc(deps(service), {
    method: 'storeLockClear',
    kind: 'workspace',
    expectedFingerprint: 'x',
  })
  assert.equal(invalid.status, 400)
  assert.equal((invalid.body as { error: { code: string } }).error.code, 'E_PAYLOAD')

  fs.mkdirSync(path.dirname(workspace.paths.lock), { recursive: true })
  fs.writeFileSync(workspace.paths.lock, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }))
  const live = await handleRpc(deps(service), {
    method: 'storeLockClear',
    kind: 'workspace',
    id: 'ws-1',
    expectedFingerprint: 'whatever',
  })
  assert.equal(live.status, 423)
  assert.equal((live.body as { error: { code: string } }).error.code, 'E_LOCKED')
  assert.equal(fs.existsSync(workspace.paths.lock), true)

  fs.mkdirSync(path.dirname(global.lock), { recursive: true })
  fs.writeFileSync(global.lock, 'not-json')
  const past = new Date(Date.now() - 60_000)
  fs.utimesSync(global.lock, past, past)
  const listed = await handleRpc(deps(service), { method: 'storeLocks' })
  const inspection = (listed.body as { locks: Array<{ fingerprint: string; removable: boolean }> }).locks[0]
  assert.equal(inspection.removable, true)
  const cleared = await handleRpc(deps(service), {
    method: 'storeLockClear',
    kind: 'global',
    expectedFingerprint: inspection.fingerprint,
  })
  assert.equal(cleared.status, 200)
  assert.deepEqual(cleared.body, { ok: true, cleared: true })
  const again = await handleRpc(deps(service), {
    method: 'storeLockClear',
    kind: 'global',
    expectedFingerprint: inspection.fingerprint,
  })
  assert.equal(again.status, 200)
  assert.deepEqual(again.body, { ok: true, cleared: false })
})

function skillSourceService(options: { globalSource?: boolean } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-csmm-http-save-'))
  const workspaceRoot = path.join(root, 'repo')
  const file = path.join(workspaceRoot, '.dsh', 'skills', 'edit', 'SKILL.md')
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const initial = '---\nname: edit\n---\n\nOLD'
  fs.writeFileSync(file, initial, 'utf8')
  const service = new CsmmService({
    global: scopePaths(path.join(root, 'global')),
    workspace: { id: 'ws-1', paths: scopePaths(path.join(root, 'state', 'ws-1')) },
    workspaces: [{ id: 'ws-1', title: 'repo', path: workspaceRoot, trusted: false }],
    workspaceRoot,
    registry: {
      list: async () => [],
      get: async (name) => (name === 'edit'
        ? {
            name: 'edit',
            description: 'edit',
            source: options.globalSource ? 'user-dsh' : 'project-dsh',
            provider: 'test',
            path: file,
            invocation: { modelInvocable: true, userInvocable: true },
            content: 'OLD',
          }
        : undefined),
    },
  })
  service.dispatch({ type: 'trust.set', workspaceId: 'ws-1', trusted: true, expectedRevision: 0 })
  return { service, file, initial, root }
}

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

test('skillSourceSave validates the payload and maps errors to HTTP status codes', async () => {
  const fixture = skillSourceService()
  const scope = { kind: 'workspace' as const, id: 'ws-1' }
  const missing = await handleRpc(deps(fixture.service), {
    method: 'skillSourceSave',
    skillName: 'edit',
    scope,
    expectedSha256: sha256(fixture.initial),
  })
  assert.equal(missing.status, 400)
  assert.equal((missing.body as { error: { code: string } }).error.code, 'E_PAYLOAD')

  const conflict = await handleRpc(deps(fixture.service), {
    method: 'skillSourceSave',
    skillName: 'edit',
    scope,
    text: 'REPLACED',
    expectedSha256: '0'.repeat(64),
  })
  assert.equal(conflict.status, 409)
  assert.equal((conflict.body as { error: { code: string } }).error.code, 'E_SKILL_CONFLICT')
  assert.equal(fs.readFileSync(fixture.file, 'utf8'), fixture.initial)
})

test('skillSourceSave writes a workspace source and returns the saved path', async () => {
  const fixture = skillSourceService()
  const next = '---\nname: edit\n---\n\nNEW'
  const result = await handleRpc(deps(fixture.service), {
    method: 'skillSourceSave',
    skillName: 'edit',
    scope: { kind: 'workspace', id: 'ws-1' },
    text: next,
    expectedSha256: sha256(fixture.initial),
  })
  assert.equal(result.status, 200)
  const body = result.body as { ok: boolean; saved: { path: string; sha256: string } }
  assert.equal(body.ok, true)
  assert.equal(body.saved.path, fixture.file)
  assert.equal(body.saved.sha256, sha256(next))
  assert.equal(fs.readFileSync(fixture.file, 'utf8'), next)
})

test('skillSourceSave maps lock and missing sources to 423 and 404', async () => {
  const locked = skillSourceService()
  const lock = path.join(locked.root, 'state', 'ws-1', 'skill-source.lock')
  fs.mkdirSync(path.dirname(lock), { recursive: true })
  fs.writeFileSync(lock, 'held')
  const lockedResult = await handleRpc(deps(locked.service), {
    method: 'skillSourceSave',
    skillName: 'edit',
    scope: { kind: 'workspace', id: 'ws-1' },
    text: 'NEW',
    expectedSha256: sha256(locked.initial),
  })
  assert.equal(lockedResult.status, 423)
  assert.equal((lockedResult.body as { error: { code: string } }).error.code, 'E_LOCKED')

  const missing = skillSourceService()
  fs.unlinkSync(missing.file)
  const missingResult = await handleRpc(deps(missing.service), {
    method: 'skillSourceSave',
    skillName: 'edit',
    scope: { kind: 'workspace', id: 'ws-1' },
    text: 'NEW',
    expectedSha256: sha256(missing.initial),
  })
  assert.equal(missingResult.status, 404)
  assert.equal((missingResult.body as { error: { code: string } }).error.code, 'E_SOURCE_MISSING')
})

test('skillSourceSave refuses read-only sources with 403', async () => {
  const fixture = skillSourceService({ globalSource: true })
  const result = await handleRpc(deps(fixture.service), {
    method: 'skillSourceSave',
    skillName: 'edit',
    scope: { kind: 'workspace', id: 'ws-1' },
    text: 'NOPE',
    expectedSha256: sha256(fixture.initial),
  })
  assert.equal(result.status, 403)
  assert.equal((result.body as { error: { code: string } }).error.code, 'E_SOURCE_READONLY')
  assert.equal(fs.readFileSync(fixture.file, 'utf8'), fixture.initial)
})

test('skillSourceBackups validates workspace scope and lists backups', async () => {
  const fixture = skillSourceService()
  const missing = await handleRpc(deps(fixture.service), {
    method: 'skillSourceBackups',
    skillName: 'edit',
    scope: { kind: 'global' },
  })
  assert.equal(missing.status, 400)
  assert.equal((missing.body as { error: { code: string } }).error.code, 'E_PAYLOAD')

  const next = '---\nname: edit\n---\n\nNEW'
  const saved = await handleRpc(deps(fixture.service), {
    method: 'skillSourceSave',
    skillName: 'edit',
    scope: { kind: 'workspace', id: 'ws-1' },
    text: next,
    expectedSha256: sha256(fixture.initial),
  })
  assert.equal(saved.status, 200)
  const listed = await handleRpc(deps(fixture.service), {
    method: 'skillSourceBackups',
    skillName: 'edit',
    scope: { kind: 'workspace', id: 'ws-1' },
  })
  assert.equal(listed.status, 200)
  const body = listed.body as { backups: { backups: Array<{ file: string; bytes: number }>; errors: string[] } }
  assert.equal(body.backups.backups.length, 1)
  assert.equal(body.backups.errors.length, 0)
  assert.equal(body.backups.backups[0].bytes, Buffer.byteLength(fixture.initial, 'utf8'))

  fixture.service.dispatch({ type: 'trust.set', workspaceId: 'ws-1', trusted: false, expectedRevision: 1 })
  const untrusted = await handleRpc(deps(fixture.service), {
    method: 'skillSourceBackups',
    skillName: 'edit',
    scope: { kind: 'workspace', id: 'ws-1' },
  })
  assert.equal(untrusted.status, 403)
  assert.equal((untrusted.body as { error: { code: string } }).error.code, 'E_WORKSPACE_UNTRUSTED')
})

test('skillSourceRestore validates payload, restores and returns the backup body', async () => {
  const fixture = skillSourceService()
  const next = '---\nname: edit\n---\n\nNEW'
  await handleRpc(deps(fixture.service), {
    method: 'skillSourceSave',
    skillName: 'edit',
    scope: { kind: 'workspace', id: 'ws-1' },
    text: next,
    expectedSha256: sha256(fixture.initial),
  })
  const listed = await handleRpc(deps(fixture.service), {
    method: 'skillSourceBackups',
    skillName: 'edit',
    scope: { kind: 'workspace', id: 'ws-1' },
  })
  const backup = (listed.body as { backups: { backups: Array<{ file: string }> } }).backups.backups[0]

  const missingPayload = await handleRpc(deps(fixture.service), {
    method: 'skillSourceRestore',
    skillName: 'edit',
    scope: { kind: 'workspace', id: 'ws-1' },
    expectedSha256: sha256(next),
  })
  assert.equal(missingPayload.status, 400)
  assert.equal((missingPayload.body as { error: { code: string } }).error.code, 'E_PAYLOAD')

  const restored = await handleRpc(deps(fixture.service), {
    method: 'skillSourceRestore',
    skillName: 'edit',
    file: backup.file,
    scope: { kind: 'workspace', id: 'ws-1' },
    expectedSha256: sha256(next),
  })
  assert.equal(restored.status, 200)
  const body = restored.body as { restored: { text: string; sha256: string } }
  assert.equal(body.restored.text, fixture.initial)
  assert.equal(body.restored.sha256, sha256(fixture.initial))
  assert.equal(fs.readFileSync(fixture.file, 'utf8'), fixture.initial)
})

test('skillSourceRestore maps conflict, lock and missing backups to 409, 423 and 404', async () => {
  const conflict = skillSourceService()
  const next = '---\nname: edit\n---\n\nNEW'
  await handleRpc(deps(conflict.service), {
    method: 'skillSourceSave',
    skillName: 'edit',
    scope: { kind: 'workspace', id: 'ws-1' },
    text: next,
    expectedSha256: sha256(conflict.initial),
  })
  const listed = await handleRpc(deps(conflict.service), {
    method: 'skillSourceBackups',
    skillName: 'edit',
    scope: { kind: 'workspace', id: 'ws-1' },
  })
  const backup = (listed.body as { backups: { backups: Array<{ file: string }> } }).backups.backups[0]
  const stale = await handleRpc(deps(conflict.service), {
    method: 'skillSourceRestore',
    skillName: 'edit',
    file: backup.file,
    scope: { kind: 'workspace', id: 'ws-1' },
    expectedSha256: sha256(conflict.initial),
  })
  assert.equal(stale.status, 409)
  assert.equal((stale.body as { error: { code: string } }).error.code, 'E_SKILL_CONFLICT')

  const locked = skillSourceService()
  await handleRpc(deps(locked.service), {
    method: 'skillSourceSave',
    skillName: 'edit',
    scope: { kind: 'workspace', id: 'ws-1' },
    text: next,
    expectedSha256: sha256(locked.initial),
  })
  const lockedList = await handleRpc(deps(locked.service), {
    method: 'skillSourceBackups',
    skillName: 'edit',
    scope: { kind: 'workspace', id: 'ws-1' },
  })
  const lockedBackup = (lockedList.body as { backups: { backups: Array<{ file: string }> } }).backups.backups[0]
  fs.mkdirSync(path.join(locked.root, 'state', 'ws-1'), { recursive: true })
  fs.writeFileSync(path.join(locked.root, 'state', 'ws-1', 'skill-source.lock'), 'held')
  const lockedResult = await handleRpc(deps(locked.service), {
    method: 'skillSourceRestore',
    skillName: 'edit',
    file: lockedBackup.file,
    scope: { kind: 'workspace', id: 'ws-1' },
    expectedSha256: sha256(next),
  })
  assert.equal(lockedResult.status, 423)
  assert.equal((lockedResult.body as { error: { code: string } }).error.code, 'E_LOCKED')

  const missing = skillSourceService()
  await handleRpc(deps(missing.service), {
    method: 'skillSourceSave',
    skillName: 'edit',
    scope: { kind: 'workspace', id: 'ws-1' },
    text: next,
    expectedSha256: sha256(missing.initial),
  })
  const missingList = await handleRpc(deps(missing.service), {
    method: 'skillSourceBackups',
    skillName: 'edit',
    scope: { kind: 'workspace', id: 'ws-1' },
  })
  const found = (missingList.body as { backups: { backups: Array<{ file: string }> } }).backups.backups[0]
  const notFound = await handleRpc(deps(missing.service), {
    method: 'skillSourceRestore',
    skillName: 'edit',
    file: found.file.replace(/\.md$/, '-missing.md'),
    scope: { kind: 'workspace', id: 'ws-1' },
    expectedSha256: sha256(next),
  })
  assert.equal(notFound.status, 404)
  assert.equal((notFound.body as { error: { code: string } }).error.code, 'E_NOT_FOUND')
})

test('unknown methods and missing commands are rejected', async () => {
  const service = makeService()
  const unknown = await handleRpc(deps(service), { method: 'nope' } as unknown as RpcRequest)
  assert.equal(unknown.status, 400)

  const missing = await handleRpc(deps(service), { method: 'dispatch' })
  assert.equal(missing.status, 400)
  const body = missing.body as { ok: boolean; error: { code: string } }
  assert.equal(body.error.code, 'E_PAYLOAD')
})
