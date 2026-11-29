import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRemoteHost, HostError, requestRpc } from '../../src/client/hostPort'
import type { Snapshot } from '../../src/shared/types'

type FetchCall = { url: string; init: RequestInit; body: Record<string, unknown> }

function snapshot(): Snapshot {
  return {
    revision: 0,
    diagnostics: [],
    bootstrap: {
      workspaces: [],
      sections: [],
      skills: [],
      servers: [],
      groups: [],
      customs: [],
      activeGroup: {},
      disabledPrompts: [],
      copy: {
        skillDir: '',
        refreshServers: '',
        newSkillText: '',
        newSkillDesc: '',
        oauthOn: '',
        oauthOff: '',
        serverSaved: '',
        rawSaved: '',
        formTesting: '',
        restart: '',
        configEdit: '',
        toolSaved: '',
        appTag: '',
        scopeHint: '',
      },
    },
  }
}

function stubFetch(t: { after(fn: () => void): void }, response: () => Response): FetchCall[] {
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

test('requestRpc returns the host payload on 200', async (t) => {
  const calls = stubFetch(t, () => json(200, { ok: true, snapshot: snapshot() }))
  const result = await requestRpc({ method: 'snapshot', scope: { kind: 'global' } })
  assert.equal(result.snapshot?.revision, 0)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, '/dsh-csmm/rpc')
  assert.equal(calls[0].body.method, 'snapshot')
})

test('requestRpc preserves host error code and status', async (t) => {
  for (const status of [400, 403, 409, 423]) {
    stubFetch(t, () => json(status, {
      ok: false,
      error: { code: `E_${status}`, message: `failed-${status}` },
    }))
    await assert.rejects(
      () => requestRpc({ method: 'skillSourceSave' }),
      (error: unknown) => error instanceof HostError
        && error.code === `E_${status}`
        && error.status === status
        && error.message === `failed-${status}`,
    )
  }
})

test('requestRpc maps a non-JSON failure to E_HTTP', async (t) => {
  stubFetch(t, () => new Response('bad gateway', { status: 502 }))
  await assert.rejects(
    () => requestRpc({ method: 'snapshot' }),
    (error: unknown) => error instanceof HostError
      && error.code === 'E_HTTP'
      && error.status === 502
      && error.message === 'bad gateway',
  )
})

test('requestRpc treats body.ok=false as a host error', async (t) => {
  stubFetch(t, () => json(200, { ok: false, error: { code: 'E_SCHEMA', message: 'bad shape' } }))
  await assert.rejects(
    () => requestRpc({ method: 'snapshot' }),
    (error: unknown) => error instanceof HostError && error.code === 'E_SCHEMA' && error.status === 200,
  )
})

test('saveDshSkillSource sends the workspace scope and returns saved', async (t) => {
  const calls = stubFetch(t, () => json(200, {
    ok: true,
    saved: { path: 'E:/repo/skills/edit/SKILL.md', sha256: 'a'.repeat(64) },
  }))
  const host = createRemoteHost(snapshot(), 'E:/repo')
  const saved = await host.saveDshSkillSource('edit', 'TEXT', 'b'.repeat(64), {
    kind: 'workspace',
    id: 'ws-1',
  })
  assert.equal(saved.path, 'E:/repo/skills/edit/SKILL.md')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].body.method, 'skillSourceSave')
  assert.equal(calls[0].body.workspaceRoot, 'E:/repo')
  assert.deepEqual(calls[0].body.scope, { kind: 'workspace', id: 'ws-1' })
  assert.equal(calls[0].body.skillName, 'edit')
  assert.equal(calls[0].body.text, 'TEXT')
  assert.equal(calls[0].body.expectedSha256, 'b'.repeat(64))
})

test('saveDshSkillSource rejects non-workspace scopes without a request', async (t) => {
  const calls = stubFetch(t, () => json(200, {}))
  const host = createRemoteHost(snapshot(), 'E:/repo')
  await assert.rejects(
    () => host.saveDshSkillSource('edit', 'TEXT', 'b'.repeat(64), { kind: 'global' }),
    (error: unknown) => error instanceof HostError && error.code === 'E_PAYLOAD',
  )
  assert.equal(calls.length, 0)
})

