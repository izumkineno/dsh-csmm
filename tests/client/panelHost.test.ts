import assert from 'node:assert/strict'
import { test } from 'node:test'
import { HostError } from '../../src/client/rpc'
import { commandScope } from '../../src/client/rpc'
import { createPanelHost } from '../../src/UI/data/host'
import type { Command, Snapshot } from '../../src/shared/types'

type FetchCall = { url: string; init: RequestInit; body: Record<string, unknown> }

const copy = {
  skillDir: '',
  refreshServers: '',
  newSkillText: '',
  newSkillDesc: '',
  serverSaved: '',
  rawSaved: '',
  formTesting: '',
  restart: '',
  configEdit: '',
  toolSaved: '',
  appTag: '',
  scopeHint: '',
}

function snapshot(revision: number): Snapshot {
  return {
    revision,
    diagnostics: [],
    bootstrap: {
      workspaces: [],
      sections: [],
      skills: [],
      servers: [],
      mcpServers: [],
      dshMcpServers: [],
      groups: [],
      customs: [],
      activeGroup: {},
      disabledPrompts: [],
      copy,
    },
  }
}

function stubFetch(t: { after(fn: () => void): void }, response: () => Response | Promise<Response>): FetchCall[] {
  const calls: FetchCall[] = []
  const original = globalThis.fetch
  globalThis.fetch = async (input, init) => {
    calls.push({
      url: String(input),
      init: init ?? {},
      body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
    })
    return response()
  }
  t.after(() => {
    globalThis.fetch = original
  })
  return calls
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

const toggle: Command = {
  type: 'prompt.toggle',
  scope: { kind: 'global' },
  name: 'dev',
  disabled: true,
  expectedRevision: 0,
}

const copySkill: Command = {
  type: 'skill.copy',
  from: { kind: 'global' },
  to: { kind: 'workspace', id: 'ws-2' },
  names: ['alpha'],
  expectedRevision: 0,
}

test('PanelHost load and send keep revision and workspace root in one session', async (t) => {
  const snapshots = [snapshot(3), snapshot(4), snapshot(5)]
  const calls = stubFetch(t, () => json(200, { ok: true, snapshot: snapshots.shift() }))
  const host = createPanelHost()

  await host.load({ kind: 'global' }, 'E:/one')
  await host.send(toggle, 'E:/two')
  await host.send(copySkill)

  assert.equal(calls.length, 3)
  assert.equal(calls[0].body.method, 'snapshot')
  assert.equal(calls[0].body.workspaceRoot, 'E:/one')
  assert.deepEqual(calls[0].body.scope, { kind: 'global' })

  assert.equal(calls[1].body.method, 'dispatch')
  assert.equal(calls[1].body.workspaceRoot, 'E:/two')
  assert.equal((calls[1].body.command as Record<string, unknown>).expectedRevision, 3)
  assert.deepEqual(calls[1].body.scope, { kind: 'global' })

  assert.equal(calls[2].body.method, 'dispatch')
  assert.equal(calls[2].body.workspaceRoot, 'E:/two')
  assert.equal((calls[2].body.command as Record<string, unknown>).expectedRevision, 4)
  assert.deepEqual(calls[2].body.scope, { kind: 'workspace', id: 'ws-2' })
})

test('late workspace reads cannot replace the active snapshot', async (t) => {
  let finish!: (response: Response) => void
  const first = new Promise<Response>((resolve) => { finish = resolve })
  let count = 0
  stubFetch(t, () => ++count === 1 ? first : json(200, { ok: true, snapshot: snapshot(5) }))
  const host = createPanelHost()
  const older = host.load({ kind: 'workspace', id: 'a' }, 'E:/a')
  await host.load({ kind: 'workspace', id: 'b' }, 'E:/b')
  finish(json(200, { ok: true, snapshot: snapshot(3) }))
  await older
  assert.equal((await host.snapshot()).revision, 5)
})

test('PanelHost send before load rejects without touching the network', async (t) => {
  const calls = stubFetch(t, () => json(200, { ok: true, snapshot: snapshot(1) }))
  const host = createPanelHost()
  await assert.rejects(
    () => host.send(toggle),
    (error: unknown) => error instanceof HostError && error.code === 'E_STATE',
  )
  assert.equal(calls.length, 0)
})

test('PanelHost load preserves the host error code and status', async (t) => {
  stubFetch(t, () => json(409, { ok: false, error: { code: 'E_REVISION', message: 'stale' } }))
  const host = createPanelHost()
  await assert.rejects(
    () => host.load({ kind: 'global' }),
    (error: unknown) => error instanceof HostError
      && error.code === 'E_REVISION'
      && error.status === 409
      && error.message === 'stale',
  )
})

test('commandScope picks the destination for skill.copy and the command scope otherwise', () => {
  assert.deepEqual(commandScope(copySkill), { kind: 'workspace', id: 'ws-2' })
  assert.deepEqual(commandScope(toggle), { kind: 'global' })
  assert.equal(
    // revision 由传输层注入，调用点不填（CommandInput 已去掉 expectedRevision）
    commandScope({ type: 'trust.set', workspaceId: 'ws-1', trusted: true }),
    undefined,
  )
})
