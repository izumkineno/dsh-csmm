import test from 'node:test'
import assert from 'node:assert/strict'
import type {
  AppState,
  Bootstrap,
  CopyStrings,
  Group,
  HostPort,
  PolicySaveResult,
  Scope,
  Skill,
  SkillCatalogResult,
  SkillPolicyEntry,
} from '../../../src/UI/contracts'
import type { ActionContext, SyncOptions, SyncResult } from '../../../src/UI/viewmodel/action-context'
import { createLibraryActions } from '../../../src/UI/viewmodel/actions/library'
import { createNavigationActions, type PolicyWriter } from '../../../src/UI/viewmodel/actions/navigation'
import { applyBootstrap, applySkillCatalog, cloneState, makeInitialState, prunePolicyDrafts } from '../../../src/UI/viewmodel/state'
import { scopeKey, selectors } from '../../../src/UI/model/selectors'
import type { PolicyDraft } from '../../../src/UI/model/skillPolicyDraft'

const GLOBAL: Scope = { kind: 'global', id: null }
const WORKSPACE: Scope = { kind: 'workspace', id: 'ws-1' }
const GLOBAL_KEY = scopeKey(GLOBAL)

const WORKSPACES: Bootstrap['workspaces'] = [
  { id: 'ws-1', title: 'repo', path: 'E:/repo', trusted: true, current: true },
]

const EMPTY: Bootstrap = {
  workspaces: WORKSPACES,
  sections: [],
  skills: [],
  servers: [],
  groups: [],
  customs: [],
  activeGroup: {},
  disabledPrompts: [],
  copy: {} as CopyStrings,
}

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

function makeState(opts: { groups?: Group[]; skills?: Skill[]; activeGroup?: Record<string, string> } = {}): AppState {
  const state = makeInitialState({
    ...EMPTY,
    groups: opts.groups ?? [group()],
    skills: opts.skills ?? [skill()],
    activeGroup: opts.activeGroup ?? {},
  })
  state.scope = { ...GLOBAL }
  state.active = { kind: 'group', id: opts.activeGroup?.[GLOBAL_KEY] || null }
  return state
}

interface HarnessOptions {
  readonly syncMany?: (commands: Record<string, unknown>[], opts?: SyncOptions) => Promise<SyncResult>
  readonly savePolicies?: (entries: SkillPolicyEntry[], groupKey?: string) => Promise<PolicySaveResult>
  readonly load?: (scope: Scope) => Promise<Bootstrap>
}

function harness(initial: AppState, options: HarnessOptions = {}) {
  let state = initial
  const commands: Record<string, unknown>[] = []
  const syncOptions: Array<SyncOptions | undefined> = []
  const policyCalls: Array<{ entries: SkillPolicyEntry[]; groupKey?: string }> = []
  const loadCalls: Scope[] = []
  const mutate = (fn: (s: AppState) => void) => {
    const next = cloneState(state)
    fn(next)
    state = next
  }
  const toast = (message: string) => mutate((s) => { s.toasts.push({ id: s.toasts.length + 1, msg: message }) })
  const host: HostPort = {
    bootstrap: () => ({ ...EMPTY }),
    testConnection: async () => ({ status: 'connected', tools: [], message: '', toast: '' }),
    load: async (scope) => {
      loadCalls.push({ ...scope })
      return options.load ? options.load(scope) : { ...EMPTY }
    },
  }
  const ctx: ActionContext & PolicyWriter = {
    getState: () => state,
    mutate,
    host,
    sync: (command) => { commands.push(command) },
    syncMany: async (list, opts) => {
      commands.push(...list)
      syncOptions.push(opts)
      if (options.syncMany) return options.syncMany(list, opts)
      return { applied: list.length, failed: [], scopeChanged: false }
    },
    savePolicies: async (entries, groupKey) => {
      policyCalls.push({ entries, ...(groupKey ? { groupKey } : {}) })
      if (options.savePolicies) return options.savePolicies(entries, groupKey)
      return { saved: entries, error: null }
    },
    pushToast: (s, message, label, fn) => {
      const id = s.toasts.length + 1
      s.toasts.push({ id, msg: message, undoLabel: label, undo: fn })
      return id
    },
    toast,
  }
  const actions = {
    ...createLibraryActions(ctx),
    ...createNavigationActions(ctx),
  }
  return {
    actions,
    get state() { return state },
    commands,
    syncOptions,
    policyCalls,
    loadCalls,
    messages: () => state.toasts.map((item) => item.msg),
    patch: (fn: (s: AppState) => void) => mutate(fn),
  }
}