test('saveDshSkillSource rejects a response without saved', async (t) => {
  stubFetch(t, () => json(200, { ok: true }))
  const host = createRemoteHost(snapshot(), 'E:/repo')
  await assert.rejects(
    () => host.saveDshSkillSource('edit', 'TEXT', 'b'.repeat(64), { kind: 'workspace', id: 'ws-1' }),
    (error: unknown) => error instanceof HostError && error.code === 'E_PROTOCOL',
  )
})

test('listDshSkillBackups sends the workspace scope and returns backups', async (t) => {
  const calls = stubFetch(t, () => json(200, {
    ok: true,
    backups: { backups: [{ file: 'edit-a-b.md', bytes: 3, modifiedAt: '2026-01-01T00:00:00.000Z', contentSha256Prefix: 'a'.repeat(8) }], errors: [] },
  }))
  const host = createRemoteHost(snapshot(), 'E:/repo')
  const listed = await host.listDshSkillBackups('edit', { kind: 'workspace', id: 'ws-1' })
  assert.equal(listed.backups.length, 1)
  assert.equal(listed.errors.length, 0)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].body.method, 'skillSourceBackups')
  assert.equal(calls[0].body.skillName, 'edit')
  assert.equal(calls[0].body.workspaceRoot, 'E:/repo')
  assert.deepEqual(calls[0].body.scope, { kind: 'workspace', id: 'ws-1' })
})

test('listDshSkillBackups rejects non-workspace scopes without a request', async (t) => {
  const calls = stubFetch(t, () => json(200, {}))
  const host = createRemoteHost(snapshot(), 'E:/repo')
  await assert.rejects(
    () => host.listDshSkillBackups('edit', { kind: 'global' }),
    (error: unknown) => error instanceof HostError && error.code === 'E_PAYLOAD',
  )
  assert.equal(calls.length, 0)
})

test('listDshSkillBackups rejects a response without backups', async (t) => {
  stubFetch(t, () => json(200, { ok: true }))
  const host = createRemoteHost(snapshot(), 'E:/repo')
  await assert.rejects(
    () => host.listDshSkillBackups('edit', { kind: 'workspace', id: 'ws-1' }),
    (error: unknown) => error instanceof HostError && error.code === 'E_PROTOCOL',
  )
})

test('restoreDshSkillBackup sends file and hash and returns restored', async (t) => {
  const calls = stubFetch(t, () => json(200, {
    ok: true,
    restored: { path: 'E:/repo/SKILL.md', sha256: 'c'.repeat(64), text: 'OLD' },
  }))
  const host = createRemoteHost(snapshot(), 'E:/repo')
  const restored = await host.restoreDshSkillBackup('edit', 'edit-a-b.md', 'd'.repeat(64), {
    kind: 'workspace',
    id: 'ws-1',
  })
  assert.equal(restored.text, 'OLD')
  assert.equal(restored.sha256, 'c'.repeat(64))
  assert.equal(calls.length, 1)
  assert.equal(calls[0].body.method, 'skillSourceRestore')
  assert.equal(calls[0].body.skillName, 'edit')
  assert.equal(calls[0].body.file, 'edit-a-b.md')
  assert.equal(calls[0].body.expectedSha256, 'd'.repeat(64))
  assert.equal(calls[0].body.workspaceRoot, 'E:/repo')
  assert.deepEqual(calls[0].body.scope, { kind: 'workspace', id: 'ws-1' })
})

test('restoreDshSkillBackup rejects non-workspace scopes without a request', async (t) => {
  const calls = stubFetch(t, () => json(200, {}))
  const host = createRemoteHost(snapshot(), 'E:/repo')
  await assert.rejects(
    () => host.restoreDshSkillBackup('edit', 'x.md', 'd'.repeat(64), { kind: 'global' }),
    (error: unknown) => error instanceof HostError && error.code === 'E_PAYLOAD',
  )
  assert.equal(calls.length, 0)
})

