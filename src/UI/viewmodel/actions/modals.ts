import type { Actions, McpServer, Scope, StoreLockInspection } from '../../contracts'
import { formatHostError } from '../../model/hostErrors'
import { sameScope, scopeCrumb, scopeKey } from '../../model/selectors'
import type { ActionContext } from '../action-context'
import { copyServer, currentDef, mergeSecrets, resolveServer, resolveSkill } from '../helpers'

export function createModalActions(
  ctx: ActionContext,
): Pick<Actions, 'openModal' | 'closeModal' | 'updateModal' | 'openSkillAdd' | 'openMigrate' | 'runMigrate' | 'openDshPolicyConfirm' | 'openSkillGlobalSave' | 'openStoreLocks' | 'refreshStoreLocks' | 'clearStoreLock' | 'openServerForm' | 'saveServer' | 'openRaw' | 'rawSave' | 'trustWorkspace' | 'declineTrust'> {
  const { mutate, getState, sync, syncMany, pushToast, toast, host } = ctx

  const refreshStoreLocks = async (): Promise<void> => {
    const state = getState()
    const scope = { ...state.scope }
    const key = scopeKey(scope)
    if (!host.listStoreLocks) {
      mutate((s) => {
        if (scopeKey(s.scope) !== key) return
        s.storeLocks = {
          status: 'error',
          locks: [],
          error: '宿主未提供存储锁诊断接口',
          clearingKey: null,
        }
      })
      return
    }
    mutate((s) => {
      if (scopeKey(s.scope) !== key) return
      s.storeLocks = { ...s.storeLocks, status: 'loading', error: null }
    })
    try {
      const locks = await host.listStoreLocks(scope)
      mutate((s) => {
        if (scopeKey(s.scope) !== key) return
        s.storeLocks = { status: 'ready', locks, error: null, clearingKey: null }
      })
    } catch (error) {
      mutate((s) => {
        if (scopeKey(s.scope) !== key) return
        s.storeLocks = {
          status: 'error',
          locks: [],
          error: formatHostError(error),
          clearingKey: null,
        }
      })
    }
  }

  return {
    openModal(modal) { mutate((s) => { s.modal = modal }) },
    openDshPolicyConfirm(name, source, next) {
      const state = getState()
      const selected = state.selected.skill
      if (
        selected?.kind === 'skill' &&
        selected.name === name &&
        selected.policyScope &&
        !sameScope(selected.policyScope, state.scope)
      ) {
        toast(
          '切换作用域后才能修改该 DSH 技能策略：详情来自 ' +
            scopeCrumb(selected.policyScope, state.meta) +
            '，当前是 ' +
            scopeCrumb(state.scope, state.meta),
        )
        return
      }
      mutate((s) => { s.modal = { type: 'dshPolicyConfirm', name, source, next } })
    },
    openSkillGlobalSave(name) {
      const state = getState()
      if (!state.skills.some((skill) => skill.name === name && skill.scope === 'global')) {
        toast('全局技能不存在：' + name)
        return
      }
      mutate((s) => { s.modal = { type: 'skillGlobalSave', name } })
    },
    openStoreLocks() {
      mutate((s) => { s.modal = { type: 'storeLocks' } })
      void refreshStoreLocks()
    },
    refreshStoreLocks,
    async clearStoreLock(lock: StoreLockInspection) {
      const key = lock.kind + ':' + (lock.id ?? '')
      if (!host.clearStoreLock) {
        toast('宿主未提供存储锁清理接口')
        return false
      }
      mutate((s) => {
        s.storeLocks = { ...s.storeLocks, clearingKey: key }
      })
      try {
        const result = await host.clearStoreLock(lock.kind, lock.id, lock.fingerprint)
        await refreshStoreLocks()
        toast(result.cleared ? '已清理残留存储锁' : '锁文件已不存在，未做修改')
        return true
      } catch (error) {
        toast('清理存储锁失败：' + formatHostError(error))
        return false
      } finally {
        mutate((s) => {
          if (s.storeLocks.clearingKey === key) {
            s.storeLocks = { ...s.storeLocks, clearingKey: null }
          }
        })
      }
    },
    closeModal() { mutate((s) => { s.modal = null }) },
    updateModal(patch) { mutate((s) => { if (s.modal) s.modal = { ...s.modal, ...patch } as typeof s.modal }) },
    openSkillAdd() { mutate((s) => { s.modal = { type: 'skillAdd' } }) },
    openMigrate(preselect) {
      mutate((s) => { s.modal = { type: 'migrate', target: '', checked: preselect || [] } })
    },
    async runMigrate() {
      const state = getState()
      const m = state.modal
      if (!m || m.type !== 'migrate') return
      if (!m.target) { toast('请选择目标工作区'); return }
      if (!m.checked.length) { toast('请至少选择一个技能'); return }
      const ws = state.meta.workspaces.find((w) => w.id === m.target)
      if (!ws) { toast('目标工作区不存在，未复制任何技能'); return }
      // 未信任的工作区宿主会拒绝写入：先明确拒绝，一条命令也不发。
      if (!ws.trusted) { toast('目标工作区未信任，未复制任何技能：' + ws.title); return }
      const commands: Record<string, unknown>[] = []
      const names: string[] = []
      const skipped: string[] = []
      m.checked.forEach((name) => {
        const base = resolveSkill(state, name)
        if (!base) return
        if (state.skills.some((x) => x.name === name && x.scope === 'workspace' && x.wsId === m.target)) {
          skipped.push(name)
          return
        }
        const from = base.scope === 'global'
          ? { kind: 'global', id: null }
          : { kind: 'workspace', id: base.wsId ?? null }
        commands.push({ type: 'skill.copy', from, to: { kind: 'workspace', id: m.target }, names: [name] })
        names.push(name)
      })
      if (!commands.length) {
        mutate((s) => { s.modal = null; s.skillSel = [] })
        toast(skipped.length
          ? '目标工作区已有同名技能，未复制：' + skipped.join('、')
          : '没有可复制的技能，未复制任何技能')
        return
      }
      const result = await syncMany(commands, { continueOnError: true })
      const errors = new Map<number, string>()
      result.failed.forEach((failure) => { errors.set(failure.index, formatHostError(failure.error)) })
      const failedItems = names
        .map((name, index) => ({ name, error: errors.get(index) }))
        .filter((item): item is { name: string; error: string } => item.error !== undefined)
      const copied = commands.length - failedItems.length
      mutate((s) => { s.modal = null; s.skillSel = [] })
      let msg = '已复制 ' + copied + ' 项到 ' + ws.title
      if (failedItems.length) {
        msg += '；失败 ' + failedItems.length + ' 项：' +
          failedItems.map((item) => item.name + '（' + item.error + '）').join('、')
      }
      if (skipped.length) msg += '；跳过 ' + skipped.length + ' 项同名：' + skipped.join('、')
      toast(msg)
    },
    openServerForm(srv, isNew) {
      mutate((s) => {
        s.modal = { type: 'serverForm', editing: isNew || !srv ? '' : srv.name }
      })
    },
    saveServer(input, editing) {
      let saved: McpServer | null = null
      mutate((s) => {
        const modal = s.modal
        if (!modal || modal.type !== 'serverForm') return
        const name = input.serverName.trim()
        const local = editing ? currentDef(s.servers, s, editing) : null
        const base = local || (editing ? resolveServer(s, editing) : null)
        if (editing && !base) return
        const collision = currentDef(s.servers, s, name)
        if (collision && collision.name !== editing) {
          s.modal = { ...modal, error: '当前作用域已有同名服务器：' + name }
          return
        }
        let target: McpServer | null = local
        if (!target) {
          if (s.scope.kind === 'workspace' && base) {
            target = { ...copyServer(base), scope: 'workspace', wsId: s.scope.id ?? undefined }
            s.servers.push(target)
          } else if (s.scope.kind === 'workspace') {
            target = {
              name, label: name, scope: 'workspace', wsId: s.scope.id ?? undefined,
              status: 'disconnected', transport: input.transport, tokens: 0, auth: input.authMode,
              enabled: true, tools: [], instructions: '',
            }
            s.servers.push(target)
          } else {
            target = {
              name, label: name, scope: 'global', status: 'disconnected', transport: input.transport,
              tokens: 0, auth: input.authMode, enabled: true, tools: [], instructions: '',
            }
            s.servers.push(target)
          }
        }
        if (!target) return
        target.name = name
        target.label = name
        target.transport = input.transport
        target.auth = input.authMode
        if (input.transport === 'http') {
          target.url = input.url
          delete target.command
          delete target.args
          delete target.cwd
        } else {
          target.command = input.command
          target.args = input.args
          target.cwd = input.cwd || undefined
          delete target.url
        }
        target.env = input.transport === 'stdio' ? mergeSecrets(target.env, input.env) : {}
        target.envKeys = Object.keys(target.env)
        target.headers = input.transport === 'http' ? mergeSecrets(target.headers, input.headers) : {}
        target.headerKeys = Object.keys(target.headers)
        target.toolCallTimeoutMs = input.toolCallTimeoutMs
        target.failOnStartupError = input.failOnStartupError
        target.reconnect = input.reconnect
        if (input.authMode === 'oauth') target.oauth = target.oauth ?? false
        else delete target.oauth
        if (editing && editing !== name) {
          for (const group of s.groups) {
            if (group.scope.kind !== s.scope.kind || group.scope.id !== s.scope.id) continue
            group.items = group.items.map((it) => (it.kind === 'mcp' && it.name === editing ? { kind: 'mcp', name } : it))
          }
          if (s.selected.mcp?.kind === 'mcp' && s.selected.mcp.name === editing) s.selected.mcp = { kind: 'mcp', name }
        }
        if (!local && !editing) {
          s.selected.mcp = { kind: 'mcp', name }
          pushToast(s, '已添加 ' + name + '，点「测试连接」拉工具清单')
        } else {
          pushToast(s, '已保存 ' + name + s.copy.serverSaved + (target.scope === 'workspace' ? '（当前工作区覆盖）' : ''))
        }
        saved = { ...target, tools: target.tools.map((t) => ({ ...t })) }
        s.modal = null
      })
      if (saved) {
        const s = getState()
        const scope: Scope = s.scope
        sync({ type: 'mcp.save', scope, server: saved })
      }
    },
    openRaw(srv) {
      const yaml = 'kind: mcp-server\nserverName: ' + srv.name + '\ntransport: ' + srv.transport + '\n' +
        (srv.transport === 'stdio'
          ? 'command: npx\nargs:\n  - -y\n  - @modelcontextprotocol/server-github\n'
          : 'url: https://api.github.com/mcp\nheaders:\n  Authorization: Bearer <token>\n') +
        'toolCallTimeoutMs: 60000\nmaxInstructionBytes: 8192'
      mutate((s) => { s.modal = { type: 'raw', serverName: srv.name, text: yaml } })
    },
    rawSave() { mutate((s) => { s.modal = null; pushToast(s, s.copy.rawSaved) }) },
    async trustWorkspace(wsId) {
      const result = await syncMany(
        [{ type: 'trust.set', workspaceId: wsId, trusted: true }],
        { continueOnError: false },
      )
      if (result.failed.length) {
        toast('信任失败：' + formatHostError(result.failed[0]?.error))
        return false
      }
      mutate((s) => {
        const ws = s.meta.workspaces.find((w) => w.id === wsId)
        if (ws) ws.trusted = true
        s.modal = null
        pushToast(s, '已信任工作区 ' + (ws ? ws.title : wsId))
      })
      return true
    },
    declineTrust() {
      mutate((s) => {
        s.modal = null
        pushToast(s, '已保持受限访问；可随时点击左栏该工作区重新打开信任确认')
      })
    },
  }
}
