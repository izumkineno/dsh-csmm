import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { scopePaths } from '../../src/host/paths'
import { CsmmService, ServiceError, type DshSkillSummary, type SkillRegistryLike } from '../../src/host/service'
import { StoreError, loadSecrets, loadStore, saveStore } from '../../src/host/store'
import { tokenEstimate } from '../../src/shared/resolve'
import type {
  Command,
  HostMcpServer,
  McpServerRecord,
  SectionRecord,
  SkillRecord,
} from '../../src/shared/types'

const wsId = 'ws-1'
const sections: SectionRecord[] = [
  { name: 'section:a', source: 'sys', tokens: 10, kind: 'section', text: 'a' },
  { name: 'working-directory:current', source: 'runtime', tokens: 5, kind: 'context', text: 'cwd' },
]

function makeService(
  trusted = false,
  extra: {
    contextWindow?: () => number | undefined
    registry?: SkillRegistryLike
    skillScope?: unknown
    onStoreChanged?: () => void
    dshMcpServers?: () => HostMcpServer[]
  } = {},
) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-csmm-svc-'))
  const global = scopePaths(path.join(root, 'global'))
  const workspaceRoot = path.join(root, 'repo')
  const workspace = { id: wsId, paths: scopePaths(path.join(root, 'ws', wsId)) }
  const service = new CsmmService({
    global,
    workspace,
    workspaces: [{ id: wsId, title: 'repo', path: workspaceRoot, trusted }],
    workspaceRoot,
    sections,
    ...extra,
  })
  if (trusted) {
    // seed trust through the public command path
    fs.mkdirSync(global.root, { recursive: true })
  }
  return { service, global, workspace, root, workspaceRoot }
}

const group = {
  id: 'g1',
  name: 'daily',
  scope: { kind: 'global' as const },
  enabled: true,
  items: [{ kind: 'section' as const, name: 'section:a' }],
}

function saveGroup(expectedRevision: number): Command {
  return { type: 'group.save', scope: { kind: 'global' }, group, name: 'daily', expectedRevision }
}

test('group.activate persists the draft items and makes the group effective', () => {
  const { service } = makeService()
  const snapshot = service.dispatch({
    type: 'group.activate',
    scope: { kind: 'global' },
    group,
    name: 'daily',
    expectedRevision: 0,
  })
  assert.equal(snapshot.bootstrap.activeGroup['global:'], 'g1')
  assert.deepEqual(snapshot.bootstrap.groups[0].items, group.items)
})

test('a committed write notifies the store-changed listener once', () => {
  let calls = 0
  const { service } = makeService(false, { onStoreChanged: () => { calls += 1 } })
  service.dispatch(saveGroup(0))
  assert.equal(calls, 1)
  assert.throws(() => service.dispatch(saveGroup(0)), /revision conflict/)
  assert.equal(calls, 1)
})


test('snapshot sends skill metadata and token estimates without bodies', () => {
  const { service } = makeService()
  service.dispatch({
    type: 'skill.save',
    scope: { kind: 'global' },
    skill: {
      name: 'alpha', label: 'Alpha', scope: 'global', bytes: 1,
      model: true, user: false, desc: 'd', text: 'BODY-SECRET',
    },
    expectedRevision: 0,
  })
  const snapshot = service.snapshot({ kind: 'global' })
  const summary = snapshot.bootstrap.skills[0]
  assert.equal('text' in summary, false)
  assert.equal(summary.tokens, tokenEstimate('BODY-SECRET'))
  assert.equal(JSON.stringify(snapshot.bootstrap).includes('BODY-SECRET'), false)
})

test('getSkillTexts reads bodies for the resolved scope without writing', () => {
  const { service } = makeService(true)
  let revision = service.dispatch({
    type: 'skill.save',
    scope: { kind: 'global' },
    skill: {
      name: 'alpha', label: 'Alpha', scope: 'global', bytes: 1,
      model: true, user: false, desc: 'd', text: 'GLOBAL BODY',
    },
    expectedRevision: 0,
  }).revision
  revision = service.dispatch({
    type: 'trust.set',
    workspaceId: wsId,
    trusted: true,
    expectedRevision: revision,
  }).revision
  revision = service.dispatch({
    type: 'skill.save',
    scope: { kind: 'workspace', id: wsId },
    skill: {
      name: 'alpha', label: 'Alpha WS', scope: 'workspace', wsId, bytes: 1,
      model: true, user: false, desc: 'd', text: 'WORKSPACE BODY',
    },
    expectedRevision: revision,
  }).revision
  const before = service.snapshot({ kind: 'global' }).revision
  assert.deepEqual(service.getSkillTexts(['alpha']), { texts: { alpha: 'GLOBAL BODY' }, missing: [] })
  assert.deepEqual(service.getSkillTexts(['alpha'], { kind: 'workspace', id: wsId }), {
    texts: { alpha: 'WORKSPACE BODY' },
    missing: [],
  })
  assert.deepEqual(service.getSkillTexts(['alpha', 'missing'], { kind: 'workspace', id: wsId }), {
    texts: { alpha: 'WORKSPACE BODY' },
    missing: ['missing'],
  })
  assert.equal(service.snapshot({ kind: 'global' }).revision, before)
  assert.equal(revision, before)
})

test('getSkillTexts falls back to global for an untrusted workspace', () => {
  const { service } = makeService(false)
  service.dispatch({
    type: 'skill.save',
    scope: { kind: 'global' },
    skill: {
      name: 'alpha', label: 'Alpha', scope: 'global', bytes: 1,
      model: true, user: false, desc: 'd', text: 'GLOBAL BODY',
    },
    expectedRevision: 0,
  })
  assert.deepEqual(service.getSkillTexts(['alpha'], { kind: 'workspace', id: wsId }), {
    texts: { alpha: 'GLOBAL BODY' },
    missing: [],
  })
})

test('skill.save rejects a missing body with E_PAYLOAD and zero writes', () => {
  const { service } = makeService()
  const before = service.snapshot({ kind: 'global' }).revision
  const skill = {
    name: 'x', label: 'x', scope: 'global', bytes: 0,
    model: false, user: false, desc: '',
  } as unknown as SkillRecord
  assert.throws(
    () => service.dispatch({ type: 'skill.save', scope: { kind: 'global' }, skill, expectedRevision: before }),
    (error: unknown) => error instanceof ServiceError && error.code === 'E_PAYLOAD',
  )
  const after = service.snapshot({ kind: 'global' })
  assert.equal(after.revision, before)
  assert.equal(after.bootstrap.skills.length, 0)
})

test('snapshot returns a bootstrap with revision and diagnostics', () => {
  const { service } = makeService()
  const snapshot = service.snapshot({ kind: 'global' })
  assert.equal(snapshot.revision, 0)
  assert.deepEqual(snapshot.bootstrap.sections, sections)
  assert.equal(snapshot.bootstrap.copy.appTag, 'CSMM')
  assert.deepEqual(snapshot.diagnostics, [])
})

