import test from 'node:test'
import assert from 'node:assert/strict'
import type {
  AppState,
  Bootstrap,
  CopyStrings,
  CustomPrompt,
  Group,
  HostPort,
  PolicySaveResult,
  Scope,
  Skill,
  SkillPolicyEntry,
} from '../../../src/UI/contracts'
import type { ActionContext, SyncOptions, SyncResult } from '../../../src/UI/viewmodel/action-context'
import { createLibraryActions } from '../../../src/UI/viewmodel/actions/library'
import { createModalActions } from '../../../src/UI/viewmodel/actions/modals'
import { createNavigationActions, type PolicyWriter } from '../../../src/UI/viewmodel/actions/navigation'
import { cloneState, makeInitialState } from '../../../src/UI/viewmodel/state'
import { scopeKey, selectors } from '../../../src/UI/model/selectors'

const GLOBAL: Scope = { kind: 'global', id: null }

const WORKSPACES: Bootstrap['workspaces'] = [
  { id: 'ws-1', title: 'repo', path: 'E:/repo', trusted: true, current: true },
  { id: 'ws-2', title: 'other', path: 'E:/other', trusted: true },
]

function group(overrides: Partial<Group> = {}): Group {
  return {
    id: 'g1',
    name: '组一',
    scope: { ...GLOBAL },
    enabled: true,
    items: [{ kind: 'section', name: 's1' }, { kind: 'tool', name: 't1' }],
    ...overrides,
  }
}

function custom(): CustomPrompt {
  return { id: 'c1', title: '自定义一', scope: { ...GLOBAL }, text: 'TEXT' }
}

function skill(overrides: Partial<Skill> = {}): Skill {
  return {
    name: 'alpha',
    label: 'Alpha',
    scope: 'global',
    bytes: 10,
    model: true,
    user: true,
    desc: 'desc',
    text: 'BODY',
    enabled: true,
    ...overrides,
  }
}

function makeState(opts: {
  groups?: Group[]
  customs?: CustomPrompt[]
  skills?: Skill[]
  workspaces?: Bootstrap['workspaces']
  modal?: AppState['modal']
} = {}): AppState {
  const bootstrap: Bootstrap = {
    workspaces: opts.workspaces ?? WORKSPACES,
    sections: [],
    skills: opts.skills ?? [],
    servers: [],
    groups: opts.groups ?? [group()],
    customs: opts.customs ?? [custom()],
    activeGroup: {},
    disabledPrompts: [],
    copy: {} as CopyStrings,
  }
  const state = makeInitialState(bootstrap)
  state.scope = { ...GLOBAL }
  if (opts.modal !== undefined) state.modal = opts.modal
  return state
}

interface HarnessOptions {
  readonly syncMany?: (commands: Record<string, unknown>[], opts?: SyncOptions) => Promise<SyncResult>
  readonly savePolicies?: (entries: SkillPolicyEntry[]) => Promise<PolicySaveResult>
}

function harness(initial: AppState, options: HarnessOptions = {}) {
  let state = initial
  const events: string[] = []
  const commands: Record<string, unknown>[] = []
  const syncOptions: Array<SyncOptions | undefined> = []
  const policyCalls: SkillPolicyEntry[][] = []
  const mutate = (fn: (s: AppState) => void) => {
    const next = cloneState(state)
    fn(next)
    state = next
  }
  const toast = (message: string) => mutate((s) => {
    s.toasts.push({ id: s.toasts.length + 1, msg: message })
  })
  const host: HostPort = {
    bootstrap: () => ({
      workspaces: WORKSPACES,
      sections: [],
      skills: [],
      servers: [],
      groups: [],
      customs: [],
      activeGroup: {},
      disabledPrompts: [],
      copy: {} as CopyStrings,
    }),
    testConnection: async () => ({ status: 'connected', tools: [], message: '', toast: '' }),
  }
  const ctx: ActionContext & PolicyWriter = {
    getState: () => state,
    mutate,
    host,
    sync: (command) => {
      events.push('cmd:' + String(command.type))
      commands.push(command)
    },
    syncMany: async (list, opts) => {
      list.forEach((command) => events.push('cmd:' + String(command.type)))
      commands.push(...list)
      syncOptions.push(opts)
      if (options.syncMany) return options.syncMany(list, opts)
      return { applied: list.length, failed: [], scopeChanged: false }
    },
    savePolicies: async (entries) => {
      policyCalls.push(entries)
      events.push('policy')
      if (options.savePolicies) return options.savePolicies(entries)
      return { saved: entries, error: null }
    },
    pushToast: (s, message, label) => {
      const id = s.toasts.length + 1
      s.toasts.push({ id, msg: message, undoLabel: label })
      return id
    },
    toast,
  }
  const actions = {
    ...createLibraryActions(ctx),
    ...createNavigationActions(ctx),
    ...createModalActions(ctx),
  }
  return {
    actions,
    get state() { return state },
    events,
    commands,
    syncOptions,
    policyCalls,
    messages: () => state.toasts.map((item) => item.msg),
    patch: (fn: (s: AppState) => void) => mutate(fn),
  }
}

