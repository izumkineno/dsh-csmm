import test from 'node:test'
import assert from 'node:assert/strict'
import type {
  AppState,
  Bootstrap,
  CopyStrings,
  DshSkill,
  DshSkillDetail,
  Group,
  HostPort,
  Scope,
  Skill,
} from '../../../src/UI/contracts'
import { HostError } from '../../../src/client/hostPort'
import { commitCommands } from '../../../src/UI/viewmodel/commit'
import { createResourceActions } from '../../../src/UI/viewmodel/actions/resources'
import { createNavigationActions } from '../../../src/UI/viewmodel/actions/navigation'
import { createModalActions } from '../../../src/UI/viewmodel/actions/modals'
import type { ActionContext, SyncResult } from '../../../src/UI/viewmodel/action-context'
import { cloneState, makeInitialState } from '../../../src/UI/viewmodel/state'
import { selectors, skillStorageLocation, tokenEstimate } from '../../../src/UI/model/selectors'

const GLOBAL: Scope = { kind: 'global', id: null }
const WORKSPACE: Scope = { kind: 'workspace', id: 'ws-1' }
const HASH_OLD = 'a'.repeat(64)
const HASH_NEW = 'b'.repeat(64)

const globalSkill = (overrides: Partial<Skill> = {}): Skill => ({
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
})

const workspaceGroup = (): Group => ({
  id: 'g1',
  name: '本地组',
  scope: WORKSPACE,
  enabled: true,
  items: [],
})

const globalGroup = (): Group => ({
  id: 'gg',
  name: '全局组',
  scope: GLOBAL,
  enabled: true,
  items: [],
})

function makeState(scope: Scope, skills: Skill[] = [], groups: Group[] = [], activeGroup: Record<string, string> = {}): AppState {
  const bootstrap: Bootstrap = {
    workspaces: [{ id: 'ws-1', title: 'repo', path: 'E:/repo', trusted: true, current: true }],
    sections: [],
    skills,
    servers: [],
    groups,
    customs: [],
    activeGroup,
    disabledPrompts: [],
    copy: {} as CopyStrings,
  }
  const state = makeInitialState(bootstrap)
  state.scope = { ...scope }
  return state
}

function dshGlobal(overrides: Partial<DshSkill> = {}): DshSkill {
  return {
    name: 'alpha',
    description: 'dsh alpha',
    source: 'oh-my-dsh',
    provider: 'oh-my-dsh',
    model: true,
    user: true,
    origin: 'global',
    rootPriority: 4,
    rootLabel: '用户 .dsh',
    canDisable: true,
    policy: 'on',
    policyFrom: 'default',
    disabled: false,
    ...overrides,
  }
}

function dshDetail(overrides: Partial<DshSkillDetail> = {}): DshSkillDetail {
  return { ...dshGlobal(), content: 'BODY', raw: '---\nname: alpha\n---\n\nBODY', sha256: HASH_OLD, ...overrides }
}

interface HarnessOptions {
  readonly syncMany?: (commands: Record<string, unknown>[], opts?: { continueOnError?: boolean }) => Promise<SyncResult>
  readonly getDshSkill?: (name: string, scope?: Scope) => Promise<{ skill?: DshSkillDetail; errors: string[] }>
  readonly saveDshSkillSource?: (name: string, text: string, expected: string, scope: Scope) => Promise<{ path: string; sha256: string }>
  readonly listDshSkillBackups?: (name: string, scope: Scope) => Promise<{ backups: Array<{ file: string; bytes: number; modifiedAt: string; contentSha256Prefix: string }>; errors: string[] }>
  readonly restoreDshSkillBackup?: (name: string, file: string, expected: string, scope: Scope) => Promise<{ path: string; sha256: string; text: string }>
  readonly getSkillTexts?: (names: string[], scope?: Scope) => Promise<{ texts: Record<string, string>; missing: string[] }>
}