test('dispatch saves a group, sets it effective, inherits and none', () => {
  const { service } = makeService()
  let snapshot = service.dispatch(saveGroup(0))
  assert.equal(snapshot.revision, 1)
  assert.equal(snapshot.bootstrap.groups[0].id, 'g1')

  snapshot = service.dispatch({
    type: 'group.effective',
    scope: { kind: 'global' },
    groupId: 'g1',
    expectedRevision: 1,
  })
  assert.equal(snapshot.bootstrap.activeGroup['global:'], 'g1')

  snapshot = service.dispatch({ type: 'group.inherit', scope: { kind: 'global' }, expectedRevision: 2 })
  assert.equal('global:' in snapshot.bootstrap.activeGroup, false)

  snapshot = service.dispatch({ type: 'group.none', scope: { kind: 'global' }, expectedRevision: 3 })
  assert.equal(snapshot.bootstrap.activeGroup['global:'], '')
})

test('untrusted workspace snapshot is restricted to global data', () => {
  const { service } = makeService()
  service.dispatch(saveGroup(0))
  const snapshot = service.snapshot({ kind: 'workspace', id: wsId })
  assert.equal(snapshot.bootstrap.groups.length, 1)
  assert.ok(snapshot.diagnostics.some((d) => d.code === 'W_TRUST'))
})

test('trust.set enables workspace overrides and scoped snapshots', () => {
  const { service } = makeService()
  let snapshot = service.dispatch(saveGroup(0))
  snapshot = service.dispatch({
    type: 'trust.set',
    workspaceId: wsId,
    trusted: true,
    expectedRevision: 1,
  })
  assert.equal(snapshot.revision, 2)
  assert.equal(snapshot.bootstrap.workspaces[0].trusted, true)

  const skill: SkillRecord = {
    name: 'alpha',
    label: 'Alpha WS',
    scope: 'workspace',
    wsId,
    bytes: 8,
    model: true,
    user: false,
    desc: 'workspace',
    text: 'workspace text',
  }
  snapshot = service.dispatch({
    type: 'skill.save',
    scope: { kind: 'workspace', id: wsId },
    skill,
    expectedRevision: 2,
  })
  const scoped = service.snapshot({ kind: 'workspace', id: wsId })
  assert.equal(scoped.bootstrap.skills.find((s) => s.name === 'alpha')?.label, 'Alpha WS')
  const global = service.snapshot({ kind: 'global' })
  assert.equal(global.bootstrap.skills.length, 0)
  assert.equal(snapshot.revision, 3)
})

test('trust.set rejects a command without a revision', () => {
  const { service } = makeService()
  const command = {
    type: 'trust.set',
    workspaceId: wsId,
    trusted: true,
  } as unknown as Command
  assert.throws(
    () => service.dispatch(command),
    (error: unknown) => error instanceof ServiceError && error.code === 'E_REVISION',
  )
  assert.equal(service.snapshot({ kind: 'global' }).revision, 0)
})

test('trust.set rejects a stale revision without side effects', () => {
  const { service, global } = makeService()
  service.dispatch({ type: 'trust.set', workspaceId: wsId, trusted: true, expectedRevision: 0 })
  assert.throws(
    () => service.dispatch({ type: 'trust.set', workspaceId: wsId, trusted: false, expectedRevision: 0 }),
    (error: unknown) => error instanceof ServiceError && error.code === 'E_REVISION',
  )
  const snapshot = service.snapshot({ kind: 'global' })
  assert.equal(snapshot.revision, 1)
  assert.equal(snapshot.bootstrap.workspaces[0]?.trusted, true)
  assert.equal(loadStore(global).revision, 1)
})

test('trust.set rejects an unregistered workspace id', () => {
  const { service } = makeService()
  assert.throws(
    () => service.dispatch({ type: 'trust.set', workspaceId: 'ws-ghost', trusted: true, expectedRevision: 0 }),
    (error: unknown) => error instanceof ServiceError && error.code === 'E_NOT_FOUND',
  )
  assert.equal(service.snapshot({ kind: 'global' }).revision, 0)
})

test('trust.set fails closed when the workspace registry is unavailable', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-csmm-svc-'))
  const global = scopePaths(path.join(root, 'global'))
  const service = new CsmmService({ global })
  assert.throws(
    () => service.dispatch({ type: 'trust.set', workspaceId: wsId, trusted: true, expectedRevision: 0 }),
    (error: unknown) => error instanceof ServiceError && error.code === 'E_STATE',
  )
  assert.equal(service.snapshot({ kind: 'global' }).revision, 0)
})

test('ordinary writes reject a mismatched workspace before touching its store', () => {
  const { service, workspace, global } = makeService()
  service.dispatch({ type: 'trust.set', workspaceId: wsId, trusted: true, expectedRevision: 0 })
  assert.throws(
    () => service.dispatch({ ...saveGroup(1), scope: { kind: 'workspace', id: 'ws-2' } } as Command),
    (error: unknown) => error instanceof ServiceError && error.code === 'E_PAYLOAD',
  )
  assert.equal(fs.existsSync(workspace.paths.store), false)
  assert.equal(loadStore(global).revision, 1)
})

test('failed global commit restores workspace config and secrets on save and delete', () => {
  const { service, workspace, global } = makeService()
  service.dispatch({ type: 'trust.set', workspaceId: wsId, trusted: true, expectedRevision: 0 })
  const scope = { kind: 'workspace' as const, id: wsId }
  const server: McpServerRecord = {
    name: 'demo', label: 'Demo', scope: 'workspace', wsId, transport: 'stdio',
    tokens: 0, auth: 'none', instructions: '', tools: [],
  }
  const save = { type: 'mcp.save' as const, scope, server, secrets: { env: { KEY: 'original' } } }
  // A file in place of the backup directory forces the last saveStore to fail.
  fs.writeFileSync(global.backups, 'blocked')
  assert.throws(() => service.dispatch({ ...save, expectedRevision: 1 }), /EEXIST|ENOTDIR/)
  assert.equal(fs.existsSync(workspace.paths.store), false)
  assert.equal(fs.existsSync(workspace.paths.secrets), false)
  fs.unlinkSync(global.backups)
  service.dispatch({ ...save, expectedRevision: 1 })
  const before = loadStore(workspace.paths)
  fs.renameSync(global.backups, global.backups + '-old')
  fs.writeFileSync(global.backups, 'blocked')
  assert.throws(() => service.dispatch({ type: 'mcp.delete', scope, name: 'demo', expectedRevision: 2 }), /EEXIST|ENOTDIR/)
  assert.deepEqual(loadStore(workspace.paths), before)
  assert.equal(loadSecrets(workspace.paths).servers.demo.env.KEY, 'original')
  assert.equal(loadStore(global).revision, 2)
})

test('secrets are stored separately and never appear in snapshots', () => {
  const { service, global } = makeService()
  const server: McpServerRecord = {
    name: 'gh',
    label: 'GitHub',
    scope: 'global',
    status: 'disconnected',
    transport: 'stdio',
    tokens: 3,
    auth: 'none',
    tools: [],
    instructions: '',
    envKeys: ['TOKEN'],
    headers: { Authorization: 'Bearer secret-header' },
  } as McpServerRecord
  ;(server as unknown as { env: Record<string, string> }).env = { TOKEN: 'super-secret' }
  service.dispatch({
    type: 'mcp.save',
    scope: { kind: 'global' },
    server,
    secrets: { env: { EXTRA: 'extra-secret' } },
    expectedRevision: 0,
  })
  const snapshot = service.snapshot({ kind: 'global' })
  assert.equal(JSON.stringify(snapshot).includes('super-secret'), false)
  assert.equal(JSON.stringify(snapshot).includes('secret-header'), false)
  assert.equal(JSON.stringify(snapshot).includes('extra-secret'), false)
  const stored = JSON.parse(fs.readFileSync(global.store, 'utf8')) as { servers: unknown[] }
  assert.equal(JSON.stringify(stored.servers).includes('super-secret'), false)
  assert.equal(JSON.stringify(stored.servers).includes('secret-header'), false)
  assert.deepEqual(loadSecrets(global).servers.gh.env, { TOKEN: 'super-secret', EXTRA: 'extra-secret' })
  assert.deepEqual(loadSecrets(global).servers.gh.headers, { Authorization: 'Bearer secret-header' })
  const savedServer = snapshot.bootstrap.servers.find((s) => s.name === 'gh')
  assert.deepEqual(savedServer?.envKeys, ['TOKEN', 'EXTRA'])
  assert.deepEqual(savedServer?.headerKeys, ['Authorization'])
})

