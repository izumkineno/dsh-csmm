import test from 'node:test'
import assert from 'node:assert/strict'
import type {
  AppState,
  Bootstrap,
  CopyStrings,
  CustomPrompt,
  Group,
  HostPort,
  McpServer,
  Scope,
  Skill,
  ToastItem,
} from '../../../src/UI/contracts'
import type { ActionContext, SyncOptions, SyncResult } from '../../../src/UI/viewmodel/action-context'
import { createLibraryActions } from '../../../src/UI/viewmodel/actions/library'
import { createNavigationActions } from '../../../src/UI/viewmodel/actions/navigation'
import { createResourceActions } from '../../../src/UI/viewmodel/actions/resources'
import { createToastActions } from '../../../src/UI/viewmodel/actions/toasts'
import { cloneState, makeInitialState } from '../../../src/UI/viewmodel/state'
import { scopeKey, selectors } from '../../../src/UI/model/selectors'

const GLOBAL: Scope = { kind: 'global', id: null }
const KEY = scopeKey(GLOBAL)

const WORKSPACES: Bootstrap['workspaces'] = [
  { id: 'ws-1', title: 'repo', path: 'E:/repo', trusted: true, current: true },
]

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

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

function custom(overrides: Partial<CustomPrompt> = {}): CustomPrompt {
  return { id: 'c1', title: '自定义一', scope: { ...GLOBAL }, text: 'TEXT', ...overrides }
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

function mcp(overrides: Partial<McpServer> = {}): McpServer {
  return {
    name: 'srv',
    label: 'Srv',
    scope: 'global',
    status: 'disconnected',
    transport: 'stdio',
    tokens: 0,
    auth: 'none',
    tools: [],
    instructions: '',
    command: 'run',
    ...overrides,
  }
}

interface StateOptions {
  groups?: Group[]
  customs?: CustomPrompt[]
  skills?: Skill[]
  servers?: McpServer[]
  activeGroup?: Record<string, string>
  modal?: AppState['modal']
}

function makeState(opts: StateOptions = {}): AppState {
  const bootstrap: Bootstrap = {
    workspaces: WORKSPACES,
    sections: [],
    skills: opts.skills ?? [],
    servers: opts.servers ?? [],
    groups: opts.groups ?? [group()],
    customs: opts.customs ?? [custom()],
    activeGroup: opts.activeGroup ?? {},
    disabledPrompts: [],
    copy: {} as CopyStrings,
  }
  const state = makeInitialState(bootstrap)
  state.scope = { ...GLOBAL }
  // 主机加载后 active 由 activeGroup 派生；makeInitialState 的默认值只是占位。
  state.active = { kind: 'group', id: opts.activeGroup?.[KEY] || null }
  if (opts.modal !== undefined) state.modal = opts.modal
  return state
}

interface HarnessOptions {
  /** 返回错误字符串即表示该命令写失败（不落盘）。 */
  readonly failWhen?: (command: Record<string, unknown>) => string | null
}

function harness(initial: AppState, options: HarnessOptions = {}) {
  let state = initial
  const commands: Record<string, unknown>[] = []
  const syncOptions: Array<SyncOptions | undefined> = []
  const server = {
    skills: copy(initial.skills),
    servers: copy(initial.servers),
    groups: copy(initial.groups),
    customs: copy(initial.customs),
    activeGroup: { ...initial.activeGroup },
  }
  const scopeOf = (command: Record<string, unknown>): Scope => command.scope as Scope
  const same = (a: string, b: string): boolean => a === b
  const apply = (command: Record<string, unknown>): void => {
    const type = String(command.type)
    if (type === 'skill.delete') {
      const scope = scopeOf(command)
      server.skills = server.skills.filter((s) => !(s.name === command.name && same(s.scope, scope.kind)))
      return
    }
    if (type === 'skill.save') {
      const next = copy(command.skill as Skill)
      const idx = server.skills.findIndex((s) => s.name === next.name && same(s.scope, next.scope) && s.wsId === next.wsId)
      if (idx >= 0) server.skills[idx] = next
      else server.skills.push(next)
      return
    }
    if (type === 'mcp.delete') {
      const scope = scopeOf(command)
      server.servers = server.servers.filter((s) => !(s.name === command.name && same(s.scope, scope.kind)))
      return
    }
    if (type === 'mcp.save') {
      const next = copy(command.server as McpServer)
      const idx = server.servers.findIndex((s) => s.name === next.name && same(s.scope, next.scope) && s.wsId === next.wsId)
      if (idx >= 0) server.servers[idx] = next
      else server.servers.push(next)
      return
    }
    if (type === 'group.delete') {
      server.groups = server.groups.filter((g) => g.id !== command.id)
      const key = scopeKey(scopeOf(command))
      if (server.activeGroup[key] === command.id) delete server.activeGroup[key]
      return
    }
    if (type === 'group.save') {
      const next = copy(command.group as Group)
      const idx = server.groups.findIndex((g) => g.id === next.id)
      if (idx >= 0) server.groups[idx] = next
      else server.groups.push(next)
      return
    }
    if (type === 'group.activate') {
      const next = copy(command.group as Group)
      const idx = server.groups.findIndex((g) => g.id === next.id)
      if (idx >= 0) server.groups[idx] = next
      else server.groups.push(next)
      server.activeGroup[scopeKey(scopeOf(command))] = next.id
      return
    }
    if (type === 'group.effective') {
      server.activeGroup[scopeKey(scopeOf(command))] = String(command.groupId)
      return
    }
    if (type === 'group.none') {
      server.activeGroup[scopeKey(scopeOf(command))] = ''
      return
    }
    if (type === 'group.inherit') {
      delete server.activeGroup[scopeKey(scopeOf(command))]
      return
    }
    if (type === 'custom.delete') {
      server.customs = server.customs.filter((c) => c.id !== command.id)
      return
    }
    if (type === 'custom.save') {
      const next = copy(command.custom as CustomPrompt)
      const idx = server.customs.findIndex((c) => c.id === next.id)
      if (idx >= 0) server.customs[idx] = next
      else server.customs.push(next)
      return
    }
    throw new Error('unexpected command ' + type)
  }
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
  const syncMany = async (list: Record<string, unknown>[], opts?: SyncOptions): Promise<SyncResult> => {
    commands.push(...list)
    syncOptions.push(opts)
    const failed: SyncResult['failed'] = []
    for (let index = 0; index < list.length; index += 1) {
      const error = options.failWhen?.(list[index]) ?? null
      if (error) {
        failed.push({ index, command: JSON.stringify(list[index]), error })
        if (!opts?.continueOnError) break
        continue
      }
      apply(list[index])
    }
    // 模拟 commit 末尾的 host.load：把服务器真值回灌到 UI 状态。
    mutate((s) => {
      s.skills = copy(server.skills)
      s.servers = copy(server.servers)
      s.groups = copy(server.groups)
      s.customs = copy(server.customs)
      s.activeGroup = { ...server.activeGroup }
      const active = s.activeGroup[KEY]
      s.active = active ? { kind: 'group', id: active } : { kind: 'group', id: null }
    })
    return { applied: list.length - failed.length, failed, scopeChanged: false }
  }
  const ctx: ActionContext = {
    getState: () => state,
    mutate,
    host,
    sync: (command) => { commands.push(command) },
    syncMany,
    savePolicies: async (entries) => ({ saved: entries, error: null }),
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
    ...createResourceActions(ctx),
    ...createToastActions(ctx),
  }
  return {
    actions,
    get state() { return state },
    commands,
    syncOptions,
    messages: () => state.toasts.map((item) => item.msg),
    undoToast: (): ToastItem | undefined => state.toasts.find((item) => item.undoLabel === '撤销'),
    patch: (fn: (s: AppState) => void) => mutate(fn),
  }
}

test('删除技能：落盘失败时保留条目、无成功提示', async () => {
  const h = harness(makeState({
    skills: [skill()],
    groups: [group({ items: [{ kind: 'skill', name: 'alpha' }] })],
  }), { failWhen: (command) => command.type === 'skill.delete' ? 'E_REVISION: revision conflict' : null })
  await h.actions.deleteSkill('alpha')
  assert.equal(h.state.skills.length, 1)
  assert.ok(h.state.groups[0].items.some((item) => item.kind === 'skill' && item.name === 'alpha'))
  const messages = h.messages()
  assert.ok(!messages.some((m) => m.includes('已删除')))
  assert.ok(messages.some((m) => m.includes('删除技能失败') && m.includes('E_REVISION')))
})

test('删除技能：成功后才移除并移除组引用；撤销发 skill.save + group.save 且刷新后恢复', async () => {
  const h = harness(makeState({
    skills: [skill()],
    groups: [group({ items: [{ kind: 'skill', name: 'alpha' }, { kind: 'section', name: 's1' }] })],
  }))
  await h.actions.deleteSkill('alpha')
  assert.equal(h.state.skills.length, 0)
  assert.ok(!h.state.groups[0].items.some((item) => item.name === 'alpha'))
  assert.deepEqual(h.commands.map((command) => command.type), ['skill.delete', 'group.save'])
  const toast = h.undoToast()
  assert.ok(toast)
  await h.actions.runToastUndo(toast)
  assert.deepEqual(h.commands.map((command) => command.type), ['skill.delete', 'group.save', 'skill.save', 'group.save'])
  assert.equal(h.state.skills.length, 1)
  assert.ok(h.state.groups[0].items.some((item) => item.kind === 'skill' && item.name === 'alpha'))
  assert.equal(h.undoToast(), undefined)
})

test('删除 MCP：有密钥时明确告知不可撤销，不发 mcp.save', async () => {
  const h = harness(makeState({
    servers: [mcp({ envKeys: ['TOKEN'], headerKeys: ['Authorization'] })],
    groups: [group({ items: [{ kind: 'mcp', name: 'srv' }, { kind: 'section', name: 's1' }] })],
  }))
  await h.actions.deleteMcp('srv')
  assert.equal(h.state.servers.length, 0)
  const toast = h.state.toasts.find((item) => item.msg.includes('已删除 srv'))
  assert.ok(toast)
  assert.equal(toast.undo, undefined)
  assert.equal(toast.undoLabel, undefined)
  assert.ok(toast.msg.includes('密钥') && toast.msg.includes('无法撤销'))
})

test('删除 MCP：无密钥时撤销发 mcp.save 并恢复条目与组引用', async () => {
  const h = harness(makeState({
    servers: [mcp({ envKeys: [] })],
    groups: [group({ items: [{ kind: 'mcp', name: 'srv' }, { kind: 'section', name: 's1' }] })],
  }))
  await h.actions.deleteMcp('srv')
  assert.equal(h.state.servers.length, 0)
  const toast = h.undoToast()
  assert.ok(toast)
  await h.actions.runToastUndo(toast)
  assert.deepEqual(h.commands.map((command) => command.type), ['mcp.delete', 'group.save', 'mcp.save', 'group.save'])
  assert.equal(h.state.servers.length, 1)
  assert.ok(h.state.groups[0].items.some((item) => item.kind === 'mcp' && item.name === 'srv'))
})

test('删除配置集：失败时保留、成功才移除；撤销恢复组与原生效指针', async () => {
  const failing = harness(makeState({
    groups: [group({ id: 'g1' }), group({ id: 'g2', name: '组二' })],
    activeGroup: { [KEY]: 'g1' },
  }), { failWhen: (command) => command.type === 'group.delete' ? 'E_REVISION: revision conflict' : null })
  await failing.actions.deleteItem(failing.state.groups[0], 'group')
  assert.equal(failing.state.groups.length, 2)
  assert.ok(!failing.messages().some((m) => m.includes('已删除配置集')))
  assert.ok(failing.messages().some((m) => m.includes('删除配置集失败')))

  const h = harness(makeState({
    groups: [group({ id: 'g1' }), group({ id: 'g2', name: '组二' })],
    activeGroup: { [KEY]: 'g1' },
  }))
  await h.actions.deleteItem(h.state.groups[0], 'group')
  assert.equal(h.state.groups.length, 1)
  assert.equal(h.state.activeGroup[KEY], undefined)
  assert.deepEqual(h.commands.map((command) => command.type), ['group.delete'])
  const toast = h.undoToast()
  assert.ok(toast)
  await h.actions.runToastUndo(toast)
  assert.deepEqual(h.commands.map((command) => command.type), ['group.delete', 'group.save', 'group.effective'])
  assert.equal(h.state.groups.length, 2)
  assert.equal(h.state.activeGroup[KEY], 'g1')
  assert.deepEqual(h.state.active, { kind: 'group', id: 'g1' })
})

test('删除自定义提示词：撤销发 custom.save 并恢复条目与选中', async () => {
  const h = harness(makeState({ customs: [custom()] }))
  h.patch((s) => { s.selected.prompt = { kind: 'custom', id: 'c1' } })
  await h.actions.deleteItem(h.state.customs[0], 'custom')
  assert.equal(h.state.customs.length, 0)
  const toast = h.undoToast()
  assert.ok(toast)
  await h.actions.runToastUndo(toast)
  assert.deepEqual(h.commands.map((command) => command.type), ['custom.delete', 'custom.save'])
  assert.equal(h.state.customs.length, 1)
  assert.deepEqual(h.state.selected.prompt, { kind: 'custom', id: 'c1' })
})

test('激活撤销按原状态发 group.inherit / group.none / group.effective', async () => {
  const inherit = harness(makeState({ groups: [group({ id: 'g1' }), group({ id: 'g0', name: '组零' })] }))
  const prevInherit = { ...inherit.state.active }
  assert.equal(await inherit.actions.setEffectiveGroup('g1'), true)
  const undoInherit = inherit.undoToast()
  assert.ok(undoInherit)
  await inherit.actions.runToastUndo(undoInherit)
  assert.ok(inherit.commands.some((command) => command.type === 'group.inherit'))
  assert.equal(KEY in inherit.state.activeGroup, false)
  assert.deepEqual(inherit.state.active, prevInherit)
  assert.equal(inherit.undoToast(), undefined)

  const none = harness(makeState({
    groups: [group({ id: 'g1' }), group({ id: 'g0', name: '组零' })],
    activeGroup: { [KEY]: '' },
  }))
  assert.equal(await none.actions.setEffectiveGroup('g1'), true)
  const undoNone = none.undoToast()
  assert.ok(undoNone)
  await none.actions.runToastUndo(undoNone)
  assert.ok(none.commands.some((command) => command.type === 'group.none'))
  assert.equal(none.state.activeGroup[KEY], '')

  const effective = harness(makeState({
    groups: [group({ id: 'g1' }), group({ id: 'g0', name: '组零' })],
    activeGroup: { [KEY]: 'g0' },
  }))
  assert.equal(await effective.actions.setEffectiveGroup('g1'), true)
  const undoEffective = effective.undoToast()
  assert.ok(undoEffective)
  await effective.actions.runToastUndo(undoEffective)
  const restore = effective.commands.find((command) => command.type === 'group.effective')
  assert.ok(restore)
  assert.equal(restore.groupId, 'g0')
  assert.equal(effective.state.activeGroup[KEY], 'g0')
  assert.deepEqual(effective.state.active, { kind: 'group', id: 'g0' })
})

test('撤销落盘失败时保留撤销 toast 并显示失败原因', async () => {
  const h = harness(makeState({
    skills: [skill()],
  }), { failWhen: (command) => command.type === 'skill.save' ? 'E_REVISION: revision conflict' : null })
  await h.actions.deleteSkill('alpha')
  const toast = h.undoToast()
  assert.ok(toast)
  await h.actions.runToastUndo(toast)
  assert.equal(h.undoToast(), toast)
  assert.ok(h.messages().some((m) => m.includes('撤销失败') && m.includes('E_REVISION')))
})
