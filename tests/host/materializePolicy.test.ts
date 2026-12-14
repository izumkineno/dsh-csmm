import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import {
  registerAgentSkills,
  type AgentLike,
  type SkillCatalogLike,
  type SkillRegistrationLike,
  type SkillsLike,
} from '../../src/host/materialize'
import { apply } from '../../src/host/index'
import { globalPaths, workspacePaths } from '../../src/host/paths'
import { emptyStore, saveStore } from '../../src/host/store'
import type { SkillPolicyRecord } from '../../src/shared/types'

const workspace = { id: 'w1', trusted: true }

class FakeSkills implements SkillsLike {
  readonly registered: SkillRegistrationLike[] = []
  readonly disposed: string[] = []
  catalog: SkillCatalogLike[] = []
  failList = false
  /** 模拟同一层 first-wins：register 被静默忽略，目录保持原件。 */
  sameLayer = false
  listCalls = 0
  listOptions?: { cwd?: string; scope?: unknown }
  /** 按调用序号（1 起）脚本化返回；Error 表示该次读取失败。 */
  listResults: Array<SkillCatalogLike[] | Error> = []

  register(skill: SkillRegistrationLike): () => void {
    this.registered.push(skill)
    if (!this.sameLayer) {
      this.catalog = this.catalog.filter((entry) => entry.name !== skill.name)
      this.catalog.push({
        name: skill.name,
        ...(skill.source ? { source: skill.source } : {}),
        ...(skill.provider ? { provider: skill.provider } : {}),
        ...(skill.invocation ? { invocation: skill.invocation } : {}),
      })
    }
    return () => {
      this.disposed.push(skill.name)
    }
  }

  async list(options?: { cwd?: string; scope?: unknown }): Promise<SkillCatalogLike[]> {
    this.listCalls += 1
    this.listOptions = options
    const planned = this.listResults[this.listCalls - 1]
    if (planned instanceof Error) throw planned
    if (planned) return planned
    if (this.failList) throw new Error('catalog unavailable')
    return this.catalog
  }
}

function fixture(
  policy: SkillPolicyRecord[],
  source: string,
): { agent: AgentLike; skills: FakeSkills; home: string; cwd: string } {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-csmm-materialize-home-'))
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-csmm-materialize-repo-'))
  const globalDoc = emptyStore()
  globalDoc.workspaces.push(workspace)
  saveStore(globalPaths(home), globalDoc)
  const workspaceDoc = emptyStore()
  workspaceDoc.skillPolicy.push(...policy)
  saveStore(workspacePaths(cwd, workspace.id), workspaceDoc)
  const skills = new FakeSkills()
  skills.catalog = [{ name: 'alpha', source, provider: 'test' }]
  return { agent: withSkills({ id: 'a1', session: { cwd } }, skills), skills, home, cwd }
}

function withSkills(agent: AgentLike, skills: SkillsLike): AgentLike {
  return {
    ...agent,
    ctx: {
      ...agent.ctx,
      inject: (_deps, callback) => {
        callback({ skills })
        const fiber = Promise.resolve() as Promise<void> & { dispose?: () => void }
        fiber.dispose = () => undefined
        return fiber
      },
    },
  }
}

const options = (fixture: { home: string; cwd: string }) => ({
  home: fixture.home,
  cwd: fixture.cwd,
  workspaceRegistry: { resolveByPath: async () => ({ id: workspace.id }) },
})