test('a stale expectedRevision is rejected', () => {
  const { service } = makeService()
  service.dispatch(saveGroup(0))
  assert.throws(
    () => service.dispatch(saveGroup(0)),
    (error: unknown) => error instanceof ServiceError && error.code === 'E_REVISION',
  )
})

test('workspace writes are rejected until trusted', () => {
  const { service } = makeService()
  assert.throws(
    () =>
      service.dispatch({
        type: 'skill.save',
        scope: { kind: 'workspace', id: wsId },
        skill: {
          name: 'x',
          label: 'x',
          scope: 'workspace',
          wsId,
          bytes: 1,
          model: false,
          user: false,
          desc: '',
          text: 'x',
        },
        expectedRevision: 0,
      }),
    (error: unknown) => error instanceof ServiceError && error.code === 'E_TRUST',
  )
})

test('custom, skill copy and mcp commands persist through dispatch', () => {
  const { service } = makeService()
  let rev = service.dispatch(saveGroup(0)).revision
  rev = service.dispatch({ type: 'trust.set', workspaceId: wsId, trusted: true, expectedRevision: rev }).revision

  const custom = {
    id: 'c1',
    title: 'rule',
    scope: { kind: 'global' as const },
    text: 'hello',
  }
  rev = service.dispatch({
    type: 'custom.save',
    scope: { kind: 'global' },
    custom,
    expectedRevision: rev,
  }).revision
  rev = service.dispatch({
    type: 'custom.toggle',
    scope: { kind: 'global' },
    id: 'c1',
    expectedRevision: rev,
  }).revision
  rev = service.dispatch({
    type: 'custom.delete',
    scope: { kind: 'global' },
    id: 'c1',
    expectedRevision: rev,
  }).revision

  const skill: SkillRecord = {
    name: 'alpha',
    label: 'Alpha',
    scope: 'global',
    bytes: 5,
    model: true,
    user: false,
    desc: 'a',
    text: 'alpha',
  }
  rev = service.dispatch({
    type: 'skill.save',
    scope: { kind: 'global' },
    skill,
    expectedRevision: rev,
  }).revision
  rev = service.dispatch({
    type: 'skill.copy',
    from: { kind: 'global' },
    to: { kind: 'workspace', id: wsId },
    names: ['alpha'],
    expectedRevision: rev,
  }).revision

  const server: McpServerRecord = {
    name: 'omd',
    label: 'omd',
    scope: 'global',
    transport: 'stdio',
    tokens: 4,
    auth: 'none',
    tools: [{ name: 't', on: true }],
    instructions: '',
  }
  rev = service.dispatch({
    type: 'mcp.save',
    scope: { kind: 'global' },
    server,
    expectedRevision: rev,
  }).revision
  rev = service.dispatch({
    type: 'mcp.tools',
    scope: { kind: 'global' },
    name: 'omd',
    tools: [{ name: 't', on: false }],
    expectedRevision: rev,
  }).revision
  rev = service.dispatch({
    type: 'mcp.toggle',
    scope: { kind: 'global' },
    name: 'omd',
    expectedRevision: rev,
  }).revision
  service.dispatch({
    type: 'mcp.delete',
    scope: { kind: 'global' },
    name: 'omd',
    expectedRevision: rev,
  })

  const workspace = service.snapshot({ kind: 'workspace', id: wsId })
  assert.equal(workspace.bootstrap.skills.find((s) => s.name === 'alpha')?.label, 'Alpha')
  assert.equal(workspace.bootstrap.servers.length, 0)
  assert.equal(service.snapshot({ kind: 'global' }).bootstrap.customs.length, 0)
})

test('prompt.toggle persists disabled sections per scope', () => {
  const { service } = makeService()
  service.dispatch(saveGroup(0))
  const added = service.dispatch({
    type: 'prompt.toggle',
    scope: { kind: 'global' },
    name: 'tool:grep',
    disabled: true,
    expectedRevision: 1,
  })
  assert.deepEqual(added.bootstrap.disabledPrompts, ['tool:grep'])
  assert.equal(added.revision, 2)
  const removed = service.dispatch({
    type: 'prompt.toggle',
    scope: { kind: 'global' },
    name: 'tool:grep',
    disabled: false,
    expectedRevision: 2,
  })
  assert.deepEqual(removed.bootstrap.disabledPrompts, [])
})

test('snapshot exposes the context window from the host provider', () => {
  const { service } = makeService(false, { contextWindow: () => 1_000_000 })
  assert.equal(service.snapshot({ kind: 'global' }).bootstrap.contextWindow, 1_000_000)
})

const registrySkills: DshSkillSummary[] = [
  {
    name: 'global-one',
    description: '全局技能',
    whenToUse: '需要全局能力时',
    source: 'user-dsh',
    provider: 'filesystem',
    path: '/skills/global-one/SKILL.md',
    invocation: { modelInvocable: true, userInvocable: true },
  },
  {
    name: 'ws-one',
    description: '项目技能',
    source: 'project-dsh',
    provider: 'filesystem',
    invocation: { modelInvocable: false, userInvocable: true },
  },
]

function fakeRegistry(
  calls: Array<{ cwd?: string; scope?: unknown }>,
  gets: Array<{ name: string; cwd?: string; scope?: unknown }> = [],
): SkillRegistryLike {
  return {
    list: async (options) => {
      calls.push(options)
      return options.cwd ? registrySkills : registrySkills.filter((s) => !s.source.startsWith('project-'))
    },
    get: async (name, options) => {
      gets.push({ name, ...options })
      const pool = options.cwd ? registrySkills : registrySkills.filter((s) => !s.source.startsWith('project-'))
      const found = pool.find((s) => s.name === name)
      return found ? { ...found, content: '正文：' + name } : undefined
    },
  }
}

test('getDshSkill loads one body for the resolved scope', async () => {
  const calls: Array<{ cwd?: string }> = []
  const gets: Array<{ name: string; cwd?: string }> = []
  const { service, workspaceRoot } = makeService(false, { registry: fakeRegistry(calls, gets) })

  const untrusted = await service.getDshSkill('ws-one', { kind: 'workspace', id: wsId })
  assert.equal(untrusted.skill, undefined)
  assert.deepEqual(untrusted.errors, ['技能不存在或当前作用域不可见'])
  assert.equal(untrusted.restricted, true)
  assert.deepEqual(gets[0], { name: 'ws-one' })

  service.dispatch({ type: 'trust.set', workspaceId: wsId, trusted: true, expectedRevision: 0 })
  const trusted = await service.getDshSkill('ws-one', { kind: 'workspace', id: wsId })
  assert.equal(trusted.skill?.content, '正文：ws-one')
  assert.equal(trusted.skill?.origin, 'workspace')
  assert.equal(trusted.restricted, undefined)
  assert.deepEqual(gets[1], { name: 'ws-one', cwd: workspaceRoot })

  const missing = await service.getDshSkill('missing')
  assert.equal(missing.skill, undefined)
  assert.deepEqual(missing.errors, ['技能不存在或当前作用域不可见'])
  assert.deepEqual(gets[2], { name: 'missing' })
})