const POLICY: SkillPolicyEntry = { name: 'alpha', source: 'oh-my-dsh', state: 'on' }
const POLICY_KEY = POLICY.source + '\u0000' + POLICY.name


test('applyBootstrap keeps a loaded body only for the same identity and byte size', () => {
  const state = makeState({ skills: [skill({ text: 'BODY' })] })
  state.skillText.alpha = { status: 'idle' }
  assert.equal(applyBootstrap(state, { ...EMPTY, skills: [skill({ text: undefined, tokens: 2 })] }).skills[0].text, 'BODY')
  assert.deepEqual(applyBootstrap(state, { ...EMPTY, skills: [skill({ text: undefined, tokens: 2 })] }).skillText.alpha, { status: 'idle' })
  const changed = applyBootstrap(state, { ...EMPTY, skills: [skill({ text: undefined, bytes: 99, tokens: 2 })] })
  assert.equal(changed.skills[0].text, undefined)
  assert.equal(changed.skillText.alpha, undefined)
  const moved = applyBootstrap(state, { ...EMPTY, skills: [skill({ text: undefined, scope: 'workspace', wsId: 'ws-1' })] })
  assert.equal(moved.skills[0].text, undefined)
})

test('AppState 初始化、深拷贝与刷新都保留分组草稿', () => {
  const state = makeState()
  assert.deepEqual(state.groupNameDrafts, {})
  assert.deepEqual(state.groupPolicyDrafts, {})
  const key = selectors.draftId(state.groups[0])
  state.groupNameDrafts[key] = '草稿名'
  state.groupPolicyDrafts[key] = { [POLICY_KEY]: POLICY }
  const clone = cloneState(state)
  clone.groupNameDrafts[key] = '改克隆'
  clone.groupPolicyDrafts[key][POLICY_KEY].state = 'off'
  assert.equal(state.groupNameDrafts[key], '草稿名')
  assert.equal(state.groupPolicyDrafts[key][POLICY_KEY].state, 'on')
  const refreshed = applyBootstrap(state, { ...EMPTY, groups: state.groups })
  assert.equal(refreshed.groupNameDrafts[key], '草稿名')
  assert.equal(refreshed.groupPolicyDrafts[key][POLICY_KEY].state, 'on')
})

test('setGroupNameDraft / setGroupPolicyDraft 按 draftId 保存，revertGroup 同时清两份草稿', () => {
  const h = harness(makeState())
  const g = h.state.groups[0]
  const key = selectors.draftId(g)
  h.actions.setGroupNameDraft(g, '未保存名')
  h.actions.setGroupPolicyDraft(g, { [POLICY_KEY]: POLICY } as PolicyDraft)
  assert.equal(h.state.groupNameDrafts[key], '未保存名')
  assert.equal(h.state.groupPolicyDrafts[key][POLICY_KEY].state, 'on')
  h.actions.revertGroup(g)
  assert.equal(h.state.groupNameDrafts[key], undefined)
  assert.equal(h.state.groupPolicyDrafts[key], undefined)
})