function harness(initial: AppState, options: HarnessOptions = {}) {
  let state = initial
  const commands: Record<string, unknown>[] = []
  const syncOptions: Array<{ continueOnError?: boolean } | undefined> = []
  const host: HostPort = {
    bootstrap: () => ({
      workspaces: [{ id: 'ws-1', title: 'repo', path: 'E:/repo', trusted: true, current: true }],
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
    getDshSkill: options.getDshSkill,
    getSkillTexts: options.getSkillTexts,
    saveDshSkillSource: options.saveDshSkillSource,
    listDshSkillBackups: options.listDshSkillBackups,
    restoreDshSkillBackup: options.restoreDshSkillBackup,
  }
  const mutate = (fn: (s: AppState) => void) => {
    const next = cloneState(state)
    fn(next)
    state = next
  }
  const toast = (message: string) => mutate((s) => {
    s.toasts.push({ id: s.toasts.length + 1, msg: message })
  })
  const ctx: ActionContext = {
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
    pushToast: (s, message, label, fn) => {
      const id = s.toasts.length + 1
      s.toasts.push({ id, msg: message, undoLabel: label, undo: fn })
      return id
    },
    toast,
  }
  return {
    actions: createResourceActions(ctx),
    ctx,
    get state() { return state },
    commands,
    syncOptions,
  }
}

function fileAt(path: string, text: string): File {
  const file = {
    name: path.split('/').pop() as string,
    size: Buffer.byteLength(text, 'utf8'),
    webkitRelativePath: path,
    text: async () => text,
  }
  return file as unknown as File
}

test('setSkillDraft merges, marks dirty and revert drops the draft', () => {
  const h = harness(makeState(GLOBAL, [globalSkill()]))
  h.actions.setSkillDraft('alpha', { label: 'Alpha 2', text: 'NEW' })
  assert.deepEqual(h.state.skillDrafts.alpha, {
    label: 'Alpha 2', desc: 'desc', text: 'NEW', model: true, user: true,
  })
  assert.equal(selectors.skillDirty(h.state, 'alpha'), true)
  h.actions.revertSkill('alpha')
  assert.equal(h.state.skillDrafts.alpha, undefined)
  assert.equal(selectors.skillDirty(h.state, 'alpha'), false)
})

test('saveSkill sends the draft text for a local skill and clears it on success', async () => {
  const h = harness(makeState(GLOBAL, [globalSkill()]))
  h.actions.setSkillDraft('alpha', { label: 'Changed', text: 'NEW BODY', model: false })
  assert.equal(await h.actions.saveSkill('alpha'), true)
  assert.equal(h.commands.length, 1)
  const command = h.commands[0] as { type: string; scope: Scope; skill: Skill }
  assert.equal(command.type, 'skill.save')
  assert.deepEqual(command.scope, GLOBAL)
  assert.equal(command.skill.label, 'Changed')
  assert.equal(command.skill.text, 'NEW BODY')
  assert.equal(command.skill.model, false)
  assert.equal(command.skill.bytes, Buffer.byteLength('NEW BODY', 'utf8'))
  assert.equal(h.state.skillDrafts.alpha, undefined)
  assert.ok(h.state.toasts.some((item) => item.msg === '已保存技能 alpha'))
})

test('saveSkill in a workspace creates a workspace override instead of writing global', async () => {
  const h = harness(makeState(WORKSPACE, [globalSkill()]))
  h.actions.setSkillDraft('alpha', { text: 'WS BODY' })
  await h.actions.saveSkill('alpha')
  const command = h.commands[0] as { scope: Scope; skill: Skill }
  assert.deepEqual(command.scope, WORKSPACE)
  assert.equal(command.skill.scope, 'workspace')
  assert.equal(command.skill.wsId, 'ws-1')
  assert.equal(command.skill.text, 'WS BODY')
  assert.equal(h.state.skills.filter((skill) => skill.scope === 'global' && skill.name === 'alpha').length, 1)
  assert.equal(h.state.skills.filter((skill) => skill.scope === 'workspace' && skill.name === 'alpha').length, 1)
  assert.ok(h.state.toasts.some((item) => item.msg === '已保存为当前工作区覆盖（全局定义未改）'))
})

test('saveSkill with an explicit global target writes global without creating a workspace override', async () => {
  const h = harness(makeState(WORKSPACE, [globalSkill()]))
  h.actions.setSkillDraft('alpha', { text: 'GLOBAL BODY' })
  assert.equal(await h.actions.saveSkill('alpha', 'global'), true)
  const command = h.commands[0] as { scope: Scope; skill: Skill }
  assert.deepEqual(command.scope, GLOBAL)
  assert.equal(command.skill.scope, 'global')
  assert.equal(command.skill.wsId, undefined)
  assert.equal(command.skill.text, 'GLOBAL BODY')
  assert.equal(h.state.skills.filter((skill) => skill.scope === 'workspace' && skill.name === 'alpha').length, 0)
  assert.ok(h.state.toasts.some((item) => item.msg === '已保存到全局技能 alpha'))
})

test('saveSkill returns false when the host call throws', async () => {
  const h = harness(makeState(WORKSPACE, [globalSkill()]), {
    syncMany: async () => { throw new Error('offline') },
  })
  h.actions.setSkillDraft('alpha', { text: 'WS BODY' })
  assert.equal(await h.actions.saveSkill('alpha'), false)
  assert.equal(h.state.skillDrafts.alpha?.text, 'WS BODY')
  assert.ok(h.state.toasts.some((item) => item.msg.startsWith('保存技能失败：')))
})

test('openSkillGlobalSave only opens confirmation; a failed global save keeps the modal and global text', async () => {
  const h = harness(makeState(WORKSPACE, [globalSkill()]), {
    syncMany: async () => ({
      applied: 0,
      failed: [{ index: 0, command: 'skill.save', error: 'disk full' }],
      scopeChanged: false,
    }),
  })
  const modals = createModalActions(h.ctx)
  modals.openSkillGlobalSave('alpha')
  assert.deepEqual(h.state.modal, { type: 'skillGlobalSave', name: 'alpha' })
  assert.equal(h.commands.length, 0)

  h.actions.setSkillDraft('alpha', { text: 'GLOBAL BODY' })
  assert.equal(await h.actions.saveSkill('alpha', 'global'), false)
  assert.deepEqual(h.state.modal, { type: 'skillGlobalSave', name: 'alpha' })
  assert.equal(h.state.skills.find((skill) => skill.name === 'alpha' && skill.scope === 'global')?.text, 'BODY')
  assert.ok(h.state.toasts.some((item) => item.msg === '保存技能失败：disk full'))
})

test('openSkillGlobalSave refuses a name without a global definition', () => {
  const h = harness(makeState(WORKSPACE, [globalSkill({ name: 'local-only', scope: 'workspace', wsId: 'ws-1' })]))
  const modals = createModalActions(h.ctx)
  modals.openSkillGlobalSave('local-only')
  assert.equal(h.state.modal, null)
  assert.equal(h.commands.length, 0)
  assert.ok(h.state.toasts.some((item) => item.msg === '全局技能不存在：local-only'))
})

test('saveSkill failure keeps the draft and does not report success', async () => {
  const h = harness(makeState(WORKSPACE, [globalSkill()]), {
    syncMany: async (list) => ({
      applied: 0,
      failed: [{ index: 0, command: 'skill.save', error: 'disk full' }],
      scopeChanged: false,
    }),
  })
  h.actions.setSkillDraft('alpha', { text: 'WS BODY' })
  assert.equal(await h.actions.saveSkill('alpha'), false)
  assert.equal(h.state.skillDrafts.alpha?.text, 'WS BODY')
  assert.ok(h.state.toasts.some((item) => item.msg === '保存技能失败：disk full'))
  assert.ok(!h.state.toasts.some((item) => item.msg.includes('已保存')))
})


test('ensureSkillText loads an unloaded body once and dedupes concurrent requests', async () => {
  let calls = 0
  const h = harness(makeState(GLOBAL, [globalSkill({ text: undefined, tokens: 2 })]), {
    getSkillTexts: async (names) => {
      calls += 1
      assert.deepEqual(names, ['alpha'])
      return { texts: { alpha: 'BODY' }, missing: [] }
    },
  })
  const [one, two] = await Promise.all([
    h.actions.ensureSkillText('alpha'),
    h.actions.ensureSkillTexts(['alpha']),
  ])
  assert.equal(calls, 1)
  assert.deepEqual(one, { ok: true, texts: { alpha: 'BODY' }, missing: [] })
  assert.deepEqual(two, { ok: true, texts: { alpha: 'BODY' }, missing: [] })
  assert.equal(h.state.skills[0].text, 'BODY')
  assert.equal(h.state.skills[0].bytes, 4)
  assert.equal(h.state.skillText.alpha?.status, 'idle')
  assert.equal(h.commands.length, 0)
})

test('ensureSkillText discards a response after the scope changed', async () => {
  let release: () => void = () => {}
  const gate = new Promise<void>((resolve) => { release = resolve })
  const h = harness(makeState(GLOBAL, [globalSkill({ text: undefined })]), {
    getSkillTexts: async () => {
      await gate
      return { texts: { alpha: 'BODY' }, missing: [] }
    },
  })
  const pending = h.actions.ensureSkillText('alpha')
  h.ctx.mutate((s) => { s.scope = { ...WORKSPACE }; s.skillText = {} })
  release()
  const result = await pending
  assert.deepEqual(result, { ok: false, texts: {}, missing: [] })
  assert.equal(h.state.skills[0].text, undefined)
})

test('saveSkill loads an unloaded body before writing it', async () => {
  let calls = 0
  const h = harness(makeState(WORKSPACE, [globalSkill({ text: undefined, tokens: 2 })]), {
    getSkillTexts: async (names) => {
      calls += 1
      assert.deepEqual(names, ['alpha'])
      return { texts: { alpha: 'BODY' }, missing: [] }
    },
  })
  assert.equal(await h.actions.saveSkill('alpha'), true)
  assert.equal(calls, 1)
  assert.equal(h.commands.length, 1)
  const command = h.commands[0] as { skill: Skill }
  assert.equal(command.skill.text, 'BODY')
  assert.equal(command.skill.scope, 'workspace')
  assert.equal(h.state.skills.find((skill) => skill.scope === 'workspace')?.text, 'BODY')
})

test('saveSkill refuses to write when the missing body cannot be loaded', async () => {
  const h = harness(makeState(WORKSPACE, [globalSkill({ text: undefined })]), {
    getSkillTexts: async () => { throw new HostError('E_LOCKED', 423, 'locked') },
  })
  assert.equal(await h.actions.saveSkill('alpha'), false)
  assert.equal(h.commands.length, 0)
  assert.equal(h.state.skills[0].text, undefined)
  assert.ok(h.state.toasts.some((item) => item.msg.startsWith('读取技能正文失败')))
})

test('toggleSkill and deleteSkill refuse an unloaded body with zero commands', async () => {
  const h = harness(makeState(GLOBAL, [globalSkill({ text: undefined })]), {
    getSkillTexts: async () => ({ texts: {}, missing: ['alpha'] }),
  })
  h.ctx.mutate((s) => { s.skDelConfirm = 'alpha' })
  await h.actions.toggleSkill('alpha')
  await h.actions.deleteSkill('alpha')
  assert.equal(h.commands.length, 0)
  assert.equal(h.state.skills[0].enabled, true)
  assert.equal(h.state.skDelConfirm, 'alpha')
  assert.equal(h.state.skills[0].text, undefined)
})

test('skillDirty ignores the body when the record text is not loaded', () => {
  const h = harness(makeState(GLOBAL, [globalSkill({ text: undefined })]))
  h.actions.setSkillDraft('alpha', { label: 'Alpha' })
  assert.equal(selectors.skillDirty(h.state, 'alpha'), false)
})

test('saveSkill surfaces the HostError code through commitCommands', async () => {
  let hRef: ReturnType<typeof harness>
  hRef = harness(makeState(WORKSPACE, [globalSkill()]), {
    syncMany: (list, opts) => commitCommands({
      host: {
        ...hRef.ctx.host,
        send: async () => { throw new HostError('E_REVISION', 409, 'revision conflict: expected 42, current 43') },
      },
      getState: () => hRef.state,
      setState: () => undefined,
      toast: (message) => { hRef.ctx.toast(message) },
      workspaceRoot: () => 'E:/repo',
    }, list, opts),
  })
  hRef.actions.setSkillDraft('alpha', { text: 'WS BODY' })
  assert.equal(await hRef.actions.saveSkill('alpha'), false)
  assert.equal(hRef.state.skillDrafts.alpha?.text, 'WS BODY')
  const failure = hRef.state.toasts.find((item) => item.msg.startsWith('保存技能失败：'))
  assert.ok(failure)
  assert.match(failure.msg, /数据已更新请重试/)
  assert.match(failure.msg, /E_REVISION/)
  assert.ok(!failure.msg.includes('revision conflict'))
  assert.ok(!hRef.state.toasts.some((item) => item.msg.includes('已保存')))
})

test('addSkillsFromFiles parses directory skills and continues after a failed save', async () => {
  const h = harness(makeState(WORKSPACE), {
    syncMany: async (list) => ({
      applied: list.length - 1,
      failed: [{ index: 0, command: 'skill.save', error: 'boom' }],
      scopeChanged: false,
    }),
  })
  const files = [
    fileAt('alpha/SKILL.md', '---\nname: alpha\ndescription: A\n---\n\nA BODY'),
    fileAt('beta/SKILL.md', '---\nname: beta\ndescription: B\n---\n\nB BODY'),
  ]
  await h.actions.addSkillsFromFiles(files, true)
  assert.equal(h.commands.length, 2)
  assert.equal(h.syncOptions[0]?.continueOnError, true)
  const first = h.commands[0] as { scope: Scope; skill: Skill }
  assert.deepEqual(first.scope, WORKSPACE)
  assert.equal(first.skill.text, 'A BODY')
  assert.equal(h.state.selected.skill?.kind === 'skill' ? h.state.selected.skill.name : null, 'beta')
  assert.ok(h.state.toasts.some((item) => item.msg.includes('已添加 1 个技能')))
  assert.ok(h.state.toasts.some((item) => item.msg.includes('失败 1 个')))
})

test('addSkillsFromFiles skips an existing same-scope skill', async () => {
  const h = harness(makeState(WORKSPACE, [globalSkill({ scope: 'workspace', wsId: 'ws-1' })]))
  await h.actions.addSkillsFromFiles([fileAt('alpha/SKILL.md', '---\nname: alpha\n---\n\nBODY')], true)
  assert.equal(h.commands.length, 0)
  assert.ok(h.state.toasts.some((item) => item.msg.includes('跳过 1 个同名')))
})

test('addSkillsFromFiles refuses an untrusted workspace before reading any file', async () => {
  const state = makeState(WORKSPACE)
  state.meta.workspaces = state.meta.workspaces.map((workspace) => ({ ...workspace, trusted: false }))
  let reads = 0
  const file = {
    name: 'alpha.md',
    size: 10,
    webkitRelativePath: 'alpha.md',
    text: async () => { reads += 1; return '---\nname: alpha\n---\n\nBODY' },
  } as unknown as File
  const h = harness(state)
  await h.actions.addSkillsFromFiles([file], false)
  assert.equal(reads, 0)
  assert.equal(h.commands.length, 0)
  assert.ok(h.state.toasts.some((item) => item.msg.includes('未受信任')))
})

test('addSkillsFromFiles appends the batch to the global effective group', async () => {
  const state = makeState(GLOBAL, [], [globalGroup()], { 'global:': 'gg' })
  const h = harness(state)
  await h.actions.addSkillsFromFiles([
    fileAt('a/SKILL.md', '---\nname: alpha\n---\n\nA'),
    fileAt('b/SKILL.md', '---\nname: beta\n---\n\nB'),
  ], true)
  assert.equal(h.commands.length, 3)
  assert.equal((h.commands[0] as { type: string }).type, 'skill.save')
  assert.equal((h.commands[1] as { type: string }).type, 'skill.save')
  const group = h.commands[2] as { type: string; scope: Scope; group: Group }
  assert.equal(group.type, 'group.save')
  assert.deepEqual(group.scope, GLOBAL)
  assert.deepEqual(group.group.items, [
    { kind: 'skill', name: 'alpha' },
    { kind: 'skill', name: 'beta' },
  ])
  assert.ok(h.state.toasts.some((item) => item.msg.includes('已添加 2 个技能到全局')))
  assert.ok(h.state.toasts.some((item) => item.msg.includes('已加入配置集「全局组」')))
})

test('addSkillsFromFiles appends to the workspace effective group with one save', async () => {
  const state = makeState(WORKSPACE, [], [workspaceGroup()], { 'workspace:ws-1': 'g1' })
  const h = harness(state)
  await h.actions.addSkillsFromFiles([fileAt('a/SKILL.md', '---\nname: alpha\n---\n\nA')], true)
  assert.equal(h.commands.length, 2)
  const group = h.commands[1] as { type: string; scope: Scope; group: Group }
  assert.equal(group.type, 'group.save')
  assert.deepEqual(group.scope, WORKSPACE)
  assert.deepEqual(group.group.items, [{ kind: 'skill', name: 'alpha' }])
})

test('addSkillsFromFiles does not fork an inherited global group', async () => {
  const state = makeState(WORKSPACE, [], [globalGroup()], { 'workspace:ws-1': 'gg' })
  const h = harness(state)
  await h.actions.addSkillsFromFiles([fileAt('a/SKILL.md', '---\nname: alpha\n---\n\nA')], true)
  assert.equal(h.commands.length, 1)
  assert.equal((h.commands[0] as { type: string }).type, 'skill.save')
  const offer = h.state.toasts.find((item) => item.undoLabel === '新建配置集并加入')
  assert.ok(offer)
  assert.ok(offer.msg.includes('继承自全局，未自动加入'))
  await offer.undo?.()
  const saved = h.commands.find((command) => command.type === 'group.save') as { scope: Scope; group: Group }
  assert.ok(saved)
  assert.deepEqual(saved.scope, WORKSPACE)
  assert.deepEqual(saved.group.items, [{ kind: 'skill', name: 'alpha' }])
  const activate = h.state.toasts.find((item) => item.undoLabel === '设为生效')
  assert.ok(activate)
  await activate.undo?.()
  assert.equal((h.commands[h.commands.length - 1] as { type: string }).type, 'group.activate')
  assert.equal(h.state.activeGroup['workspace:ws-1'], saved.group.id)
})

test('addSkillsFromFiles reports when no effective group will receive the skills', async () => {
  const h = harness(makeState(WORKSPACE))
  await h.actions.addSkillsFromFiles([fileAt('a/SKILL.md', '---\nname: alpha\n---\n\nA')], true)
  assert.equal(h.commands.length, 1)
  const offer = h.state.toasts.find((item) => item.undoLabel === '新建配置集并加入')
  assert.ok(offer)
  assert.ok(offer.msg.includes('没有生效配置集'))
  await offer.undo?.()
  const saved = h.commands.find((command) => command.type === 'group.save') as { scope: Scope; group: Group }
  assert.ok(saved)
  assert.deepEqual(saved.scope, WORKSPACE)
  assert.deepEqual(saved.group.items, [{ kind: 'skill', name: 'alpha' }])
  assert.ok(h.state.toasts.some((item) => item.msg.includes('已新建配置集')))
})

test('addSkillsFromFiles keeps a retry action when creating the local group fails', async () => {
  let groupAttempts = 0
  const h = harness(makeState(WORKSPACE), {
    syncMany: async (list) => {
      const group = list.some((command) => command.type === 'group.save')
      if (group) groupAttempts += 1
      return {
        applied: list.length,
        failed: group ? [{ index: 0, command: 'group.save', error: 'disk full' }] : [],
        scopeChanged: false,
      }
    },
  })
  await h.actions.addSkillsFromFiles([fileAt('a/SKILL.md', '---\nname: alpha\n---\n\nA')], true)
  const offer = h.state.toasts.find((item) => item.undoLabel === '新建配置集并加入')
  assert.ok(offer)
  await offer.undo?.()
  const retry = h.state.toasts.find((item) => item.undoLabel === '重试新建配置集')
  assert.ok(retry)
  assert.ok(retry.msg.includes('新建配置集失败'))
  assert.equal(groupAttempts, 1)
  await retry.undo?.()
  assert.equal(groupAttempts, 2)
  assert.ok(h.state.toasts.some((item) => item.msg.includes('新建配置集失败')))
})

test('addSkillsFromFiles keeps saved skills and offers a retry when the group append fails', async () => {
  const state = makeState(WORKSPACE, [], [workspaceGroup()], { 'workspace:ws-1': 'g1' })
  let attempts = 0
  const h = harness(state, {
    syncMany: async (list) => {
      const group = list.some((command) => command.type === 'group.save')
      if (group) attempts += 1
      return {
        applied: list.length,
        failed: group ? [{ index: 0, command: 'group.save', error: 'disk full' }] : [],
        scopeChanged: false,
      }
    },
  })
  await h.actions.addSkillsFromFiles([fileAt('a/SKILL.md', '---\nname: alpha\n---\n\nA')], true)
  const retry = h.state.toasts.find((item) => item.undoLabel === '重试加入配置集')
  assert.ok(retry)
  assert.ok(retry.msg.includes('但加入配置集失败'))
  assert.ok(h.state.toasts.some((item) => item.msg.includes('已添加 1 个技能到当前工作区')))
  await retry.undo?.()
  assert.equal(attempts, 2)
  assert.ok(h.state.toasts.some((item) => item.msg.includes('加入配置集失败：disk full')))
})

test('addSkillsFromFiles keeps Chinese labels and generates unique ASCII names', async () => {
  const h = harness(makeState(WORKSPACE))
  await h.actions.addSkillsFromFiles([
    fileAt('one/SKILL.md', '---\nname: 我的技能\n---\n\n正文一'),
    fileAt('two/SKILL.md', '---\nname: 另一个技能\n---\n\n正文二'),
  ], true)
  assert.equal(h.commands.length, 2)
  const first = h.commands[0] as { skill: Skill }
  const second = h.commands[1] as { skill: Skill }
  assert.equal(first.skill.name, 'skill')
  assert.equal(first.skill.label, '我的技能')
  assert.equal(second.skill.name, 'skill-2')
  assert.equal(second.skill.label, '另一个技能')
  assert.ok(h.state.toasts.some((item) => item.msg.includes('已添加 2 个技能')))
})

test('addSkillsFromFiles gives a differently named Chinese skill a unique ASCII name', async () => {
  const h = harness(makeState(WORKSPACE, [
    globalSkill({ name: 'skill', label: '我的技能', scope: 'workspace', wsId: 'ws-1' }),
  ]))
  await h.actions.addSkillsFromFiles([fileAt('x/SKILL.md', '---\nname: 另一个技能\n---\n\n正文')], true)
  assert.equal(h.commands.length, 1)
  const command = h.commands[0] as { skill: Skill }
  assert.equal(command.skill.name, 'skill-2')
  assert.equal(command.skill.label, '另一个技能')
  assert.ok(h.state.toasts.some((item) => item.msg.includes('已添加 1 个技能')))
})

test('addSkillsFromFiles skips a file whose display name already exists', async () => {
  const h = harness(makeState(WORKSPACE, [
    globalSkill({ name: 'alpha', label: '我的技能', scope: 'workspace', wsId: 'ws-1' }),
  ]))
  await h.actions.addSkillsFromFiles([fileAt('x/SKILL.md', '---\nname: 我的技能\n---\n\nX')], true)
  assert.equal(h.commands.length, 0)
  assert.ok(h.state.toasts.some((item) => item.msg.includes('跳过 1 个同名')))
})

test('addSkillsFromFiles reports a file read failure with its path', async () => {
  const file = {
    name: 'broken.md',
    size: 10,
    webkitRelativePath: 'broken.md',
    text: async () => { throw new Error('EACCES') },
  } as unknown as File
  const h = harness(makeState(WORKSPACE))
  await h.actions.addSkillsFromFiles([file], false)
  assert.equal(h.commands.length, 0)
  const toasts = h.state.toasts.map((item) => item.msg).join('\n')
  assert.ok(toasts.includes('broken.md（读取失败：EACCES）'))
  assert.ok(toasts.includes('没有导入新技能'))
})

test('skillStorageLocation distinguishes plugin store from a real DSH path', () => {
  const state = makeState(WORKSPACE, [globalSkill()])
  state.catalog = {
    status: 'ready',
    result: {
      scannedAt: '',
      skills: [dshGlobal(), dshGlobal({ name: 'beta', path: 'E:/repo/.dsh/skills/beta/SKILL.md' })],
      errors: [],
    },
    error: null,
  }
  assert.ok(skillStorageLocation(state, 'alpha').includes('dsh-csmm store'))
  assert.equal(skillStorageLocation(state, 'beta'), 'E:/repo/.dsh/skills/beta/SKILL.md')

  const noPath = makeState(WORKSPACE)
  noPath.catalog = {
    status: 'ready',
    result: { scannedAt: '', skills: [dshGlobal({ name: 'gamma' })], errors: [] },
    error: null,
  }
  assert.equal(skillStorageLocation(noPath, 'gamma'), 'DSH 注册表未提供路径')
})

test('visibleDshSkills keeps a same-name DSH entry even when the plugin skill is registered', () => {
  const state = makeState(WORKSPACE, [globalSkill()])
  state.catalog = { status: 'ready', result: { scannedAt: '', skills: [dshGlobal()], errors: [] }, error: null }
  assert.equal(selectors.visibleDshSkills(state).length, 1)
  assert.equal(selectors.visibleDshSkills(state)[0].name, 'alpha')
})

test('isDshShadowed only counts plugin skills actually registered by the active group', () => {
  const item: Group['items'][number] = { kind: 'skill', name: 'alpha' }
  const wsSkill = (overrides: Partial<Skill> = {}) => globalSkill({ scope: 'workspace', wsId: 'ws-1', ...overrides })
  const withItem = (base: Group): Group => ({ ...base, items: [item] })

  const notInGroup = makeState(WORKSPACE, [wsSkill()], [workspaceGroup()], { 'workspace:ws-1': 'g1' })
  assert.equal(selectors.isDshShadowed(notInGroup, 'alpha'), false)

  const inGroup = makeState(WORKSPACE, [wsSkill()], [withItem(workspaceGroup())], { 'workspace:ws-1': 'g1' })
  assert.equal(selectors.isDshShadowed(inGroup, 'alpha'), true)

  const disabled = makeState(WORKSPACE, [wsSkill({ enabled: false })], [withItem(workspaceGroup())], { 'workspace:ws-1': 'g1' })
  assert.equal(selectors.isDshShadowed(disabled, 'alpha'), false)

  const inherited = makeState(WORKSPACE, [globalSkill()], [withItem(globalGroup())], { 'global:': 'gg' })
  assert.equal(selectors.isDshShadowed(inherited, 'alpha'), true)

  const inheritedDisabled = makeState(WORKSPACE, [globalSkill({ enabled: false })], [withItem(globalGroup())], { 'global:': 'gg' })
  assert.equal(selectors.isDshShadowed(inheritedDisabled, 'alpha'), false)

  const dshOnly = makeState(WORKSPACE)
  assert.equal(selectors.isDshShadowed(dshOnly, 'alpha'), false)
})

test('selectResource keeps plugin and DSH refs distinct for the same name', () => {
  const h = harness(makeState(WORKSPACE, [globalSkill()]))
  const nav = createNavigationActions({ ...h.ctx, savePolicies: async () => ({ saved: [], error: null }) })
  nav.selectResource({ kind: 'skill', name: 'alpha' })
  assert.deepEqual(h.state.selected.skill, { kind: 'skill', name: 'alpha' })
  nav.selectResource({ kind: 'skill', name: 'alpha', dsh: true })
  assert.deepEqual(h.state.selected.skill, { kind: 'skill', name: 'alpha', dsh: true })
})

function dshSourceHarness() {
  const state = makeState(WORKSPACE)
  state.catalog = {
    status: 'ready',
    result: { scannedAt: '', skills: [dshGlobal({ name: 'alpha' }), dshGlobal({ name: 'beta' })], errors: [] },
    error: null,
  }
  state.dshDoc = { status: 'ready', name: 'alpha', detail: dshDetail() }
  state.sourceState = { status: 'ready', name: 'alpha', raw: 'EDITED', sha256: HASH_OLD }
  state.selected.skill = { kind: 'skill', name: 'alpha', dsh: true }
  const h = harness(state)
  const nav = createNavigationActions({ ...h.ctx, savePolicies: async () => ({ saved: [], error: null }) })
  return { h, nav }
}

test('selectResource blocks switching away from an unsaved DSH source edit', () => {
  const { h, nav } = dshSourceHarness()
  nav.selectResource({ kind: 'skill', name: 'beta', dsh: true })
  assert.deepEqual(h.state.selected.skill, { kind: 'skill', name: 'alpha', dsh: true })
  assert.equal(h.state.sourceState.raw, 'EDITED')
  const toast = h.state.toasts[h.state.toasts.length - 1]
  assert.equal(toast?.undoLabel, '放弃并切换')
  assert.ok(toast?.msg.includes('未保存的源文件编辑'))

  const count = h.state.toasts.length
  nav.selectResource({ kind: 'skill', name: 'alpha', dsh: true })
  nav.selectResource({ kind: 'skill', name: 'alpha' })
  nav.selectResource({ kind: 'mcp', name: 'server' })
  assert.equal(h.state.toasts.length, count)
  assert.deepEqual(h.state.selected.skill, { kind: 'skill', name: 'alpha' })
  assert.deepEqual(h.state.selected.mcp, { kind: 'mcp', name: 'server' })
})

test('discarding the source edit switches selection without clearing the draft', async () => {
  const { h, nav } = dshSourceHarness()
  nav.selectResource({ kind: 'skill', name: 'beta', dsh: true })
  const toast = h.state.toasts[h.state.toasts.length - 1]
  await toast.undo?.()
  assert.deepEqual(h.state.selected.skill, { kind: 'skill', name: 'beta', dsh: true })
  assert.equal(h.state.sourceState.raw, 'EDITED')
})

test('a failing discard callback reports the failure and keeps the draft', async () => {
  const { h } = dshSourceHarness()
  let calls = 0
  const nav = createNavigationActions({
    ...h.ctx,
    getState: () => {
      calls++
      if (calls >= 2) throw new Error('state gone')
      return h.ctx.getState()
    },
    savePolicies: async () => ({ saved: [], error: null }),
  })
  nav.selectResource({ kind: 'skill', name: 'beta', dsh: true })
  const toast = h.state.toasts[h.state.toasts.length - 1]
  await toast.undo?.()
  assert.deepEqual(h.state.selected.skill, { kind: 'skill', name: 'alpha', dsh: true })
  assert.equal(h.state.sourceState.raw, 'EDITED')
  assert.ok(h.state.toasts.some((item) => item.msg.includes('切换技能失败：state gone')))
})

test('deleting a plugin skill falls back to the same-name DSH entry', async () => {
  const state = makeState(WORKSPACE, [globalSkill({ scope: 'workspace', wsId: 'ws-1' })])
  state.catalog = { status: 'ready', result: { scannedAt: '', skills: [dshGlobal()], errors: [] }, error: null }
  state.selected.skill = { kind: 'skill', name: 'alpha' }
  const h = harness(state)
  await h.actions.deleteSkill('alpha')
  assert.equal(h.commands.length, 1)
  assert.equal((h.commands[0] as { type: string }).type, 'skill.delete')
  assert.deepEqual(h.state.selected.skill, { kind: 'skill', name: 'alpha', dsh: true })
})

test('openSkillDir follows the selected side instead of resolvedSkill', () => {
  const state = makeState(WORKSPACE, [globalSkill()])
  state.catalog = {
    status: 'ready',
    result: { scannedAt: '', skills: [dshGlobal({ path: 'E:/repo/.dsh/skills/alpha/SKILL.md' })], errors: [] },
    error: null,
  }
  state.selected.skill = { kind: 'skill', name: 'alpha', dsh: true }
  const h = harness(state)
  h.actions.openSkillDir()
  const dshMsg = h.state.toasts[h.state.toasts.length - 1]?.msg ?? ''
  assert.ok(dshMsg.includes('E:/repo/.dsh/skills/alpha/SKILL.md'))
  assert.ok(!dshMsg.includes('dsh-csmm store'))

  const pluginState = makeState(WORKSPACE, [globalSkill()])
  pluginState.catalog = state.catalog
  pluginState.selected.skill = { kind: 'skill', name: 'alpha' }
  const pluginHarness = harness(pluginState)
  pluginHarness.actions.openSkillDir()
  const pluginMsg = pluginHarness.state.toasts[pluginHarness.state.toasts.length - 1]?.msg ?? ''
  assert.ok(pluginMsg.includes('dsh-csmm store'))
  assert.ok(!pluginMsg.includes('.dsh/skills/alpha'))
})

test('addSkillsFromFiles names each rejected or failed file with its reason', async () => {
  const h = harness(makeState(WORKSPACE), {
    syncMany: async (list) => ({
      applied: 0,
      failed: list.map((command, index) => ({ index, command: 'skill.save', error: 'E_REVISION' })),
      scopeChanged: false,
    }),
  })
  await h.actions.addSkillsFromFiles([
    fileAt('bundle.zip', 'ignored'),
    fileAt('alpha/SKILL.md', '---\nname: alpha\n---\n\nA'),
  ], true)
  assert.equal(h.commands.length, 1)
  const toasts = h.state.toasts.map((item) => item.msg).join('\n')
  assert.ok(toasts.includes('bundle.zip（zip 暂不支持'))
  assert.ok(toasts.includes('alpha/SKILL.md（保存失败：数据已更新请重试（E_REVISION））'))
  assert.ok(toasts.includes('没有导入新技能'))
  assert.ok(!toasts.includes('已添加 1 个技能'))
})

test('copyDshSkillToWorkspace saves, adds to the local group and selects the copy', async () => {
  const state = makeState(WORKSPACE, [], [workspaceGroup()], { 'workspace:ws-1': 'g1' })
  state.catalog = {
    status: 'ready',
    result: { scannedAt: '', skills: [dshGlobal()], errors: [] },
    error: null,
  }
  const h = harness(state, { getDshSkill: async () => ({ skill: dshDetail(), errors: [] }) })
  await h.actions.copyDshSkillToWorkspace('alpha')
  assert.equal(h.commands.length, 2)
  const save = h.commands[0] as { type: string; scope: Scope; skill: Skill }
  const group = h.commands[1] as { type: string; group: Group }
  assert.equal(save.type, 'skill.save')
  assert.equal(save.skill.name, 'alpha')
  assert.equal(save.skill.scope, 'workspace')
  assert.equal(save.skill.copiedFrom?.from, 'global')
  assert.equal(save.skill.copiedFrom?.name, 'alpha')
  assert.equal(save.skill.copiedFrom?.source, 'oh-my-dsh')
  assert.equal(save.skill.copiedFrom?.sha256, HASH_OLD)
  assert.ok(Number.isFinite(Date.parse(save.skill.copiedFrom?.at ?? '')))
  assert.equal(group.type, 'group.save')
  assert.deepEqual(group.group.items, [{ kind: 'skill', name: 'alpha' }])
  assert.equal(h.state.selected.skill?.kind === 'skill' ? h.state.selected.skill.name : null, 'alpha')
  assert.notEqual(h.state.selected.skill?.kind === 'skill' && h.state.selected.skill.dsh, true)
})

test('copyDshSkillToWorkspace does not fork an inherited global group', async () => {
  const state = makeState(WORKSPACE, [], [globalGroup()], { 'workspace:ws-1': 'gg' })
  state.catalog = {
    status: 'ready',
    result: { scannedAt: '', skills: [dshGlobal()], errors: [] },
    error: null,
  }
  const h = harness(state, { getDshSkill: async () => ({ skill: dshDetail(), errors: [] }) })
  await h.actions.copyDshSkillToWorkspace('alpha')
  assert.equal(h.commands.length, 1)
  assert.equal((h.commands[0] as { type: string }).type, 'skill.save')
  assert.ok(h.state.toasts.some((item) => item.msg.includes('继承自全局')))
})

test('copyDshSkillToWorkspace offers a local group entry when no group is active', async () => {
  const state = makeState(WORKSPACE)
  state.catalog = {
    status: 'ready',
    result: { scannedAt: '', skills: [dshGlobal()], errors: [] },
    error: null,
  }
  const h = harness(state, { getDshSkill: async () => ({ skill: dshDetail(), errors: [] }) })
  await h.actions.copyDshSkillToWorkspace('alpha')
  assert.equal(h.commands.length, 1)
  const offer = h.state.toasts.find((item) => item.undoLabel === '新建配置集并加入')
  assert.ok(offer)
  assert.ok(offer.msg.includes('没有生效配置集'))
  await offer.undo?.()
  const saved = h.commands.find((command) => command.type === 'group.save') as { scope: Scope; group: Group }
  assert.ok(saved)
  assert.deepEqual(saved.scope, WORKSPACE)
  assert.deepEqual(saved.group.items, [{ kind: 'skill', name: 'alpha' }])
})

test('copyDshSkillToWorkspace reports group append failure without deleting the skill', async () => {
  const state = makeState(WORKSPACE, [], [workspaceGroup()], { 'workspace:ws-1': 'g1' })
  state.catalog = {
    status: 'ready',
    result: { scannedAt: '', skills: [dshGlobal()], errors: [] },
    error: null,
  }
  const h = harness(state, {
    getDshSkill: async () => ({ skill: dshDetail(), errors: [] }),
    syncMany: async (list) => ({
      applied: list.length,
      failed: list.some((command) => command.type === 'group.save')
        ? [{ index: 0, command: 'group.save', error: 'disk full' }]
        : [],
      scopeChanged: false,
    }),
  })
  await h.actions.copyDshSkillToWorkspace('alpha')
  assert.equal(h.commands.length, 2)
  assert.equal((h.commands[0] as { type: string }).type, 'skill.save')
  assert.ok(h.state.toasts.some((item) => item.msg.includes('技能已保存，但加入配置集失败')))
  assert.ok(h.state.toasts.some((item) => item.undoLabel === '重试加入配置集'))
})

test('copyDshSkillToWorkspace rolls back when the source hash changes', async () => {
  const state = makeState(WORKSPACE)
  state.catalog = {
    status: 'ready',
    result: { scannedAt: '', skills: [dshGlobal()], errors: [] },
    error: null,
  }
  state.dshDoc = { status: 'ready', name: 'alpha', detail: dshDetail() }
  const h = harness(state, { getDshSkill: async () => ({ skill: dshDetail({ sha256: HASH_NEW }), errors: [] }) })
  await h.actions.copyDshSkillToWorkspace('alpha')
  assert.equal(h.commands.length, 2)
  assert.equal((h.commands[0] as { type: string }).type, 'skill.save')
  assert.equal((h.commands[1] as { type: string }).type, 'skill.delete')
  assert.ok(h.state.toasts.some((item) => item.msg.includes('已撤销副本')))
})

test('saveDshSkillSource returns true only after the source write succeeds', async () => {
  const state = makeState(WORKSPACE)
  state.dshDoc = { status: 'ready', name: 'alpha', detail: dshDetail({ origin: 'workspace' }) }
  state.sourceState = { status: 'ready', name: 'alpha', raw: 'EDITED', sha256: HASH_OLD }
  let calls = 0
  const h = harness(state, {
    saveDshSkillSource: async () => {
      calls += 1
      return { path: 'E:/repo/.dsh/skills/alpha/SKILL.md', sha256: HASH_NEW }
    },
  })
  const ok = await h.actions.saveDshSkillSource('alpha', 'EDITED')
  assert.equal(ok, true)
  assert.equal(calls, 1)
  assert.equal(h.state.sourceState.status, 'saved')
  assert.equal(h.state.sourceState.raw, 'EDITED')
  if (h.state.dshDoc.status === 'ready') {
    assert.equal(h.state.dshDoc.detail.raw, 'EDITED')
    assert.equal(h.state.dshDoc.detail.sha256, HASH_NEW)
  }
  assert.ok(h.state.toasts.some((item) => item.msg.includes('源文件已保存')))
})

test('saveDshSkillSource returns false and keeps the draft when the host fails', async () => {
  const state = makeState(WORKSPACE)
  state.dshDoc = { status: 'ready', name: 'alpha', detail: dshDetail({ origin: 'workspace' }) }
  state.sourceState = { status: 'ready', name: 'alpha', raw: 'EDITED', sha256: HASH_OLD }
  const h = harness(state, {
    saveDshSkillSource: async () => { throw new Error('disk full') },
  })
  const ok = await h.actions.saveDshSkillSource('alpha', 'EDITED')
  assert.equal(ok, false)
  assert.equal(h.state.sourceState.status, 'error')
  assert.equal(h.state.sourceState.raw, 'EDITED')
  assert.ok(h.state.toasts.some((item) => item.msg.includes('保存源文件失败：disk full')))
  assert.ok(!h.state.toasts.some((item) => item.msg.includes('源文件已保存')))
})

test('saveDshSkillSource rejects an empty body without calling the host', async () => {
  const state = makeState(WORKSPACE)
  state.dshDoc = { status: 'ready', name: 'alpha', detail: dshDetail({ origin: 'workspace' }) }
  state.sourceState = { status: 'ready', name: 'alpha', raw: 'EDITED', sha256: HASH_OLD }
  let called = false
  const h = harness(state, {
    saveDshSkillSource: async () => {
      called = true
      return { path: 'E:/repo/.dsh/skills/alpha/SKILL.md', sha256: HASH_NEW }
    },
  })
  const ok = await h.actions.saveDshSkillSource('alpha', '   ')
  assert.equal(ok, false)
  assert.equal(called, false)
  assert.equal(h.state.sourceState.status, 'error')
  assert.equal(h.state.sourceState.raw, '   ')
  assert.ok(h.state.toasts.some((item) => item.msg.includes('源文件正文不能为空')))
})

test('saveDshSkillSource keeps raw text and records a conflict', async () => {
  const state = makeState(WORKSPACE)
  state.dshDoc = { status: 'ready', name: 'alpha', detail: dshDetail({ origin: 'workspace' }) }
  const h = harness(state, {
    saveDshSkillSource: async () => {
      const error = new Error('源文件已变更（当前 ' + HASH_NEW + '），请重新载入后再保存') as Error & { code: string }
      error.code = 'E_SKILL_CONFLICT'
      throw error
    },
  })
  const ok = await h.actions.saveDshSkillSource('alpha', 'EDITED')
  assert.equal(ok, false)
  assert.equal(h.state.sourceState.status, 'conflict')
  assert.equal(h.state.sourceState.raw, 'EDITED')
  assert.equal(h.state.sourceState.sha256, HASH_OLD)
  assert.equal(h.state.sourceState.conflictSha, HASH_NEW)
  assert.ok(h.state.toasts.some((item) => item.msg.includes('保存源文件失败')))
})
test('restoreDshSkillBackup replaces the detail and source state after a successful restore', async () => {
  const state = makeState(WORKSPACE)
  state.dshDoc = { status: 'ready', name: 'alpha', detail: dshDetail({ origin: 'workspace' }) }
  state.sourceState = { status: 'ready', name: 'alpha', raw: 'EDITED', sha256: HASH_OLD }
  const h = harness(state, {
    restoreDshSkillBackup: async () => ({ path: 'E:/repo/SKILL.md', sha256: HASH_NEW, text: 'RESTORED' }),
  })
  const result = await h.actions.restoreDshSkillBackup('alpha', 'edit-a-b.md')
  assert.deepEqual(result, { ok: true })
  assert.equal(h.state.dshDoc.status, 'ready')
  if (h.state.dshDoc.status !== 'ready') return
  assert.equal(h.state.dshDoc.detail.raw, 'RESTORED')
  assert.equal(h.state.dshDoc.detail.sha256, HASH_NEW)
  assert.equal(h.state.sourceState.status, 'saved')
  assert.equal(h.state.sourceState.raw, 'RESTORED')
  assert.equal(h.state.sourceState.sha256, HASH_NEW)
  assert.ok(h.state.toasts.some((item) => item.msg.includes('已恢复')))
})

test('restoreDshSkillBackup keeps the edited body and reports a host failure', async () => {
  const state = makeState(WORKSPACE)
  state.dshDoc = { status: 'ready', name: 'alpha', detail: dshDetail({ origin: 'workspace' }) }
  state.sourceState = { status: 'ready', name: 'alpha', raw: 'EDITED', sha256: HASH_OLD }
  const h = harness(state, {
    restoreDshSkillBackup: async () => {
      throw new HostError('E_SKILL_CONFLICT', 409, 'revision conflict')
    },
  })
  const result = await h.actions.restoreDshSkillBackup('alpha', 'edit-a-b.md')
  assert.equal(result.ok, false)
  assert.ok(result.error?.includes('源文件已在磁盘上变化请重新载入（E_SKILL_CONFLICT）'))
  assert.equal(h.state.sourceState.status, 'error')
  assert.equal(h.state.sourceState.raw, 'EDITED')
  assert.equal(h.state.sourceState.sha256, HASH_OLD)
  assert.ok(h.state.toasts.some((item) => item.msg.includes('恢复历史版本失败')))
})

test('listDshSkillBackups refuses non-workspace scopes before calling the host', async () => {
  const state = makeState(GLOBAL)
  let calls = 0
  const h = harness(state, {
    listDshSkillBackups: async () => {
      calls += 1
      return { backups: [], errors: [] }
    },
  })
  await assert.rejects(
    () => h.actions.listDshSkillBackups('alpha'),
    (error: unknown) => error instanceof Error && error.message.includes('历史版本只在工作区技能上可用'),
  )
  assert.equal(calls, 0)
})

test('DSH selection and filter actions keep names unique', () => {
  const h = harness(makeState(WORKSPACE))
  h.actions.toggleDshCheck('alpha')
  assert.deepEqual(h.state.dshSel, ['alpha'])
  h.actions.toggleDshCheck('alpha')
  assert.deepEqual(h.state.dshSel, [])
  h.actions.setDshCheck(['beta', 'alpha', 'beta'])
  assert.deepEqual(h.state.dshSel, ['beta', 'alpha'])
  h.actions.setSkillFilter('disabled')
  h.actions.setDshSourceFilter('user-dsh')
  assert.equal(h.state.skillFilter, 'disabled')
  assert.equal(h.state.dshSourceFilter, 'user-dsh')
})

test('skill filters narrow plugin skills by disabled state and workspace overrides', () => {
  const state = makeState(WORKSPACE, [
    globalSkill({ name: 'alpha' }),
    globalSkill({ name: 'beta', label: 'Beta', enabled: false }),
    globalSkill({ name: 'alpha', label: 'Alpha WS', scope: 'workspace', wsId: 'ws-1' }),
  ])
  assert.deepEqual(selectors.filteredSkills(state).map((skill) => skill.name).sort(), ['alpha', 'beta'])
  state.skillFilter = 'disabled'
  assert.deepEqual(selectors.filteredSkills(state).map((skill) => skill.name), ['beta'])
  state.skillFilter = 'override'
  assert.deepEqual(selectors.filteredSkills(state).map((skill) => skill.name), ['alpha'])
  state.scope = { ...GLOBAL }
  assert.deepEqual(selectors.filteredSkills(state), [])
})

test('DSH filters stack source, disabled/override and search; summary uses metadata only', () => {
  const state = makeState(WORKSPACE)
  state.catalog = {
    status: 'ready',
    result: {
      scannedAt: '',
      skills: [
        dshGlobal(),
        dshGlobal({ name: 'beta', description: '用户级', source: 'user-dsh', provider: 'user', policyFrom: 'workspace', disabled: true }),
        dshGlobal({ name: 'gamma', description: 'third', source: 'custom', provider: 'plugin', policyFrom: 'workspace' }),
      ],
      errors: [],
    },
    error: null,
  }
  assert.deepEqual(selectors.filteredDshSkills(state).map((skill) => skill.name), ['alpha', 'beta', 'gamma'])
  assert.deepEqual(selectors.dshCatalogSummary(state), {
    total: 3,
    enabled: 2,
    tokens: tokenEstimate('alpha dsh alpha') + tokenEstimate('beta 用户级') + tokenEstimate('gamma third'),
  })
  assert.deepEqual([...selectors.dshSourceOptions(state)].sort(), ['oh-my-dsh', '用户级 .dsh', '插件注册'].sort())

  state.dshSourceFilter = '用户级 .dsh'
  assert.deepEqual(selectors.filteredDshSkills(state).map((skill) => skill.name), ['beta'])
  state.dshSourceFilter = 'all'
  state.skillFilter = 'disabled'
  assert.deepEqual(selectors.filteredDshSkills(state).map((skill) => skill.name), ['beta'])
  state.skillFilter = 'override'
  assert.deepEqual(selectors.filteredDshSkills(state).map((skill) => skill.name), ['beta', 'gamma'])
  state.q.skill = 'third'
  assert.deepEqual(selectors.filteredDshSkills(state).map((skill) => skill.name), ['gamma'])
})

test('copyDshSkillsToWorkspace copies unique names in order and keeps failures checked', async () => {
  const state = makeState(WORKSPACE, [], [workspaceGroup()], { 'workspace:ws-1': 'g1' })
  state.catalog = {
    status: 'ready',
    result: {
      scannedAt: '',
      skills: [dshGlobal(), dshGlobal({ name: 'beta', description: 'beta desc', source: 'user-dsh', provider: 'user' })],
      errors: [],
    },
    error: null,
  }
  state.dshSel = ['beta', 'alpha', 'beta']
  const seen: string[] = []
  const h = harness(state, {
    getDshSkill: async (name) => {
      seen.push(name)
      return { skill: dshDetail({ name, description: name, content: name + ' BODY', raw: '---\nname: ' + name + '\n---\n\n' + name + ' BODY' }), errors: [] }
    },
  })
  await h.actions.copyDshSkillsToWorkspace(state.dshSel)
  assert.deepEqual(seen.filter((name, index) => seen.indexOf(name) === index), ['beta', 'alpha'])
  const saves = h.commands.filter((command) => command.type === 'skill.save') as Array<{ skill: Skill }>
  assert.deepEqual(saves.map((command) => command.skill.name), ['beta', 'alpha'])
  assert.equal(h.commands.filter((command) => command.type === 'group.save').length, 2)
  assert.deepEqual(h.state.dshSel, [])
  assert.ok(h.state.toasts.some((item) => item.msg === '复制完成：成功 2 个，失败 0 个'))
})

test('copyDshSkillsToWorkspace continues after one failure and leaves it selected', async () => {
  const state = makeState(WORKSPACE, [], [workspaceGroup()], { 'workspace:ws-1': 'g1' })
  state.catalog = {
    status: 'ready',
    result: {
      scannedAt: '',
      skills: [dshGlobal(), dshGlobal({ name: 'beta', description: 'beta desc', source: 'user-dsh', provider: 'user' })],
      errors: [],
    },
    error: null,
  }
  state.dshSel = ['alpha', 'beta']
  const h = harness(state, {
    getDshSkill: async (name) => name === 'beta'
      ? { errors: ['boom'] }
      : { skill: dshDetail({ name, content: name + ' BODY' }), errors: [] },
  })
  await h.actions.copyDshSkillsToWorkspace(state.dshSel)
  assert.equal(h.commands.filter((command) => command.type === 'skill.save').length, 1)
  assert.deepEqual(h.state.dshSel, ['beta'])
  assert.ok(h.state.toasts.some((item) => item.msg.includes('成功 1 个，失败 1 个')))
})

test('copyDshSkillsToWorkspace refuses a non-workspace scope with zero commands', async () => {
  const state = makeState(GLOBAL)
  state.catalog = {
    status: 'ready',
    result: { scannedAt: '', skills: [dshGlobal()], errors: [] },
    error: null,
  }
  state.dshSel = ['alpha']
  const h = harness(state)
  await h.actions.copyDshSkillsToWorkspace(state.dshSel)
  assert.equal(h.commands.length, 0)
  assert.deepEqual(h.state.dshSel, ['alpha'])
  assert.ok(h.state.toasts.some((item) => item.msg.includes('请先切换到目标工作区')))
})

test('saveSkill rejects text over 800000 bytes before building a command', async () => {
  const h = harness(makeState(WORKSPACE, [globalSkill()]))
  h.actions.setSkillDraft('alpha', { text: 'x'.repeat(800001) })
  await h.actions.saveSkill('alpha')
  assert.equal(h.commands.length, 0)
  assert.equal(h.state.skillDrafts.alpha?.text.length, 800001)
  assert.ok(h.state.toasts.some((item) => item.msg.includes('技能正文超过 800000 字节')))
})

test('openDshPolicyConfirm refuses to write when the selected detail belongs to another scope', () => {
  const state = makeState(WORKSPACE)
  state.selected.skill = { kind: 'skill', name: 'alpha', dsh: true, policyScope: GLOBAL }
  const h = harness(state)
  const modalActions = createModalActions(h.ctx)
  modalActions.openDshPolicyConfirm('alpha', 'user-dsh', 'off')
  assert.equal(h.state.modal, null)
  assert.equal(h.commands.length, 0)
  const msg = h.state.toasts.map((item) => item.msg).join('\n')
  assert.ok(msg.includes('切换作用域后才能修改该 DSH 技能策略'))
  assert.ok(msg.includes('全局'))
  assert.ok(msg.includes('工作区 · repo'))
})

test('openDshPolicyConfirm opens the confirm modal for the current scope or an unbound detail', () => {
  const localState = makeState(WORKSPACE)
  localState.selected.skill = { kind: 'skill', name: 'alpha', dsh: true, policyScope: WORKSPACE }
  const local = harness(localState)
  createModalActions(local.ctx).openDshPolicyConfirm('alpha', 'user-dsh', 'off')
  assert.deepEqual(local.state.modal, { type: 'dshPolicyConfirm', name: 'alpha', source: 'user-dsh', next: 'off' })

  const plainState = makeState(WORKSPACE)
  plainState.selected.skill = { kind: 'skill', name: 'alpha', dsh: true }
  const plain = harness(plainState)
  createModalActions(plain.ctx).openDshPolicyConfirm('alpha', 'user-dsh', 'inherit')
  assert.deepEqual(plain.state.modal, { type: 'dshPolicyConfirm', name: 'alpha', source: 'user-dsh', next: 'inherit' })
})