test('listDshSkills reads the registry and passes cwd only for a trusted workspace', async () => {
  const calls: Array<{ cwd?: string }> = []
  const { service, workspaceRoot } = makeService(false, { registry: fakeRegistry(calls) })

  const untrusted = await service.listDshSkills({ kind: 'workspace', id: wsId })
  assert.deepEqual(untrusted.skills.map((s) => s.name), ['global-one'])
  assert.equal(untrusted.restricted, true)
  assert.deepEqual(calls[0], {})

  service.dispatch({ type: 'trust.set', workspaceId: wsId, trusted: true, expectedRevision: 0 })
  const trusted = await service.listDshSkills({ kind: 'workspace', id: wsId })
  assert.deepEqual(trusted.skills.map((s) => s.name), ['global-one', 'ws-one'])
  assert.equal(trusted.restricted, undefined)
  assert.deepEqual(calls[1], { cwd: workspaceRoot })

  const projected = trusted.skills[1]
  assert.equal(projected.description, '项目技能')
  assert.equal(projected.origin, 'workspace')
  assert.equal(projected.model, false)
  assert.equal(projected.user, true)
  assert.equal(projected.path, undefined)

  const withExtras = trusted.skills[0]
  assert.equal(withExtras.origin, 'global')
  assert.equal(withExtras.whenToUse, '需要全局能力时')
  assert.equal(withExtras.path, '/skills/global-one/SKILL.md')

  const globalOnly = await service.listDshSkills()
  assert.deepEqual(globalOnly.skills.map((s) => s.name), ['global-one'])
  assert.deepEqual(calls[2], {})
})

test('listDshSkills reports plugin disabled shadows without listing them as skills', async () => {
  const listed: DshSkillSummary[] = [
    {
      name: 'global-one',
      description: '全局技能',
      source: 'user-dsh',
      provider: 'filesystem',
      invocation: { modelInvocable: true, userInvocable: true },
    },
    {
      name: 'off-one',
      description: '停用影子',
      source: 'dsh-csmm:off',
      provider: 'dsh-csmm',
      invocation: { modelInvocable: false, userInvocable: false },
    },
    {
      name: 'normal-plugin',
      description: '插件自己的普通技能',
      source: 'user-dsh',
      provider: 'dsh-csmm',
      invocation: { modelInvocable: true, userInvocable: true },
    },
    {
      name: 'other-provider',
      description: '同 source 但不是插件影子',
      source: 'dsh-csmm:off',
      provider: 'filesystem',
      invocation: { modelInvocable: false, userInvocable: false },
    },
  ]
  const { service } = makeService(false, {
    registry: { list: async () => listed, get: async () => undefined },
  })
  const catalog = await service.listDshSkills()
  assert.deepEqual(catalog.skills.map((skill) => skill.name), [
    'global-one',
    'normal-plugin',
    'other-provider',
  ])
  assert.deepEqual(catalog.shadows, [{ name: 'off-one', source: 'dsh-csmm:off' }])
})

test('listDshSkills forwards the preset view scope to the registry', async () => {
  const calls: Array<{ cwd?: string; scope?: unknown }> = []
  const gets: Array<{ name: string; cwd?: string; scope?: unknown }> = []
  const { service, workspaceRoot } = makeService(false, {
    registry: fakeRegistry(calls, gets),
    skillScope: 'preset-scope',
  })

  const global = await service.listDshSkills()
  assert.deepEqual(global.skills.map((s) => s.name), ['global-one'])
  assert.deepEqual(calls[0], { scope: 'preset-scope' })

  service.dispatch({ type: 'trust.set', workspaceId: wsId, trusted: true, expectedRevision: 0 })
  const workspace = await service.listDshSkills({ kind: 'workspace', id: wsId })
  assert.deepEqual(workspace.skills.map((s) => s.name), ['global-one', 'ws-one'])
  assert.deepEqual(calls[1], { cwd: workspaceRoot, scope: 'preset-scope' })

  const detail = await service.getDshSkill('global-one')
  assert.equal(detail.skill?.name, 'global-one')
  assert.deepEqual(gets[0], { name: 'global-one', scope: 'preset-scope' })
})

test('listDshSkills is read-only and reports a missing registry without writing', async () => {
  const { service, global } = makeService()
  const before = fs.existsSync(global.store)
  const catalog = await service.listDshSkills()
  assert.equal(before, fs.existsSync(global.store))
  assert.deepEqual(catalog.skills, [])
  assert.deepEqual(catalog.errors, ['宿主未提供技能注册表'])

  const failing = new CsmmService({
    global,
    registry: {
      list: async () => { throw new Error('registry down') },
      get: async () => { throw new Error('registry down') },
    },
  })
  const failed = await failing.listDshSkills()
  assert.deepEqual(failed.skills, [])
  assert.deepEqual(failed.errors, ['读取 DSH 技能失败：registry down'])
  const failedDetail = await failing.getDshSkill('global-one')
  assert.deepEqual(failedDetail.errors, ['读取 DSH 技能失败：registry down'])
})

function sha(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

function oneSkillRegistry(name: string, source: string, path?: string): SkillRegistryLike {
  const summary: DshSkillSummary = {
    name,
    description: name + ' desc',
    source,
    provider: 'test',
    path,
    invocation: { modelInvocable: true, userInvocable: true },
  }
  return {
    list: async () => [summary],
    get: async () => ({ ...summary, content: '# ' + name }),
  }
}

test('getDshSkill reads a trusted workspace source and hashes the file', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-csmm-src-'))
  fs.mkdirSync(root, { recursive: true })
  const file = path.join(root, 'SKILL.md')
  const raw = '---\nname: ws-file\n---\n\n# 正文\n'
  fs.writeFileSync(file, raw, 'utf8')
  const { service, workspaceRoot } = makeService(false, { registry: oneSkillRegistry('ws-file', 'project-dsh', file) })
  fs.mkdirSync(workspaceRoot, { recursive: true })
  service.dispatch({ type: 'trust.set', workspaceId: wsId, trusted: true, expectedRevision: 0 })
  const trusted = await service.getDshSkill('ws-file', { kind: 'workspace', id: wsId })
  assert.equal(trusted.errors.length, 0)
  assert.equal(trusted.skill?.content, '# ws-file')
  assert.equal(trusted.skill?.raw, raw)
  assert.equal(trusted.skill?.sha256, sha(raw))
  assert.equal(trusted.skill?.origin, 'workspace')
})

test('getDshSkill does not read a source outside a trusted workspace', async () => {
  const { service } = makeService(false, { registry: oneSkillRegistry('global-one', 'user-dsh', '/skills/global-one/SKILL.md') })
  const view = service as unknown as { readSkillFile: (file: string) => Promise<unknown> }
  let reads = 0
  view.readSkillFile = async () => {
    reads++
    throw new Error('must not read')
  }

  const detail = await service.getDshSkill('global-one', { kind: 'workspace', id: wsId })
  assert.equal(reads, 0)
  assert.equal(detail.restricted, true)
  assert.equal(detail.skill?.raw, undefined)
  assert.equal(detail.skill?.sha256, sha('# global-one'))
  assert.deepEqual(detail.errors, [])
})