test('restoreDshSkillBackup rejects a response without restored', async (t) => {
  stubFetch(t, () => json(200, { ok: true }))
  const host = createRemoteHost(snapshot(), 'E:/repo')
  await assert.rejects(
    () => host.restoreDshSkillBackup('edit', 'x.md', 'd'.repeat(64), { kind: 'workspace', id: 'ws-1' }),
    (error: unknown) => error instanceof HostError && error.code === 'E_PROTOCOL',
  )
})


test('getSkillTexts sends names and scope and parses the result', async (t) => {
  const calls = stubFetch(t, () => json(200, { ok: true, texts: { alpha: 'BODY' }, missing: ['x'] }))
  const host = createRemoteHost(snapshot(), 'E:/repo')
  const result = await host.getSkillTexts(['alpha', 'x'], { kind: 'workspace', id: 'ws-1' })
  assert.deepEqual(result, { texts: { alpha: 'BODY' }, missing: ['x'] })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].body.method, 'skillTexts')
  assert.deepEqual(calls[0].body.names, ['alpha', 'x'])
  assert.deepEqual(calls[0].body.scope, { kind: 'workspace', id: 'ws-1' })
  assert.equal(calls[0].body.workspaceRoot, 'E:/repo')
})

test('getSkillTexts rejects a response without texts or missing', async (t) => {
  stubFetch(t, () => json(200, { ok: true, texts: { alpha: 'BODY' } }))
  const host = createRemoteHost(snapshot(), 'E:/repo')
  await assert.rejects(
    () => host.getSkillTexts(['alpha']),
    (error: unknown) => error instanceof HostError && error.code === 'E_PROTOCOL',
  )
})

test('listStoreLocks sends the scope and returns inspections', async (t) => {
  const calls = stubFetch(t, () => json(200, {
    ok: true,
    locks: [{
      kind: 'workspace',
      id: 'ws-1',
      status: 'stale',
      path: 'E:/state/ws-1/store.lock',
      pid: 999999,
      createdAt: '2026-01-01T00:00:00.000Z',
      mtimeMs: 1,
      size: 10,
      fingerprint: '1:10:2',
      removable: true,
      reason: '进程已退出',
    }],
  }))
  const host = createRemoteHost(snapshot(), 'E:/repo')
  const locks = await host.listStoreLocks({ kind: 'workspace', id: 'ws-1' })
  assert.equal(locks.length, 1)
  assert.equal(locks[0].status, 'stale')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].body.method, 'storeLocks')
  assert.equal(calls[0].body.workspaceRoot, 'E:/repo')
  assert.deepEqual(calls[0].body.scope, { kind: 'workspace', id: 'ws-1' })
})

test('listStoreLocks rejects a response without locks', async (t) => {
  stubFetch(t, () => json(200, { ok: true }))
  const host = createRemoteHost(snapshot(), 'E:/repo')
  await assert.rejects(
    () => host.listStoreLocks(),
    (error: unknown) => error instanceof HostError && error.code === 'E_PROTOCOL',
  )
})

test('clearStoreLock sends the fingerprint and returns the cleared flag', async (t) => {
  const calls = stubFetch(t, () => json(200, { ok: true, cleared: false }))
  const host = createRemoteHost(snapshot(), 'E:/repo')
  const result = await host.clearStoreLock('workspace', 'ws-1', '1:10:2')
  assert.deepEqual(result, { cleared: false })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].body.method, 'storeLockClear')
  assert.equal(calls[0].body.kind, 'workspace')
  assert.equal(calls[0].body.id, 'ws-1')
  assert.equal(calls[0].body.expectedFingerprint, '1:10:2')
  assert.equal(calls[0].body.workspaceRoot, 'E:/repo')
})

test('clearStoreLock rejects a response without cleared', async (t) => {
  stubFetch(t, () => json(200, { ok: true }))
  const host = createRemoteHost(snapshot(), 'E:/repo')
  await assert.rejects(
    () => host.clearStoreLock('global', undefined, '1:10:2'),
    (error: unknown) => error instanceof HostError && error.code === 'E_PROTOCOL',
  )
})