const POLICY: SkillPolicyEntry = { name: 'alpha', source: 'oh-my-dsh', state: 'on' }

test('saveGroup 落盘成功后才改内存并提示已保存', async () => {
  const h = harness(makeState())
  const g = h.state.groups[0]
  const key = selectors.draftId(g)
  h.patch((s) => { s.drafts[key] = [{ kind: 'section', name: 's1' }] })
  const ok = await h.actions.saveGroup(g, '新名')
  assert.equal(ok, true)
  assert.deepEqual(h.commands.map((command) => command.type), ['group.save'])
  assert.equal(h.state.groups[0].name, '新名')
  assert.equal(h.state.drafts[key], undefined)
  assert.ok(h.messages().includes('配置集已保存'))
})

test('saveGroup 落盘失败时保留草稿且不显示成功', async () => {
  const h = harness(makeState(), {
    syncMany: async () => ({
      applied: 0,
      failed: [{ index: 0, command: 'group.save', error: 'E_REVISION: revision conflict' }],
      scopeChanged: false,
    }),
  })
  const g = h.state.groups[0]
  const key = selectors.draftId(g)
  h.patch((s) => { s.drafts[key] = [{ kind: 'section', name: 's1' }] })
  const ok = await h.actions.saveGroup(g, '新名')
  assert.equal(ok, false)
  assert.equal(h.state.groups[0].name, '组一')
  assert.deepEqual(h.state.drafts[key], [{ kind: 'section', name: 's1' }])
  const messages = h.messages()
  assert.ok(!messages.includes('配置集已保存'))
  assert.ok(messages.some((m) => m.includes('保存配置集失败') && m.includes('E_REVISION')))
})

test('saveCustom 落盘失败时保留草稿且不显示成功，成功后才清草稿', async () => {
  const failing = harness(makeState(), {
    syncMany: async () => ({
      applied: 0,
      failed: [{ index: 0, command: 'custom.save', error: 'E_REVISION: revision conflict' }],
      scopeChanged: false,
    }),
  })
  const c = failing.state.customs[0]
  failing.patch((s) => { s.drafts['custom:' + c.id] = { name: '新名', text: '新正文' } })
  const ok = await failing.actions.saveCustom(c, '新名', '新正文')
  assert.equal(ok, false)
  assert.deepEqual(failing.state.drafts['custom:' + c.id], { name: '新名', text: '新正文' })
  assert.equal(failing.state.customs[0].title, '自定义一')
  assert.ok(!failing.messages().includes('已保存'))
  assert.ok(failing.messages().some((m) => m.includes('保存自定义提示词失败')))

  const ok2 = harness(makeState())
  const c2 = ok2.state.customs[0]
  ok2.patch((s) => { s.drafts['custom:' + c2.id] = { name: '新名', text: '新正文' } })
  assert.equal(await ok2.actions.saveCustom(c2, '新名', '新正文'), true)
  assert.equal(ok2.state.drafts['custom:' + c2.id], undefined)
  assert.equal(ok2.state.customs[0].title, '新名')
  assert.ok(ok2.messages().includes('已保存'))
})

test('保存并设为生效：group → policy → activate 全部成功后才切换', async () => {
  const h = harness(makeState())
  const g = h.state.groups[0]
  h.patch((s) => { s.drafts[selectors.draftId(g)] = [{ kind: 'section', name: 's1' }, { kind: 'tool', name: 't1' }] })
  const ok = await h.actions.setEffectiveGroup(g.id, undefined, [POLICY])
  assert.equal(ok, true)
  assert.deepEqual(h.events, ['cmd:group.save', 'policy', 'cmd:group.activate'])
  assert.equal(h.state.activeGroup[scopeKey(GLOBAL)], g.id)
  assert.deepEqual(h.policyCalls, [[POLICY]])
  assert.ok(h.messages().some((m) => m.includes('已保存并设为生效')))
})