test('getDshSkill falls back to the content hash when a source is unreadable', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-csmm-bad-'))
  const big = path.join(root, 'big.md')
  fs.writeFileSync(big, 'x'.repeat(800001), 'utf8')
  const raw = path.join(root, 'raw.md')
  fs.writeFileSync(raw, Buffer.from([0xff]))
  const registry: SkillRegistryLike = {
    list: async () => [],
    get: async (name) => ({
      name,
      description: name,
      source: 'user-dsh',
      provider: 'test',
      path: name === 'big' ? big : raw,
      invocation: { modelInvocable: true, userInvocable: true },
      content: '#' + name,
    }),
  }
  const { service } = makeService(false, { registry })

  const oversized = await service.getDshSkill('big')
  assert.equal(oversized.skill?.raw, undefined)
  assert.match(oversized.errors.join('\n'), /超过 800000 字节/)

  const invalid = await service.getDshSkill('invalid')
  assert.equal(invalid.skill?.raw, undefined)
  assert.match(invalid.errors.join('\n'), /UTF-8/)
})

test('normalizeSkill recalculates bytes and keeps a trimmed whenToUse', () => {
  const { service } = makeService()
  const rev = service.dispatch(saveGroup(0)).revision
  const saved = service.dispatch({
    type: 'skill.save',
    scope: { kind: 'global' },
    skill: {
      name: 'A B',
      label: 'ab',
      scope: 'global',
      bytes: 1,
      model: false,
      user: false,
      desc: '',
      text: '技能',
      whenToUse: '  when needed  ',
    },
    expectedRevision: rev,
  })
  const skill = saved.bootstrap.skills.find((s) => s.name === 'a-b')
  assert.equal(skill?.bytes, 6)
  assert.equal(skill?.whenToUse, 'when needed')
  assert.equal(skill?.model, false)
})

test('skill.save rejects text over 800000 bytes without writing', () => {
  const { service } = makeService()
  const rev = service.dispatch(saveGroup(0)).revision
  assert.throws(
    () => service.dispatch({
      type: 'skill.save',
      scope: { kind: 'global' },
      skill: {
        name: 'huge',
        label: 'Huge',
        scope: 'global',
        bytes: 800001,
        model: true,
        user: false,
        desc: '',
        text: 'x'.repeat(800001),
      },
      expectedRevision: rev,
    }),
    (err: unknown) => err instanceof ServiceError && err.code === 'E_SKILL_TOO_LARGE',
  )
  const snapshot = service.snapshot({ kind: 'global' })
  assert.equal(snapshot.revision, rev)
  assert.equal(snapshot.bootstrap.skills.length, 0)
})

test('skill.copy rejects an oversized stored source without writing the target', () => {
  const { service, global } = makeService(true)
  let rev = service.dispatch(saveGroup(0)).revision
  rev = service.dispatch({ type: 'trust.set', workspaceId: wsId, trusted: true, expectedRevision: rev }).revision
  const doc = loadStore(global)
  doc.skills.push({
    name: 'huge',
    label: 'Huge',
    scope: 'global',
    bytes: 800001,
    model: true,
    user: false,
    desc: '',
    text: 'x'.repeat(800001),
  })
  const seeded = saveStore(global, doc, rev)
  assert.throws(
    () => service.dispatch({
      type: 'skill.copy',
      from: { kind: 'global' },
      to: { kind: 'workspace', id: wsId },
      names: ['huge'],
      expectedRevision: seeded.revision,
    }),
    (err: unknown) => err instanceof ServiceError && err.code === 'E_SKILL_TOO_LARGE',
  )
  const snapshot = service.snapshot({ kind: 'workspace', id: wsId })
  assert.equal(snapshot.revision, seeded.revision)
  assert.equal(snapshot.bootstrap.skills.filter((skill) => skill.scope === 'workspace').length, 0)
})

test('resolveEditableSource rejects read-only, escaping and non-SKILL paths', async () => {
  const { global, workspace, workspaceRoot } = makeService()
  fs.mkdirSync(workspaceRoot, { recursive: true })
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-csmm-out-'))
  const outsideFile = path.join(outside, 'SKILL.md')
  fs.writeFileSync(outsideFile, 'outside', 'utf8')
  const notes = path.join(workspaceRoot, 'notes.md')
  fs.writeFileSync(notes, 'notes', 'utf8')
  const good = path.join(workspaceRoot, '.dsh', 'skills', 'good', 'SKILL.md')
  fs.mkdirSync(path.dirname(good), { recursive: true })
  fs.writeFileSync(good, '---\nname: good\n---\n\nBODY', 'utf8')
  const paths: Record<string, string> = { global: good, outside: outsideFile, notes, good }
  const registry: SkillRegistryLike = {
    list: async () => [],
    get: async (name) => ({
      name,
      description: name,
      source: name === 'global' ? 'user-dsh' : 'project-dsh',
      provider: 'test',
      path: paths[name],
      invocation: { modelInvocable: true, userInvocable: true },
      content: '#' + name,
    }),
  }
  const scoped = new CsmmService({
    global,
    workspace,
    workspaces: [{ id: wsId, title: 'repo', path: workspaceRoot, trusted: true }],
    workspaceRoot,
    registry,
  })
  const api = scoped as unknown as {
    resolveEditableSource(name: string, scope: { kind: 'workspace'; id: string }): Promise<{
      path: string
      raw: string
      buffer: Buffer
      sha256: string
      mode: number
      bytes: number
    }>
  }
  scoped.dispatch({ type: 'trust.set', workspaceId: wsId, trusted: true, expectedRevision: 0 })
  const scope = { kind: 'workspace' as const, id: wsId }
  await assert.rejects(() => api.resolveEditableSource('global', scope), (e: unknown) => e instanceof ServiceError && e.code === 'E_SOURCE_READONLY')
  await assert.rejects(() => api.resolveEditableSource('outside', scope), (e: unknown) => e instanceof ServiceError && e.code === 'E_PATH_ESCAPE')
  await assert.rejects(() => api.resolveEditableSource('notes', scope), (e: unknown) => e instanceof ServiceError && e.code === 'E_SOURCE_MISSING')
  const target = await api.resolveEditableSource('good', scope)
  assert.equal(target.path, good)
  assert.equal(target.raw, '---\nname: good\n---\n\nBODY')
  assert.equal(target.buffer.toString('utf8'), target.raw)
  assert.equal(target.sha256, sha(target.raw))
  assert.equal(target.bytes, Buffer.byteLength(target.raw, 'utf8'))

  const untrusted = makeService(false, { registry })
  const untrustedApi = untrusted.service as unknown as {
    resolveEditableSource(name: string, scope: { kind: 'workspace'; id: string }): Promise<unknown>
  }
  await assert.rejects(
    () => untrustedApi.resolveEditableSource('good', scope),
    (e: unknown) => e instanceof ServiceError && e.code === 'E_WORKSPACE_UNTRUSTED',
  )
})