test('saveGroup 成功后才清名称草稿；失败保留草稿且不显示成功', async () => {
  const h = harness(makeState())
  const g = h.state.groups[0]
  const key = selectors.draftId(g)
  h.actions.setGroupNameDraft(g, '新名')
  assert.equal(await h.actions.saveGroup(g, '新名'), true)
  assert.equal(h.state.groupNameDrafts[key], undefined)
  assert.ok(h.messages().includes('配置集已保存'))

  const failing = harness(makeState(), {
    syncMany: async () => ({
      applied: 0,
      failed: [{ index: 0, command: 'group.save', error: 'disk full' }],
      scopeChanged: false,
    }),
  })
  const fg = failing.state.groups[0]
  const fkey = selectors.draftId(fg)
  failing.actions.setGroupNameDraft(fg, '没保存')
  assert.equal(await failing.actions.saveGroup(fg, '没保存'), false)
  assert.equal(failing.state.groupNameDrafts[fkey], '没保存')
  assert.ok(failing.messages().some((m) => m.includes('保存配置集失败：disk full')))
  assert.ok(!failing.messages().includes('配置集已保存'))
})

test('hasUnsavedSkillEdits 只认真正偏离已落盘记录的草稿', () => {
  const state = makeState()
  assert.equal(selectors.hasUnsavedSkillEdits(state), false)
  state.skillDrafts.alpha = { label: 'Alpha', desc: 'desc', text: 'BODY', model: true, user: true }
  assert.equal(selectors.hasUnsavedSkillEdits(state), false)
  state.skillDrafts.alpha.text = 'CHANGED'
  assert.equal(selectors.hasUnsavedSkillEdits(state), true)
  state.skillDrafts.unknown = { label: 'X', desc: '', text: 'x', model: false, user: false }
  state.skillDrafts.alpha.text = 'BODY'
  assert.equal(selectors.hasUnsavedSkillEdits(state), false)
})

test('hasUnsavedSourceEdit 比较源文本，缺少详情时视为未保存', () => {
  const state = makeState()
  assert.equal(selectors.hasUnsavedSourceEdit(state), false)
  state.dshDoc = {
    status: 'ready',
    name: 'alpha',
    detail: { name: 'alpha', raw: 'ORIGINAL' } as never,
  }
  state.sourceState = { status: 'ready', name: 'alpha', raw: 'ORIGINAL' }
  assert.equal(selectors.hasUnsavedSourceEdit(state), false)
  state.sourceState = { status: 'ready', name: 'alpha', raw: 'EDITED' }
  assert.equal(selectors.hasUnsavedSourceEdit(state), true)
  state.dshDoc = { status: 'idle' }
  assert.equal(selectors.hasUnsavedSourceEdit(state), true)
})

test('目录刷新只替换 catalog，不覆盖 dshDoc 与 sourceState 的未保存文本', () => {
  const state = makeState()
  state.dshDoc = { status: 'ready', name: 'alpha', detail: { name: 'alpha', raw: 'RAW' } as never }
  state.sourceState = { status: 'ready', name: 'alpha', raw: 'DIRTY' }
  state.catalog = { status: 'loading' }
  const catalog: SkillCatalogResult = { skills: [], errors: [] }
  const next = applySkillCatalog(state, catalog)
  assert.equal(next.catalog.status, 'ready')
  assert.equal(next.sourceState.raw, 'DIRTY')
  assert.equal((next.dshDoc as { detail: { raw: string } }).detail.raw, 'RAW')
})

test('prunePolicyDrafts 只删除确认落盘的条目', () => {
  const state = makeState()
  const key = selectors.draftId(state.groups[0])
  state.groupPolicyDrafts[key] = {
    [POLICY_KEY]: POLICY,
    'other\u0000beta': { name: 'beta', source: 'other', state: 'off' },
  }
  prunePolicyDrafts(state, key, [{ ...POLICY }])
  assert.equal(state.groupPolicyDrafts[key][POLICY_KEY], undefined)
  assert.equal(state.groupPolicyDrafts[key]['other\u0000beta'].state, 'off')
})

