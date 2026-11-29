import type { Actions, GroupActivationInput, PolicySaveResult, ResourceRef, Scope, SkillPolicyEntry } from '../../contracts'
import { activationImpact, buildActivationGroup } from '../../../shared/group'
import { formatHostError } from '../../model/hostErrors'
import { sameScope, scopeKey, selectors } from '../../model/selectors'
import type { ActionContext } from '../action-context'
import { applyBootstrap } from '../state'
import { currentGroupOf, findGroup } from '../helpers'

function defaultPromptRef(s: Parameters<typeof selectors.promptCatalog>[0]): ResourceRef | null {
  const catalog = selectors.promptCatalog(s)
  if (catalog.sections[0]) return { kind: 'section', name: catalog.sections[0].name }
  if (catalog.contexts[0]) return { kind: 'context', name: catalog.contexts[0].name }
  if (catalog.tools[0]) return { kind: 'tool', name: catalog.tools[0].name }
  const custom = selectors.customsOf(s.customs, s.scope, s.meta)[0]
  return custom ? { kind: 'custom', id: custom.id } : null
}

/** 策略写入是写命令的一部分：由 AppViewModel 实现，action 层不直接碰宿主。 */
export interface PolicyWriter {
  savePolicies(entries: SkillPolicyEntry[], groupKey?: string): Promise<PolicySaveResult>
}