function saveFixture(initial = '---\nname: edit\n---\n\nOLD', skillName = 'edit') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-csmm-save-'))
  const file = path.join(root, '.dsh', 'skills', skillName, 'SKILL.md')
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, initial, 'utf8')
  const registry: SkillRegistryLike = {
    list: async () => [],
    get: async (name) => name === skillName
      ? {
          name: skillName,
          description: skillName,
          source: 'project-dsh',
          provider: 'test',
          path: file,
          invocation: { modelInvocable: true, userInvocable: true },
          content: 'OLD',
        }
      : undefined,
  }
  const workspace = { id: wsId, paths: scopePaths(path.join(root, '.dsh', wsId)) }
  const service = new CsmmService({
    global: scopePaths(path.join(root, 'global')),
    workspace,
    workspaces: [{ id: wsId, title: 'repo', path: root, trusted: true }],
    workspaceRoot: root,
    registry,
  })
  service.dispatch({ type: 'trust.set', workspaceId: wsId, trusted: true, expectedRevision: 0 })
  return { root, file, workspace, service, initial, skillName }
}

function backupPrefix(name: string): string {
  const cleaned = name.replace(/[^A-Za-z0-9._-]/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'skill'
  return cleaned + '-' + sha(name).slice(0, 8) + '-'
}

test('saveDshSkillSource backs up each save and keeps 20 for that skill only', async () => {
  const fixture = saveFixture()
  const backupDir = path.join(fixture.workspace.paths.root, 'skill-backups')
  fs.mkdirSync(backupDir, { recursive: true })
  const ownPrefix = backupPrefix('edit')
  const otherPrefix = backupPrefix('另一个')
  for (let i = 0; i < 3; i += 1) fs.writeFileSync(path.join(backupDir, otherPrefix + 'other-' + i + '.md'), 'other-' + i)

  let current = fixture.initial
  for (let i = 0; i < 21; i += 1) {
    const next = '---\nname: edit\n---\n\nV' + i
    const saved = await fixture.service.saveDshSkillSource(
      'edit',
      { kind: 'workspace', id: wsId },
      next,
      sha(current),
    )
    assert.equal(saved.sha256, sha(next))
    current = next
  }
  assert.equal(fs.readFileSync(fixture.file, 'utf8'), current)
  const names = fs.readdirSync(backupDir)
  assert.equal(names.filter((name) => name.startsWith(ownPrefix)).length, 20)
  assert.equal(names.filter((name) => name.startsWith(otherPrefix)).length, 3)
})

test('backup names keep Chinese skills apart when sanitize collapses to skill', async () => {
  const fixture = saveFixture(undefined, '编辑')
  const backupDir = path.join(fixture.workspace.paths.root, 'skill-backups')
  fs.mkdirSync(backupDir, { recursive: true })
  const ownPrefix = backupPrefix('编辑')
  const otherPrefix = backupPrefix('另一个')
  assert.match(ownPrefix, /^skill-/)
  assert.match(otherPrefix, /^skill-/)
  assert.notEqual(ownPrefix, otherPrefix)
  for (let i = 0; i < 25; i += 1) fs.writeFileSync(path.join(backupDir, ownPrefix + i + '.md'), 'own-' + i)
  for (let i = 0; i < 3; i += 1) fs.writeFileSync(path.join(backupDir, otherPrefix + i + '.md'), 'other-' + i)

  await fixture.service.saveDshSkillSource('编辑', { kind: 'workspace', id: wsId }, 'NEW', sha(fixture.initial))
  const names = fs.readdirSync(backupDir)
  assert.equal(names.filter((name) => name.startsWith(ownPrefix)).length, 20)
  assert.equal(names.filter((name) => name.startsWith(otherPrefix)).length, 3)
})

test('saveDshSkillSource rejects a stale expectedSha256 without writing', async () => {
  const fixture = saveFixture()
  await assert.rejects(
    () => fixture.service.saveDshSkillSource(
      'edit',
      { kind: 'workspace', id: wsId },
      'REPLACED',
      '0'.repeat(64),
    ),
    (e: unknown) => e instanceof ServiceError && e.code === 'E_SKILL_CONFLICT',
  )
  assert.equal(fs.readFileSync(fixture.file, 'utf8'), fixture.initial)
  assert.equal(fs.existsSync(path.join(fixture.workspace.paths.root, 'skill-backups')), false)
})

test('saveDshSkillSource is idempotent and validates payloads', async () => {
  const fixture = saveFixture()
  const expected = sha(fixture.initial)
  const same = await fixture.service.saveDshSkillSource('edit', { kind: 'workspace', id: wsId }, fixture.initial, expected)
  assert.equal(same.sha256, expected)
  assert.equal(fs.existsSync(path.join(fixture.workspace.paths.root, 'skill-backups')), false)

  await assert.rejects(
    () => fixture.service.saveDshSkillSource('edit', { kind: 'workspace', id: wsId }, fixture.initial, 'nope'),
    (e: unknown) => e instanceof ServiceError && e.code === 'E_PAYLOAD',
  )
  await assert.rejects(
    () => fixture.service.saveDshSkillSource('edit', { kind: 'workspace', id: wsId }, '   ', expected),
    (e: unknown) => e instanceof ServiceError && e.code === 'E_PAYLOAD',
  )
  await assert.rejects(
    () => fixture.service.saveDshSkillSource('edit', { kind: 'workspace', id: wsId }, 'x'.repeat(800001), expected),
    (e: unknown) => e instanceof ServiceError && e.code === 'E_SKILL_TOO_LARGE',
  )
  assert.equal(fs.readFileSync(fixture.file, 'utf8'), fixture.initial)
})

test('saveDshSkillSource holds the workspace file lock', async () => {
  const fixture = saveFixture()
  fs.mkdirSync(fixture.workspace.paths.root, { recursive: true })
  const lock = path.join(fixture.workspace.paths.root, 'skill-source.lock')
  fs.writeFileSync(lock, 'held')
  await assert.rejects(
    () => fixture.service.saveDshSkillSource('edit', { kind: 'workspace', id: wsId }, 'BLOCKED', sha(fixture.initial)),
    (e: unknown) => e instanceof ServiceError && e.code === 'E_LOCKED',
  )
  assert.equal(fs.readFileSync(fixture.file, 'utf8'), fixture.initial)
})

test('listDshSkillBackups lists only this skill with content hashes', async () => {
  const fixture = saveFixture()
  const next = '---\nname: edit\n---\n\nNEW'
  await fixture.service.saveDshSkillSource('edit', { kind: 'workspace', id: wsId }, next, sha(fixture.initial))
  const listed = await fixture.service.listDshSkillBackups('edit', { kind: 'workspace', id: wsId })
  assert.equal(listed.errors.length, 0)
  assert.equal(listed.backups.length, 1)
  const backup = listed.backups[0]
  assert.ok(backup.file.startsWith(backupPrefix('edit')))
  assert.ok(backup.file.endsWith('.md'))
  assert.equal(backup.bytes, Buffer.byteLength(fixture.initial, 'utf8'))
  assert.equal(backup.contentSha256Prefix, sha(fixture.initial).slice(0, 8))
  assert.ok(!Number.isNaN(Date.parse(backup.modifiedAt)))

  const other = await fixture.service.listDshSkillBackups('另一个', { kind: 'workspace', id: wsId })
  assert.deepEqual(other, { backups: [], errors: [] })
})

test('listDshSkillBackups folds non-file entries into errors', async () => {
  const fixture = saveFixture()
  await fixture.service.saveDshSkillSource('edit', { kind: 'workspace', id: wsId }, 'NEW', sha(fixture.initial))
  const backupDir = path.join(fixture.workspace.paths.root, 'skill-backups')
  fs.mkdirSync(path.join(backupDir, backupPrefix('edit') + 'dir.md'), { recursive: true })
  fs.symlinkSync(
    path.join(backupDir, backupPrefix('edit') + 'dir.md'),
    path.join(backupDir, backupPrefix('edit') + 'link.md'),
    'junction',
  )
  const listed = await fixture.service.listDshSkillBackups('edit', { kind: 'workspace', id: wsId })
  assert.equal(listed.backups.length, 1)
  assert.equal(listed.errors.length, 2)
  assert.ok(listed.errors.every((error) => /不是普通文件/.test(error)))
})

test('restoreDshSkillBackup restores bytes and backs up the replaced current file', async () => {
  const fixture = saveFixture()
  const next = '---\nname: edit\n---\n\nNEW'
  await fixture.service.saveDshSkillSource('edit', { kind: 'workspace', id: wsId }, next, sha(fixture.initial))
  const before = await fixture.service.listDshSkillBackups('edit', { kind: 'workspace', id: wsId })
  assert.equal(before.backups.length, 1)
  await new Promise((resolve) => setTimeout(resolve, 5))
  const restored = await fixture.service.restoreDshSkillBackup(
    'edit',
    { kind: 'workspace', id: wsId },
    before.backups[0].file,
    sha(next),
  )
  assert.equal(restored.text, fixture.initial)
  assert.equal(restored.sha256, sha(fixture.initial))
  assert.equal(restored.path, fixture.file)
  assert.equal(fs.readFileSync(fixture.file, 'utf8'), fixture.initial)
  const after = await fixture.service.listDshSkillBackups('edit', { kind: 'workspace', id: wsId })
  assert.equal(after.backups.length, 2)
  assert.equal(after.backups[0].contentSha256Prefix, sha(next).slice(0, 8))
})

test('restoreDshSkillBackup rejects stale CAS without writing or adding a backup', async () => {
  const fixture = saveFixture()
  const next = '---\nname: edit\n---\n\nNEW'
  await fixture.service.saveDshSkillSource('edit', { kind: 'workspace', id: wsId }, next, sha(fixture.initial))
  const before = await fixture.service.listDshSkillBackups('edit', { kind: 'workspace', id: wsId })
  await assert.rejects(
    () => fixture.service.restoreDshSkillBackup(
      'edit',
      { kind: 'workspace', id: wsId },
      before.backups[0].file,
      sha(fixture.initial),
    ),
    (e: unknown) => e instanceof ServiceError && e.code === 'E_SKILL_CONFLICT',
  )
  assert.equal(fs.readFileSync(fixture.file, 'utf8'), next)
  const after = await fixture.service.listDshSkillBackups('edit', { kind: 'workspace', id: wsId })
  assert.equal(after.backups.length, 1)
})

test('restoreDshSkillBackup rejects traversal, other skills and non-files', async () => {
  const fixture = saveFixture()
  const next = '---\nname: edit\n---\n\nNEW'
  await fixture.service.saveDshSkillSource('edit', { kind: 'workspace', id: wsId }, next, sha(fixture.initial))
  const scope = { kind: 'workspace' as const, id: wsId }
  const listed = await fixture.service.listDshSkillBackups('edit', scope)
  const backupDir = path.join(fixture.workspace.paths.root, 'skill-backups')
  const good = listed.backups[0].file
  for (const file of [
    '../' + good,
    path.join('sub', good),
    path.join(backupDir, good),
    backupPrefix('edit') + 'not-md.txt',
    backupPrefix('another') + 'x.md',
  ]) {
    await assert.rejects(
      () => fixture.service.restoreDshSkillBackup('edit', scope, file, sha(next)),
      (e: unknown) => e instanceof ServiceError && e.code === 'E_PAYLOAD',
      file,
    )
  }
  const dirName = backupPrefix('edit') + 'dir.md'
  fs.mkdirSync(path.join(backupDir, dirName), { recursive: true })
  await assert.rejects(
    () => fixture.service.restoreDshSkillBackup('edit', scope, dirName, sha(next)),
    (e: unknown) => e instanceof ServiceError && e.code === 'E_PATH_ESCAPE',
  )
  const linkName = backupPrefix('edit') + 'link.md'
  fs.symlinkSync(path.join(backupDir, dirName), path.join(backupDir, linkName), 'junction')
  await assert.rejects(
    () => fixture.service.restoreDshSkillBackup('edit', scope, linkName, sha(next)),
    (e: unknown) => e instanceof ServiceError && e.code === 'E_PATH_ESCAPE',
  )
  const missing = backupPrefix('edit') + 'missing.md'
  await assert.rejects(
    () => fixture.service.restoreDshSkillBackup('edit', scope, missing, sha(next)),
    (e: unknown) => e instanceof ServiceError && e.code === 'E_NOT_FOUND',
  )
  const big = backupPrefix('edit') + 'big.md'
  fs.writeFileSync(path.join(backupDir, big), 'x'.repeat(800001))
  await assert.rejects(
    () => fixture.service.restoreDshSkillBackup('edit', scope, big, sha(next)),
    (e: unknown) => e instanceof ServiceError && e.code === 'E_SKILL_TOO_LARGE',
  )
  assert.equal(fs.readFileSync(fixture.file, 'utf8'), next)
})

test('restoreDshSkillBackup holds the source lock and refuses untrusted workspaces', async () => {
  const fixture = saveFixture()
  const next = '---\nname: edit\n---\n\nNEW'
  await fixture.service.saveDshSkillSource('edit', { kind: 'workspace', id: wsId }, next, sha(fixture.initial))
  const scope = { kind: 'workspace' as const, id: wsId }
  const listed = await fixture.service.listDshSkillBackups('edit', scope)
  const lock = path.join(fixture.workspace.paths.root, 'skill-source.lock')
  fs.mkdirSync(fixture.workspace.paths.root, { recursive: true })
  fs.writeFileSync(lock, 'held')
  await assert.rejects(
    () => fixture.service.restoreDshSkillBackup('edit', scope, listed.backups[0].file, sha(next)),
    (e: unknown) => e instanceof ServiceError && e.code === 'E_LOCKED',
  )
  fs.unlinkSync(lock)
  assert.equal(fs.readFileSync(fixture.file, 'utf8'), next)

  fixture.service.dispatch({ type: 'trust.set', workspaceId: wsId, trusted: false, expectedRevision: 1 })
  await assert.rejects(
    () => fixture.service.listDshSkillBackups('edit', scope),
    (e: unknown) => e instanceof ServiceError && e.code === 'E_WORKSPACE_UNTRUSTED',
  )
})

test('listStoreLocks reports global and current workspace locks and rejects another workspace', () => {
  const { service, global, workspace } = makeService()
  fs.mkdirSync(path.dirname(global.lock), { recursive: true })
  fs.writeFileSync(global.lock, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }))
  fs.mkdirSync(path.dirname(workspace.paths.lock), { recursive: true })
  fs.writeFileSync(workspace.paths.lock, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }))

  const locks = service.listStoreLocks({ kind: 'workspace', id: wsId })
  assert.deepEqual(
    locks.map((lock) => ({ kind: lock.kind, id: lock.id, status: lock.status, removable: lock.removable })),
    [
      { kind: 'global', id: undefined, status: 'held', removable: false },
      { kind: 'workspace', id: wsId, status: 'held', removable: false },
    ],
  )
  assert.throws(
    () => service.listStoreLocks({ kind: 'workspace', id: 'ws-2' }),
    (error: unknown) => error instanceof ServiceError && error.code === 'E_PAYLOAD',
  )
  assert.throws(
    () => service.listStoreLocks({ kind: 'workspace' }),
    (error: unknown) => error instanceof ServiceError && error.code === 'E_PAYLOAD',
  )
  assert.equal(fs.existsSync(workspace.paths.lock), true)
})