test('保存并设为生效：策略失败不切换生效组，已保存的配置集保留', async () => {
  const h = harness(makeState(), {
    savePolicies: async () => ({ saved: [], error: 'E_REVISION: revision conflict' }),
  })
  const g = h.state.groups[0]
  const key = selectors.draftId(g)
  h.patch((s) => { s.drafts[key] = [{ kind: 'section', name: 's1' }, { kind: 'tool', name: 't1' }] })
  const ok = await h.actions.setEffectiveGroup(g.id, { name: '新名' }, [POLICY])
  assert.equal(ok, false)
  assert.deepEqual(h.commands.map((command) => command.type), ['group.save'])
  assert.equal(h.state.activeGroup[scopeKey(GLOBAL)], undefined)
  assert.equal(h.state.groups[0].name, '新名')
  assert.equal(h.state.drafts[key], undefined)
  const messages = h.messages()
  assert.ok(messages.some((m) => m.includes('技能策略未保存') && m.includes('E_REVISION')))
  assert.ok(!messages.some((m) => m.includes('已设为生效') || m.includes('已保存并设为生效')))
})

test('保存并设为生效：配置集保存失败时不再写策略也不切换', async () => {
  const h = harness(makeState(), {
    syncMany: async () => ({
      applied: 0,
      failed: [{ index: 0, command: 'group.save', error: 'E_REVISION: revision conflict' }],
      scopeChanged: false,
    }),
  })
  const g = h.state.groups[0]
  h.patch((s) => { s.drafts[selectors.draftId(g)] = [{ kind: 'section', name: 's1' }, { kind: 'tool', name: 't1' }] })
  const ok = await h.actions.setEffectiveGroup(g.id, { name: '新名' }, [POLICY])
  assert.equal(ok, false)
  assert.equal(h.policyCalls.length, 0)
  assert.deepEqual(h.commands.map((command) => command.type), ['group.save'])
  assert.equal(h.state.activeGroup[scopeKey(GLOBAL)], undefined)
  assert.ok(h.messages().some((m) => m.includes('配置集未保存')))
})

test('保存并设为生效：无草稿时只发 group.activate', async () => {
  const h = harness(makeState())
  const g = h.state.groups[0]
  const ok = await h.actions.setEffectiveGroup(g.id)
  assert.equal(ok, true)
  assert.deepEqual(h.events, ['cmd:group.activate'])
  assert.equal(h.state.activeGroup[scopeKey(GLOBAL)], g.id)
  assert.ok(h.messages().some((m) => m.includes('已设为生效')))
})

test('跨工作区复制：未信任目标被明确拒绝且零写入', async () => {
  const h = harness(makeState({
    skills: [skill()],
    workspaces: WORKSPACES.map((workspace) => workspace.id === 'ws-2' ? { ...workspace, trusted: false } : workspace),
    modal: { type: 'migrate', target: 'ws-2', checked: ['alpha'] },
  }))
  await h.actions.runMigrate()
  assert.equal(h.commands.length, 0)
  assert.ok(h.state.modal)
  assert.ok(h.messages().some((m) => m.includes('未信任') && m.includes('other')))
})

test('跨工作区复制：逐条发送 skill.copy 并逐条报告失败', async () => {
  const h = harness(makeState({
    skills: [skill({ name: 'alpha' }), skill({ name: 'beta' })],
    modal: { type: 'migrate', target: 'ws-2', checked: ['alpha', 'beta'] },
  }), {
    syncMany: async (list) => ({
      applied: list.length - 1,
      failed: [{ index: 1, command: 'skill.copy', error: 'E_TRUST: workspace is not trusted' }],
      scopeChanged: false,
    }),
  })
  await h.actions.runMigrate()
  assert.equal(h.commands.length, 2)
  assert.deepEqual(h.commands.map((command) => ({
    type: command.type,
    from: command.from,
    to: command.to,
    names: command.names,
  })), [
    { type: 'skill.copy', from: { kind: 'global', id: null }, to: { kind: 'workspace', id: 'ws-2' }, names: ['alpha'] },
    { type: 'skill.copy', from: { kind: 'global', id: null }, to: { kind: 'workspace', id: 'ws-2' }, names: ['beta'] },
  ])
  assert.equal(h.syncOptions[0]?.continueOnError, true)
  assert.equal(h.state.modal, null)
  const messages = h.messages()
  assert.ok(messages.some((m) => m.includes('已复制 1 项') && m.includes('other')))
  assert.ok(messages.some((m) => m.includes('失败 1 项') && m.includes('beta') && m.includes('E_TRUST')))
})

test('跨工作区复制：目标已有同名定义时跳过并说明', async () => {
  const h = harness(makeState({
    skills: [skill(), skill({ name: 'alpha', scope: 'workspace', wsId: 'ws-2' })],
    modal: { type: 'migrate', target: 'ws-2', checked: ['alpha'] },
  }))
  await h.actions.runMigrate()
  assert.equal(h.commands.length, 0)
  assert.equal(h.state.modal, null)
  assert.ok(h.messages().some((m) => m.includes('已有同名技能') && m.includes('alpha')))
})