export function createNavigationActions(
  ctx: ActionContext & PolicyWriter,
): Pick<Actions, 'setScope' | 'setTab' | 'setActive' | 'setEffectiveGroup' | 'confirmActivateGroup' | 'editInGroup' | 'clearGroupFocus' | 'inheritGroup' | 'setNone' | 'openDetail' | 'closeDetail' | 'selectResource'> {
  const { mutate, getState, host, sync, syncMany, savePolicies, pushToast, toast } = ctx

  /**
   * 草稿（含名称）→ 策略草稿 → 设为生效，三步依次落盘；全部成功后才切换生效组。
   * 任一步失败即停止：不切换、不吞失败，已落盘的部分如实保留。
   */
  const activate = async (
    id: string,
    input?: GroupActivationInput,
    policies: SkillPolicyEntry[] = [],
  ): Promise<boolean> => {
    const before = getState()
    const source = findGroup(before, id)
    if (!source) return false
    const prevActive = { ...before.active }
    const activeKey = scopeKey(source.scope)
    const hasPrev = Object.prototype.hasOwnProperty.call(before.activeGroup, activeKey)
    const prev = before.activeGroup[activeKey]
    const draftKey = selectors.draftId(source)
    const draft = before.drafts[draftKey]
    const items = (Array.isArray(draft) ? draft : source.items).map((it) => ({ kind: it.kind, name: it.name }))
    const name = (input?.name ?? source.name).trim() || '未命名配置集'
    const next = buildActivationGroup({ ...source, name }, items)
    const changed = Array.isArray(draft) || name !== source.name
    if (changed) {
      const saved = await syncMany(
        [{ type: 'group.save', scope: next.scope, group: next, name: next.name }],
        { continueOnError: false },
      )
      if (saved.failed.length) {
        toast('保存并设为生效失败：配置集未保存（' + formatHostError(saved.failed[0]?.error) + '）')
        return false
      }
      mutate((s) => {
        const g = findGroup(s, id)
        if (!g) return
        g.name = next.name
        g.items = next.items.map((it) => ({ kind: it.kind, name: it.name }))
        s.saved[g.id] = JSON.stringify(g.items)
        delete s.drafts[draftKey]
      })
    }
    if (policies.length) {
      const result = await savePolicies(policies)
      if (result.error !== null) {
        toast('保存并设为生效失败：技能策略未保存（' + result.error + '）')
        return false
      }
    }
    const activated = await syncMany(
      [{ type: 'group.activate', scope: source.scope, group: next, name: next.name }],
      { continueOnError: false },
    )
    if (activated.failed.length) {
      toast('设为生效失败：' + formatHostError(activated.failed[0]?.error))
      return false
    }
    mutate((s) => {
      const g = findGroup(s, id)
      if (!g) return
      s.activeGroup[activeKey] = id
      s.active = { kind: 'group', id }
      s.detail = null
      s.groupFocus = null
      delete s.groupNameDrafts[draftKey]
      delete s.groupPolicyDrafts[draftKey]
      pushToast(s, (changed ? '已保存并设为生效：' : '已设为生效：') + (g.name || '未命名配置集'), '撤销', async () => {
        // 撤销必须落盘：按原状态恢复继承 / 显式不使用 / 原生效组，而不是只改内存。
        const scope = { ...source.scope }
        const command = !hasPrev
          ? { type: 'group.inherit', scope }
          : prev === ''
            ? { type: 'group.none', scope }
            : { type: 'group.effective', scope, groupId: prev }
        const result = await syncMany([command], { continueOnError: false })
        if (result.failed.length) throw new Error(formatHostError(result.failed[0]?.error))
        mutate((p) => {
          if (hasPrev) p.activeGroup[activeKey] = prev
          else delete p.activeGroup[activeKey]
          p.active = { ...prevActive }
          p.detail = null
          p.groupFocus = null
        })
      }, 6000)
    })
    return true
  }

  /** 切换作用域；未保存的技能/源文件编辑会先拦下，确认放弃后才清草稿并加载新作用域。 */
  const switchScope = (scope: Scope, discard = false): void => {
    const before = getState()
    if (!discard && (selectors.hasUnsavedSkillEdits(before) || selectors.hasUnsavedSourceEdit(before))) {
      mutate((s) => {
        pushToast(s, '当前作用域有未保存的技能编辑，切换会丢失', '放弃并切换', () => { switchScope({ ...scope }, true) }, 6000)
      })
      return
    }
    mutate((s) => {
      s.scope = { ...scope }
      s.detail = null
      s.selected = { prompt: null, skill: null, mcp: null }
      s.catalog = { status: 'idle' }
      s.dshDoc = { status: 'idle' }
      s.storeLocks = { status: 'idle', locks: [], error: null, clearingKey: null }
      s.skillDrafts = {}
      s.sourceState = { status: 'idle' }
      const gid = s.activeGroup[scopeKey(scope)]
      s.active = { kind: 'group', id: gid && s.groups.some((g) => g.id === gid && sameScope(g.scope, scope)) ? gid : null }
      if (scope.kind === 'workspace' && scope.id) {
        const ws = s.meta.workspaces.find((w) => w.id === scope.id)
        if (ws && ws.trusted === false && !s.modal) {
          s.modal = { type: 'workspaceTrust', wsId: ws.id }
        }
      }
    })
    if (host.load) {
      const ws = getState().meta.workspaces.find((w) => w.id === scope.id)
      void host
        .load(scope, ws?.path ?? '')
        .then((bootstrap) => {
          mutate((s) => { Object.assign(s, applyBootstrap(s, bootstrap)) })
        })
        .catch((err: unknown) => {
          toast('读取作用域失败：' + formatHostError(err))
        })
    }
  }

  const selectResource = (ref: ResourceRef, discard = false): void => {
    const state = getState()
    const current = state.selected.skill
    const currentDsh = current?.kind === 'skill' && current.dsh === true ? current.name : null
    const nextDsh = ref.kind === 'skill' && ref.dsh === true ? ref.name : null
    if (!discard && nextDsh && nextDsh !== currentDsh && selectors.hasUnsavedSourceEdit(state)) {
      mutate((s) => pushToast(s, '当前 DSH 技能有未保存的源文件编辑，切换会丢弃这些修改', '放弃并切换', () => {
        try { selectResource(ref, true) } catch (err) {
          toast('切换技能失败：' + formatHostError(err))
        }
      }, 6000))
      return
    }
    mutate((s) => {
      s.detail = null
      if (ref.kind === 'skill') s.selected.skill = ref
      else if (ref.kind === 'mcp') s.selected.mcp = ref
      else s.selected.prompt = ref
    })
  }

  return {
    setScope: switchScope,
    selectResource,
    setTab(tab) {
      mutate((s) => {
        s.tab = tab
        s.detail = null
        s.groupFocus = null
        if (tab === 'manage') {
          const own = selectors.groupsOf(s.groups, s.scope, s.meta)
          const selected = s.active.kind === 'group' ? own.find((g) => g.id === s.active.id) : undefined
          if (!selected) {
            const effId = s.activeGroup[scopeKey(s.scope)]
            const eff = effId ? own.find((g) => g.id === effId) : undefined
            s.active = { kind: 'group', id: eff ? eff.id : (own[0]?.id ?? null) }
          }
          return
        }
        if (tab === 'prompt' && !s.selected.prompt) s.selected.prompt = defaultPromptRef(s)
        if (tab === 'skill' && !s.selected.skill) {
          const skill = selectors.visibleSkills(s)[0]
          s.selected.skill = skill ? { kind: 'skill', name: skill.name } : null
        }
        if (tab === 'mcp' && !s.selected.mcp) {
          const server = selectors.visibleServers(s)[0]
          s.selected.mcp = server ? { kind: 'mcp', name: server.name } : null
        }
      })
    },
    setActive(kind, id) {
      mutate((s) => {
        s.detail = null
        s.groupFocus = null
        s.active = { kind, id }
      })
    },
    async setEffectiveGroup(id, input, policies) {
      const before = getState()
      const source = findGroup(before, id)
      if (!source) return false
      const draft = before.drafts[selectors.draftId(source)]
      const items = (Array.isArray(draft) ? draft : source.items).map((it) => ({ kind: it.kind, name: it.name }))
      const name = (input?.name ?? source.name).trim() || '未命名配置集'
      const impact = activationImpact(buildActivationGroup({ ...source, name }, items))
      if (impact.emptyGroup || impact.noSections || impact.noTools) {
        mutate((s) => {
          s.modal = { type: 'groupActivate', groupId: id, name, ...(policies?.length ? { policies } : {}) }
        })
        return false
      }
      return activate(id, { name }, policies)
    },
    async confirmActivateGroup(id) {
      const m = getState().modal
      const input = m?.type === 'groupActivate' ? { name: m.name } : undefined
      const policies = m?.type === 'groupActivate' ? m.policies : undefined
      mutate((s) => { s.modal = null })
      return activate(id, input, policies)
    },
    editInGroup(kind, name) {
      const group = currentGroupOf(getState())
      if (!group) {
        toast('当前作用域没有自己的配置集；请先新建配置集，或切换到配置集所属作用域')
        return
      }
      mutate((s) => {
        s.tab = 'manage'
        s.detail = null
        s.active = { kind: 'group', id: group.id }
        s.groupFocus = { kind, name, nonce: Date.now() }
      })
    },
    clearGroupFocus() {
      mutate((s) => { s.groupFocus = null })
    },
    inheritGroup() {
      mutate((s) => {
        const key = scopeKey(s.scope)
        delete s.activeGroup[key]
        s.active = { kind: 'group', id: null }
        s.detail = null
        s.groupFocus = null
        pushToast(s, '已恢复继承（沿用下层配置集）')
      })
      sync({ type: 'group.inherit', scope: getState().scope })
    },
    setNone() {
      mutate((s) => {
        s.activeGroup[scopeKey(s.scope)] = ''
        s.active = { kind: 'group', id: null }
        s.detail = null
        s.groupFocus = null
        pushToast(s, '本层已声明不使用配置集（阻断继承）')
      })
      sync({ type: 'group.none', scope: getState().scope })
    },
    openDetail(detail) { mutate((s) => { s.detail = detail }) },
    closeDetail() { mutate((s) => { s.detail = null }) },
  }
}