test('clearStoreLock rejects a workspace lock without an id and leaves the file untouched', () => {
  const { service, workspace } = makeService()
  fs.mkdirSync(path.dirname(workspace.paths.lock), { recursive: true })
  fs.writeFileSync(workspace.paths.lock, 'not-json')
  const past = new Date(Date.now() - 60_000)
  fs.utimesSync(workspace.paths.lock, past, past)

  const locks = service.listStoreLocks({ kind: 'workspace', id: wsId })
  assert.equal(locks[1].removable, true)
  assert.throws(
    () => service.clearStoreLock('workspace', undefined, locks[1].fingerprint),
    (error: unknown) => error instanceof ServiceError && error.code === 'E_PAYLOAD',
  )
  assert.equal(fs.existsSync(workspace.paths.lock), true)
})

test('clearStoreLock clears only a matching stale lock and keeps live or unlisted ones', () => {
  const { service, global, workspace } = makeService()
  fs.mkdirSync(path.dirname(global.lock), { recursive: true })
  fs.writeFileSync(global.lock, JSON.stringify({ pid: 'not-a-pid', at: new Date().toISOString() }))
  const past = new Date(Date.now() - 60_000)
  fs.utimesSync(global.lock, past, past)
  fs.mkdirSync(path.dirname(workspace.paths.lock), { recursive: true })
  fs.writeFileSync(workspace.paths.lock, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }))

  const locks = service.listStoreLocks({ kind: 'workspace', id: wsId })
  assert.equal(locks[0].status, 'corrupt')
  assert.equal(locks[0].removable, true)
  assert.equal(locks[1].status, 'held')
  assert.throws(
    () => service.clearStoreLock('workspace', wsId, locks[1].fingerprint),
    (error: unknown) => error instanceof StoreError && error.code === 'E_LOCKED',
  )
  assert.equal(fs.existsSync(workspace.paths.lock), true)
  assert.throws(
    () => service.clearStoreLock('workspace', 'ws-2', locks[0].fingerprint),
    (error: unknown) => error instanceof ServiceError && error.code === 'E_PAYLOAD',
  )
  assert.deepEqual(service.clearStoreLock('global', undefined, locks[0].fingerprint), { cleared: true })
  assert.equal(fs.existsSync(global.lock), false)
})

