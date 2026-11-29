import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type {
  AppState,
  Bootstrap,
  CopyStrings,
  HostPort,
  Scope,
  SkillPolicyEntry,
  WorkspaceTrustModal,
} from '../../../src/UI/contracts'
import type { ActionContext, SyncOptions, SyncResult } from '../../../src/UI/viewmodel/action-context'
import { createModalActions } from '../../../src/UI/viewmodel/actions/modals'
import { createNavigationActions, type PolicyWriter } from '../../../src/UI/viewmodel/actions/navigation'
import { createResourceActions } from '../../../src/UI/viewmodel/actions/resources'
import { cloneState, makeInitialState } from '../../../src/UI/viewmodel/state'
import { AppViewModelProvider } from '../../../src/UI/viewmodel/useAppViewModel'
import ScopeRail from '../../../src/UI/view/components/ScopeRail'

const GLOBAL: Scope = { kind: 'global', id: null }
const WORKSPACE: Scope = { kind: 'workspace', id: 'ws-1' }

const WORKSPACES: Bootstrap['workspaces'] = [
  { id: 'ws-1', title: 'repo', path: 'E:/repo', trusted: false, current: true },
  { id: 'ws-2', title: 'other', path: 'E:/other', trusted: true },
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

function makeState(modal: AppState['modal'] = null): AppState {
  const state = makeInitialState({ ...EMPTY })
  state.scope = { ...GLOBAL }
  state.modal = modal
  // meta 在 cloneState 里按引用复用；每个用例必须有自己的工作区副本，避免信任状态互相污染。
  state.meta = {
    ...state.meta,
    workspaces: state.meta.workspaces.map((workspace) => ({ ...workspace })),
    sections: [...state.meta.sections],
  }
  return state
}

interface HarnessOptions {
  readonly syncMany?: (commands: Record<string, unknown>[], opts?: SyncOptions) => Promise<SyncResult>
}

function harness(initial: AppState, options: HarnessOptions = {}) {
  let state = initial
  const commands: Record<string, unknown>[] = []
  const syncOptions: Array<SyncOptions | undefined> = []
  const mutate = (fn: (s: AppState) => void) => {
    const next = cloneState(state)
    fn(next)
    state = next
  }
  const toast = (message: string) => mutate((s) => { s.toasts.push({ id: s.toasts.length + 1, msg: message }) })
  const host: HostPort = {
    bootstrap: () => ({ ...EMPTY }),
    testConnection: async () => ({ status: 'connected', tools: [], message: '', toast: '' }),
  }
  const ctx: ActionContext & PolicyWriter = {
    getState: () => state,
    mutate,
    host,
    sync: (command) => { commands.push(command) },
    syncMany: async (list, opts) => {
      commands.push(...list)
      syncOptions.push(opts)
      return options.syncMany
        ? options.syncMany(list, opts)
        : { applied: list.length, failed: [], scopeChanged: false }
    },
    savePolicies: async (entries: SkillPolicyEntry[]) => ({ saved: entries, error: null }),
    pushToast: (s, message, label) => {
      const id = s.toasts.length + 1
      s.toasts.push({ id, msg: message, undoLabel: label })
      return id
    },
    toast,
  }
  const actions = {
    ...createModalActions(ctx),
    ...createNavigationActions(ctx),
    ...createResourceActions(ctx),
  }
  return {
    actions,
    get state() { return state },
    commands,
    syncOptions,
    messages: () => state.toasts.map((item) => item.msg),
  }
}

test('trustWorkspace 只有 trust.set 落盘成功后才置为已信任并关闭弹窗', async () => {
  const h = harness(makeState({ type: 'workspaceTrust', wsId: 'ws-1' }))
  const ok = await h.actions.trustWorkspace('ws-1')
  assert.equal(ok, true)
  assert.equal(h.state.meta.workspaces[0].trusted, true)
  assert.equal(h.state.modal, null)
  assert.deepEqual(h.commands, [{ type: 'trust.set', workspaceId: 'ws-1', trusted: true }])
  assert.equal(h.syncOptions[0]?.continueOnError, false)
  assert.ok(h.messages().some((m) => m.includes('已信任工作区 repo')))
})

test('trustWorkspace 落盘失败时保持未信任与弹窗，并报告原因', async () => {
  const h = harness(makeState({ type: 'workspaceTrust', wsId: 'ws-1' }), {
    syncMany: async () => ({
      applied: 0,
      failed: [{ index: 0, command: 'trust.set', error: 'E_TRUST: workspace is not trusted' }],
      scopeChanged: false,
    }),
  })
  const ok = await h.actions.trustWorkspace('ws-1')
  assert.equal(ok, false)
  assert.equal(h.state.meta.workspaces[0].trusted, false)
  const modal = h.state.modal as WorkspaceTrustModal | null
  assert.equal(modal?.type, 'workspaceTrust')
  assert.equal(modal?.wsId, 'ws-1')
  const messages = h.messages()
  assert.ok(messages.some((m) => m.includes('信任失败') && m.includes('E_TRUST')))
  assert.ok(!messages.some((m) => m.includes('已信任工作区')))
})

test('revokeWorkspaceTrust 只有 trust.set 落盘成功后才进入受限态', async () => {
  const state = makeState()
  state.meta.workspaces[0].trusted = true
  const h = harness(state)
  const ok = await h.actions.revokeWorkspaceTrust('ws-1')
  assert.equal(ok, true)
  assert.equal(h.state.meta.workspaces[0].trusted, false)
  assert.deepEqual(h.commands, [{ type: 'trust.set', workspaceId: 'ws-1', trusted: false }])
  assert.equal(h.syncOptions[0]?.continueOnError, false)
  assert.ok(h.messages().some((m) => m.includes('已撤销对工作区 repo 的信任')))
})

test('revokeWorkspaceTrust 落盘失败时保持已信任并报告原因', async () => {
  const state = makeState()
  state.meta.workspaces[0].trusted = true
  const h = harness(state, {
    syncMany: async () => ({
      applied: 0,
      failed: [{ index: 0, command: 'trust.set', error: 'E_TRUST: write failed' }],
      scopeChanged: false,
    }),
  })
  const ok = await h.actions.revokeWorkspaceTrust('ws-1')
  assert.equal(ok, false)
  assert.equal(h.state.meta.workspaces[0].trusted, true)
  assert.ok(h.messages().some((m) => m.includes('撤销信任失败') && m.includes('E_TRUST')))
})

test('declineTrust 只关弹窗且不写门禁；再次 setScope 仍打开信任确认', () => {
  const h = harness(makeState({ type: 'workspaceTrust', wsId: 'ws-1' }))
  h.actions.declineTrust('ws-1')
  assert.equal(h.state.modal, null)
  assert.equal('trustDeclined' in h.state, false)
  assert.ok(h.messages().some((m) => m.includes('可随时点击左栏该工作区重新打开信任确认')))

  h.actions.setScope(WORKSPACE)
  const modal = h.state.modal as WorkspaceTrustModal | null
  assert.equal(modal?.type, 'workspaceTrust')
  assert.equal(modal?.wsId, 'ws-1')
})

test('未信任工作区在已有其他弹窗时不被信任提示覆盖', () => {
  const h = harness(makeState({ type: 'serverForm', editing: '' }))
  h.actions.setScope(WORKSPACE)
  const modal = h.state.modal
  assert.equal(modal?.type, 'serverForm')
})

test('ScopeRail 为未信任工作区提供信任入口，且入口打开同一 workspaceTrust 弹窗', () => {
  const host: HostPort = {
    bootstrap: () => ({ ...EMPTY }),
    testConnection: async () => ({ status: 'connected', tools: [], message: '', toast: '' }),
  }
  const html = renderToStaticMarkup(createElement(AppViewModelProvider, { host },
    createElement(ScopeRail)))
  assert.match(html, /data-trust-open/)
  assert.match(html, />信任<\/button>/)
  assert.match(html, /data-trust-revoke/)
  assert.match(html, />撤销信任<\/button>/)
  assert.match(html, /data-scope="workspace" data-id="ws-1"/)

  const h = harness(makeState())
  h.actions.openModal({ type: 'workspaceTrust', wsId: 'ws-1' })
  assert.deepEqual(h.state.modal, { type: 'workspaceTrust', wsId: 'ws-1' })
})