/** 等宿主日志落进 stderr 捕获数组；stderr 可能混入非 JSON 行，跳过即可。 */
async function capturedLog(lines: string[], event: string): Promise<Record<string, unknown>> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    for (const line of lines) {
      try {
        const record = JSON.parse(line) as Record<string, unknown>
        if (record['event'] === event) return record
      } catch {
        // 非 JSON 行不是 logger 输出
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error(`log event not captured: ${event}`)
}

test('an off policy registers a non-invocable shadow for the same skill', async () => {
  const fixtureData = fixture(
    [
      {
        name: 'alpha',
        source: 'user-dsh',
        scope: { kind: 'workspace', id: workspace.id },
        cwd: 'placeholder',
        state: 'off',
      },
    ],
    'user-dsh',
  )
  // The policy cwd must match the agent cwd; the fixture path is known only after creation.
  const workspaceDoc = emptyStore()
  workspaceDoc.skillPolicy.push({
    name: 'alpha',
    source: 'user-dsh',
    scope: { kind: 'workspace', id: workspace.id },
    cwd: fixtureData.cwd,
    state: 'off',
  })
  saveStore(workspacePaths(fixtureData.cwd, workspace.id), workspaceDoc)
  await registerAgentSkills(fixtureData.agent, options(fixtureData))
  assert.equal(fixtureData.skills.registered.length, 1)
  assert.deepEqual(fixtureData.skills.listOptions, {
    cwd: fixtureData.cwd,
    scope: fixtureData.agent,
  })
  const shadow = fixtureData.skills.registered[0]!
  assert.equal(shadow.name, 'alpha')
  assert.equal(shadow.source, 'dsh-csmm:off')
  assert.deepEqual(shadow.invocation, { modelInvocable: false, userInvocable: false })
})

test('an off policy shadows a runtime skill registered in the global layer', async () => {
  const fixtureData = fixture([], 'runtime')
  const workspaceDoc = emptyStore()
  workspaceDoc.skillPolicy.push({
    name: 'alpha',
    source: 'runtime',
    scope: { kind: 'workspace', id: workspace.id },
    cwd: fixtureData.cwd,
    state: 'off',
  })
  saveStore(workspacePaths(fixtureData.cwd, workspace.id), workspaceDoc)
  await registerAgentSkills(fixtureData.agent, options(fixtureData))
  assert.equal(fixtureData.skills.registered.length, 1)
  assert.equal(fixtureData.skills.registered[0]!.source, 'dsh-csmm:off')
  // 第一次读目录找原件，第二次回读确认影子确实胜出。
  assert.equal(fixtureData.skills.listCalls, 2)
  assert.deepEqual(fixtureData.skills.disposed, [])
})

test('a shadow swallowed by same-layer first-wins is rolled back', async () => {
  const fixtureData = fixture([], 'runtime')
  const workspaceDoc = emptyStore()
  workspaceDoc.skillPolicy.push({
    name: 'alpha',
    source: 'runtime',
    scope: { kind: 'workspace', id: workspace.id },
    cwd: fixtureData.cwd,
    state: 'off',
  })
  saveStore(workspacePaths(fixtureData.cwd, workspace.id), workspaceDoc)
  fixtureData.skills.sameLayer = true
  const release = await registerAgentSkills(fixtureData.agent, options(fixtureData))
  assert.equal(release, undefined)
  assert.deepEqual(fixtureData.skills.disposed, ['alpha'])
})

test('project and dsh-csmm skills are never shadowed', async () => {
  const project = fixture(
    [
      {
        name: 'alpha',
        source: 'project-dsh',
        scope: { kind: 'workspace', id: workspace.id },
        state: 'off',
      },
    ],
    'project-dsh',
  )
  await registerAgentSkills(project.agent, options(project))
  assert.equal(project.skills.registered.length, 0)

  const runtime = fixture(
    [
      {
        name: 'alpha',
        source: 'dsh-csmm',
        scope: { kind: 'workspace', id: workspace.id },
        state: 'off',
      },
    ],
    'dsh-csmm',
  )
  await registerAgentSkills(runtime.agent, options(runtime))
  assert.equal(runtime.skills.registered.length, 0)
})

test('without a catalog or when listing fails, no shadow is registered', async () => {
  const fixtureData = fixture(
    [
      {
        name: 'alpha',
        source: 'user-dsh',
        scope: { kind: 'workspace', id: workspace.id },
        state: 'off',
      },
    ],
    'user-dsh',
  )
  fixtureData.skills.failList = true
  await registerAgentSkills(fixtureData.agent, options(fixtureData))
  assert.equal(fixtureData.skills.registered.length, 0)

  const noList: SkillsLike = { register: () => () => undefined }
  await registerAgentSkills(
    withSkills({ session: { cwd: fixtureData.cwd } }, noList),
    options(fixtureData),
  )
})

test('a failed shadow read-back is reported visibly instead of staying silent', async () => {
  const fixtureData = fixture([], 'runtime')
  const workspaceDoc = emptyStore()
  workspaceDoc.skillPolicy.push({
    name: 'alpha',
    source: 'runtime',
    scope: { kind: 'workspace', id: workspace.id },
    cwd: fixtureData.cwd,
    state: 'off',
  })
  saveStore(workspacePaths(fixtureData.cwd, workspace.id), workspaceDoc)
  fixtureData.skills.listResults = [
    [{ name: 'alpha', source: 'runtime', provider: 'test' }],
    new Error('read-back down'),
  ]
  const warnings: string[] = []
  await registerAgentSkills(fixtureData.agent, {
    ...options(fixtureData),
    onSkillShadowUnverified: (message) => warnings.push(message),
  })
  // 影子注册保留（停用仍可能生效），但“未验证”必须可见，不能静默。
  assert.equal(fixtureData.skills.registered.length, 1)
  assert.equal(warnings.length, 1)
  assert.match(warnings[0]!, /W_PARTIAL/)
  assert.match(warnings[0]!, /回读目录失败/)
  assert.match(warnings[0]!, /read-back down/)
})

test('an empty shadow read-back is reported as unverified', async () => {
  const fixtureData = fixture([], 'runtime')
  const workspaceDoc = emptyStore()
  workspaceDoc.skillPolicy.push({
    name: 'alpha',
    source: 'runtime',
    scope: { kind: 'workspace', id: workspace.id },
    cwd: fixtureData.cwd,
    state: 'off',
  })
  saveStore(workspacePaths(fixtureData.cwd, workspace.id), workspaceDoc)
  fixtureData.skills.listResults = [[{ name: 'alpha', source: 'runtime', provider: 'test' }], []]
  const warnings: string[] = []
  await registerAgentSkills(fixtureData.agent, {
    ...options(fixtureData),
    onSkillShadowUnverified: (message) => warnings.push(message),
  })
  assert.equal(fixtureData.skills.registered.length, 1)
  assert.equal(warnings.length, 1)
  assert.match(warnings[0]!, /回读目录为空/)
})

test('a failed catalog read before shadowing is reported visibly', async () => {
  const fixtureData = fixture([], 'runtime')
  const workspaceDoc = emptyStore()
  workspaceDoc.skillPolicy.push({
    name: 'alpha',
    source: 'runtime',
    scope: { kind: 'workspace', id: workspace.id },
    cwd: fixtureData.cwd,
    state: 'off',
  })
  saveStore(workspacePaths(fixtureData.cwd, workspace.id), workspaceDoc)
  fixtureData.skills.failList = true
  const warnings: string[] = []
  await registerAgentSkills(fixtureData.agent, {
    ...options(fixtureData),
    onSkillShadowUnverified: (message) => warnings.push(message),
  })
  assert.equal(fixtureData.skills.registered.length, 0)
  assert.equal(warnings.length, 1)
  assert.match(warnings[0]!, /读取 DSH 技能目录失败/)
  assert.match(warnings[0]!, /catalog unavailable/)
})

test('the production host assembly reports an unverified shadow without an injected callback', async () => {
  const fixtureData = fixture([], 'runtime')
  const workspaceDoc = emptyStore()
  workspaceDoc.skillPolicy.push({
    name: 'alpha',
    source: 'runtime',
    scope: { kind: 'workspace', id: workspace.id },
    cwd: fixtureData.cwd,
    state: 'off',
  })
  saveStore(workspacePaths(fixtureData.cwd, workspace.id), workspaceDoc)
  fixtureData.skills.listResults = [
    [{ name: 'alpha', source: 'runtime', provider: 'test' }],
    new Error('read-back down'),
  ]

  // 只提供真实宿主的最小子集；不注入 onSkillShadowUnverified，走 src/host/index.ts 的生产装配。
  const listeners = new Map<string, (payload: { agent: AgentLike }) => unknown>()
  const services: Record<string, unknown> = {
    webServer: { register: () => undefined },
    workspaceRegistry: {
      resolveByPath: async () => ({ id: workspace.id }),
      list: async () => [{ id: workspace.id, path: fixtureData.cwd, title: 'w1' }],
    },
    sessions: { get: () => ({ header: { cwd: fixtureData.cwd } }) },
  }
  const ctx = {
    get: (name: string) => services[name],
    on: (event: string, listener: (payload: { agent: AgentLike }) => unknown) => {
      listeners.set(event, listener)
      return () => undefined
    },
  }

  const previousHome = process.env.DSH_HOME
  const originalWrite = process.stderr.write
  const logged: string[] = []
  process.env.DSH_HOME = fixtureData.home
  process.stderr.write = ((chunk: string | Uint8Array) => {
    logged.push(String(chunk))
    return true
  }) as typeof process.stderr.write
  try {
    apply(ctx)
    const listener = listeners.get('agent/created')
    assert.ok(listener, 'production assembly must listen for agent/created')
    await listener!({ agent: fixtureData.agent })
    // 回调由 index.ts 提供；trigger 只有真实接线才写入，materialize 的兜底日志没有该字段。
    const record = await capturedLog(logged, 'agent.skill_shadow_unverified')
    assert.equal(record['level'], 'warn')
    assert.equal(record['service'], 'dsh-csmm-host')
    const message = String(record['message'])
    assert.match(message, /W_PARTIAL/)
    assert.match(message, /回读目录失败/)
    assert.match(message, /read-back down/)
    assert.deepEqual(record['context'], { trigger: 'agent/created' })
  } finally {
    process.stderr.write = originalWrite
    if (previousHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previousHome
  }
})