function twoWorkspaceService(targetTrusted: boolean) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-csmm-svc-'))
  const global = scopePaths(path.join(root, 'global'))
  const currentRoot = path.join(root, 'repo')
  const otherRoot = path.join(root, 'other')
  const current = { id: wsId, paths: scopePaths(path.join(root, 'ws', wsId)) }
  const service = new CsmmService({
    global,
    workspace: current,
    workspaces: [
      { id: wsId, title: 'repo', path: currentRoot, trusted: true },
      { id: 'ws-2', title: 'other', path: otherRoot, trusted: targetTrusted },
    ],
    workspaceRoot: currentRoot,
    sections,
  })
  const otherPaths = scopePaths(path.join(otherRoot, '.dsh', 'ws-2'))
  return { service, global, current, otherPaths, root }
}

function globalSkill(): SkillRecord {
  return { name: 'alpha', label: 'Alpha', scope: 'global', bytes: 5, model: true, user: false, desc: 'a', text: 'alpha' }
}

test('skill.copy into another workspace writes its own store and keeps the revision chain', () => {
  const { service, global, current, otherPaths } = twoWorkspaceService(true)
  let rev = service.dispatch({ type: 'trust.set', workspaceId: wsId, trusted: true, expectedRevision: 0 }).revision
  rev = service.dispatch({ type: 'trust.set', workspaceId: 'ws-2', trusted: true, expectedRevision: rev }).revision
  rev = service.dispatch({
    type: 'skill.save',
    scope: { kind: 'global' },
    skill: globalSkill(),
    expectedRevision: rev,
  }).revision

  const snapshot = service.dispatch({
    type: 'skill.copy',
    from: { kind: 'global' },
    to: { kind: 'workspace', id: 'ws-2' },
    names: ['alpha'],
    expectedRevision: rev,
  })
  // 当前作用域快照与 revision 不变：客户端可以继续用同一条 expectedRevision 链。
  assert.equal(snapshot.revision, rev)
  assert.equal(loadStore(global).skills.filter((s) => s.scope === 'workspace').length, 0)
  assert.equal(loadStore(current.paths).skills.length, 0)
  const target = loadStore(otherPaths)
  assert.deepEqual(
    target.skills.map((s) => ({ name: s.name, scope: s.scope, wsId: s.wsId })),
    [{ name: 'alpha', scope: 'workspace', wsId: 'ws-2' }],
  )

  const next = service.dispatch({
    type: 'prompt.toggle',
    scope: { kind: 'global' },
    name: 'tool:grep',
    disabled: true,
    expectedRevision: snapshot.revision,
  })
  assert.equal(next.revision, rev + 1)
})

test('skill.copy into another untrusted or unknown workspace is rejected with zero writes', () => {
  const { service, global, current, otherPaths, root } = twoWorkspaceService(false)
  let rev = service.dispatch({ type: 'trust.set', workspaceId: wsId, trusted: true, expectedRevision: 0 }).revision
  rev = service.dispatch({
    type: 'skill.save',
    scope: { kind: 'global' },
    skill: globalSkill(),
    expectedRevision: rev,
  }).revision

  assert.throws(
    () => service.dispatch({
      type: 'skill.copy',
      from: { kind: 'global' },
      to: { kind: 'workspace', id: 'ws-2' },
      names: ['alpha'],
      expectedRevision: rev,
    }),
    (e: unknown) => e instanceof ServiceError && e.code === 'E_TRUST',
  )
  assert.equal(fs.existsSync(otherPaths.store), false)
  assert.equal(loadStore(current.paths).skills.length, 0)
  assert.equal(loadStore(global).skills.filter((s) => s.scope === 'workspace').length, 0)

  assert.throws(
    () => service.dispatch({
      type: 'skill.copy',
      from: { kind: 'global' },
      to: { kind: 'workspace', id: 'ws-404' },
      names: ['alpha'],
      expectedRevision: rev,
    }),
    (e: unknown) => e instanceof ServiceError && e.code === 'E_APPLY',
  )
  assert.equal(fs.existsSync(scopePaths(path.join(root, 'other', '.dsh', 'ws-404')).store), false)
})

test('snapshot reports host mcp servers without reading them from the plugin store', () => {
  const host: HostMcpServer[] = [
    { name: 'cocos', configured: true, state: 'connected' },
    { name: 'legacy', configured: false, state: 'failed', error: 'boom' },
  ]
  const { service } = makeService(false, { dshMcpServers: () => host })
  const snapshot = service.snapshot({ kind: 'global' })
  assert.deepEqual(snapshot.bootstrap.dshMcpServers, host)
  assert.deepEqual(snapshot.bootstrap.servers, [])
})

test('snapshot reports no host mcp servers when the host service is absent', () => {
  const { service } = makeService()
  assert.deepEqual(service.snapshot({ kind: 'global' }).bootstrap.dshMcpServers, [])
})