test('setScope 遇到未保存技能草稿先拦截，点「放弃并切换」后才切作用域', async () => {
  const h = harness(makeState(), {
    load: async () => ({ ...EMPTY, groups: [group({ name: '加载后' })] }),
  })
  h.patch((s) => { s.skillDrafts.alpha = { label: 'Alpha', desc: 'desc', text: 'DIRTY', model: true, user: true } })
  h.actions.setScope(WORKSPACE)
  assert.deepEqual(h.state.scope, GLOBAL)
  assert.equal(h.loadCalls.length, 0)
  assert.ok(h.state.skillDrafts.alpha)
  const toast = h.state.toasts.find((item) => item.undoLabel === '放弃并切换')
  assert.ok(toast, 'missing discard toast')
  await toast!.undo!()
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(h.state.scope, WORKSPACE)
  assert.deepEqual(h.state.skillDrafts, {})
  assert.equal(h.loadCalls.length, 1)
  assert.equal(h.state.groups[0].name, '加载后')
})

test('setScope 遇到未保存源文件编辑同样拦截', async () => {
  const h = harness(makeState())
  h.patch((s) => {
    s.dshDoc = { status: 'ready', name: 'alpha', detail: { name: 'alpha', raw: 'A' } as never }
    s.sourceState = { status: 'ready', name: 'alpha', raw: 'B' }
  })
  h.actions.setScope(WORKSPACE)
  assert.deepEqual(h.state.scope, GLOBAL)
  assert.equal(h.state.sourceState.raw, 'B')
  assert.ok(h.state.toasts.some((item) => item.undoLabel === '放弃并切换'))
})

test('setScope 没有未保存编辑时直接切换', () => {
  const h = harness(makeState())
  h.actions.setScope(WORKSPACE)
  assert.deepEqual(h.state.scope, WORKSPACE)
  assert.equal(h.loadCalls.length, 1)
  assert.equal(h.state.toasts.length, 0)
})

test('保存并设为生效：group 与策略都成功后切生效并清两份草稿', async () => {
  const h = harness(makeState())
  const g = h.state.groups[0]
  const key = selectors.draftId(g)
  h.actions.setGroupNameDraft(g, '新名')
  h.actions.setGroupPolicyDraft(g, { [POLICY_KEY]: POLICY } as PolicyDraft)
  assert.equal(await h.actions.setEffectiveGroup(g.id, { name: '新名' }, [POLICY]), true)
  assert.equal(h.state.activeGroup[GLOBAL_KEY], g.id)
  assert.equal(h.state.groupNameDrafts[key], undefined)
  assert.equal(h.state.groupPolicyDrafts[key], undefined)
  assert.deepEqual(h.commands.map((command) => command.type), ['group.save', 'group.activate'])
  assert.equal(h.policyCalls.length, 1)
  assert.equal(h.policyCalls[0].entries[0].name, 'alpha')
})

test('保存并设为生效：策略失败时不切生效且保留草稿', async () => {
  const h = harness(makeState(), {
    savePolicies: async () => ({ saved: [], error: 'policy denied' }),
  })
  const g = h.state.groups[0]
  const key = selectors.draftId(g)
  h.actions.setGroupNameDraft(g, '新名')
  h.actions.setGroupPolicyDraft(g, { [POLICY_KEY]: POLICY } as PolicyDraft)
  assert.equal(await h.actions.setEffectiveGroup(g.id, { name: '新名' }, [POLICY]), false)
  assert.equal(h.state.activeGroup[GLOBAL_KEY], undefined)
  assert.equal(h.state.groupNameDrafts[key], '新名')
  assert.equal(h.state.groupPolicyDrafts[key][POLICY_KEY].state, 'on')
  assert.ok(!h.commands.some((command) => command.type === 'group.activate'))
  assert.ok(h.messages().some((m) => m.includes('保存并设为生效失败：技能策略未保存（policy denied）')))
})
