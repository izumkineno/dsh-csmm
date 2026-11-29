import type { Actions, CustomPrompt, Group, GroupItem, SkillPolicyEntry } from '../../contracts'
import { formatHostError } from '../../model/hostErrors'
import { scopeKey, selectors } from '../../model/selectors'
import type { ActionContext } from '../action-context'
import { buildActivationGroup } from '../../../shared/group'
import { ensureDraftItems, ensureServer, findGroup, uniqueGroupName } from '../helpers'

export function createLibraryActions(
  ctx: ActionContext,
): Pick<Actions, 'newGroup' | 'newCustom' | 'setQuery' | 'setToolQuery' | 'toggleSkillCheck' | 'setSkillSel' | 'setShowPlugin' | 'ensureDraft' | 'toggleDraftCheck' | 'addDraftItem' | 'saveGroup' | 'revertGroup' | 'setGroupNameDraft' | 'setGroupPolicyDraft' | 'setCustomDraft' | 'saveCustom' | 'toggleCustom' | 'revertCustom' | 'deleteItem'> {
  const { mutate, getState, sync, syncMany, pushToast, toast } = ctx
  return {
    newGroup() {
      mutate((s) => {
        const g: Group = { id: 'g' + Date.now(), name: uniqueGroupName(s), scope: { ...s.scope }, enabled: true, items: [] }
        s.groups.push(g)
        s.active = { kind: 'group', id: g.id }
        s.detail = null
        pushToast(s, '已创建配置集（尚未生效，可编辑后设为生效）')
      })
    },
    newCustom() {
      mutate((s) => {
        const n = selectors.customsOf(s.customs, s.scope, s.meta).length + 1
        const c: CustomPrompt = { id: 'c' + Date.now(), title: '自定义 ' + n, scope: { ...s.scope }, text: '' }
        s.customs.push(c)
        s.selected.prompt = { kind: 'custom', id: c.id }
        s.detail = null
      })
    },
    setQuery(field, value) { mutate((s) => { s.q[field] = value }) },
    setToolQuery(name, value) {
      mutate((s) => { const srv = ensureServer(s, name); if (srv) srv.toolQ = value })
    },
    toggleSkillCheck(name) {
      mutate((s) => {
        const i = s.skillSel.indexOf(name)
        if (i < 0) s.skillSel.push(name)
        else s.skillSel.splice(i, 1)
      })
    },
    setSkillSel(arr) { mutate((s) => { s.skillSel = arr }) },
    setShowPlugin(v) { mutate((s) => { s.showPlugin = v }) },

    // ---- 分组 / 自定义 编辑 ----
    ensureDraft(group) { mutate((s) => { ensureDraftItems(s, group) }) },
    toggleDraftCheck(group, kind, name) {
      mutate((s) => {
        const draft = ensureDraftItems(s, group)
        const i = draft.findIndex((it) => it.kind === kind && it.name === name)
        if (i < 0) draft.push({ kind, name })
        else draft.splice(i, 1)
      })
    },
    addDraftItem(group, kind, name) {
      mutate((s) => {
        const draft = ensureDraftItems(s, group)
        if (!selectors.hasItem(draft, kind, name)) draft.push({ kind, name })
      })
    },
    async saveGroup(group, name) {
      const before = getState()
      const original = findGroup(before, group.id) ?? group
      const draft = (before.drafts[selectors.draftId(group)] as GroupItem[] | undefined) ?? original.items
      const next: Group = buildActivationGroup(
        { ...original, name: (name || '').trim() || '未命名配置集' },
        draft,
      )
      // 先落盘再改内存：失败时草稿与名称原样保留，也不发成功提示。
      const result = await syncMany(
        [{ type: 'group.save', scope: next.scope, group: next, name: next.name }],
        { continueOnError: false },
      )
      if (result.failed.length) {
        toast('保存配置集失败：' + formatHostError(result.failed[0]?.error))
        return false
      }
      mutate((s) => {
        const target = findGroup(s, group.id)
        if (!target) return
        const k = selectors.draftId(group)
        target.name = next.name
        target.items = next.items.map((it) => ({ kind: it.kind, name: it.name }))
        s.saved[target.id] = JSON.stringify(target.items)
        delete s.drafts[k]
        delete s.groupNameDrafts[k]
        pushToast(s, '配置集已保存')
      })
      return true
    },
    revertGroup(group) {
      mutate((s) => {
        const target = findGroup(s, group.id)
        if (target && s.saved[target.id]) target.items = JSON.parse(s.saved[target.id]) as GroupItem[]
        const k = selectors.draftId(group)
        delete s.drafts[k]
        delete s.groupNameDrafts[k]
        delete s.groupPolicyDrafts[k]
      })
    },
    setGroupNameDraft(group, name) {
      mutate((s) => { s.groupNameDrafts[selectors.draftId(group)] = name })
    },
    setGroupPolicyDraft(group, drafts) {
      mutate((s) => {
        const key = selectors.draftId(group)
        const next = Object.fromEntries(
          Object.entries(drafts).map(([draftKey, entry]) => [draftKey, { ...entry }]),
        ) as Record<string, SkillPolicyEntry>
        if (Object.keys(next).length) s.groupPolicyDrafts[key] = next
        else delete s.groupPolicyDrafts[key]
      })
    },
    setCustomDraft(id, name, text) {
      mutate((s) => { s.drafts['custom:' + id] = { name, text } })
    },
    async saveCustom(custom, name, text) {
      const before = getState()
      const target = before.customs.find((x) => x.id === custom.id) ?? custom
      const next: CustomPrompt = {
        ...target,
        title: (name || '').trim() || '未命名自定义',
        text,
      }
      const result = await syncMany(
        [{ type: 'custom.save', scope: next.scope, custom: next }],
        { continueOnError: false },
      )
      if (result.failed.length) {
        toast('保存自定义提示词失败：' + formatHostError(result.failed[0]?.error))
        return false
      }
      mutate((s) => {
        const current = s.customs.find((x) => x.id === custom.id)
        if (!current) return
        current.title = next.title
        current.text = next.text
        s.saved[current.id] = JSON.stringify(current.text)
        delete s.drafts['custom:' + current.id]
        pushToast(s, '已保存')
      })
      return true
    },
    toggleCustom(id) {
      mutate((s) => {
        const target = s.customs.find((x) => x.id === id)
        if (!target) return
        target.enabled = target.enabled === false
      })
      const target = getState().customs.find((x) => x.id === id)
      if (target) sync({ type: 'custom.toggle', scope: target.scope, id })
    },
    revertCustom(custom) {
      mutate((s) => {
        const target = s.customs.find((x) => x.id === custom.id)
        if (target && s.saved[target.id]) target.text = JSON.parse(s.saved[target.id]) as string
        delete s.drafts['custom:' + custom.id]
      })
    },
    async deleteItem(item, kind) {
      if (kind === 'group') {
        const before = getState()
        const group = findGroup(before, (item as Group).id) ?? (item as Group)
        const removed: Group = {
          ...group,
          scope: { ...group.scope },
          items: group.items.map((it) => ({ ...it })),
        }
        const k = scopeKey(removed.scope)
        const wasActive = before.activeGroup[k] === removed.id
        const result = await syncMany(
          [{ type: 'group.delete', scope: { ...removed.scope }, id: removed.id }],
          { continueOnError: false },
        )
        if (result.failed.length) {
          toast('删除配置集失败：' + formatHostError(result.failed[0]?.error))
          return
        }
        mutate((s) => {
          const idx = s.groups.findIndex((g) => g.id === removed.id)
          if (idx >= 0) s.groups.splice(idx, 1)
          delete s.drafts[selectors.draftId(removed)]
          if (s.activeGroup[k] === removed.id) delete s.activeGroup[k]
          if (s.active.kind === 'group' && s.active.id === removed.id) s.active = { kind: 'group', id: null }
          pushToast(s, '已删除配置集', '撤销', async () => {
            // 撤销 = 反向写：先恢复组，原本生效才恢复生效指针。
            const commands: Record<string, unknown>[] = [
              { type: 'group.save', scope: { ...removed.scope }, group: removed, name: removed.name },
            ]
            if (wasActive) {
              commands.push({ type: 'group.effective', scope: { ...removed.scope }, groupId: removed.id })
            }
            const undo = await syncMany(commands, { continueOnError: false })
            if (undo.failed.length) throw new Error(formatHostError(undo.failed[0]?.error))
            mutate((p) => {
              if (wasActive) {
                p.activeGroup[k] = removed.id
                p.active = { kind: 'group', id: removed.id }
              }
            })
          }, 6000)
        })
        return
      }
      const before = getState()
      const custom = before.customs.find((c) => c.id === (item as CustomPrompt).id) ?? (item as CustomPrompt)
      const removed: CustomPrompt = { ...custom, scope: { ...custom.scope } }
      const result = await syncMany(
        [{ type: 'custom.delete', scope: { ...removed.scope }, id: removed.id }],
        { continueOnError: false },
      )
      if (result.failed.length) {
        toast('删除自定义提示词失败：' + formatHostError(result.failed[0]?.error))
        return
      }
      mutate((s) => {
        const idx = s.customs.findIndex((c) => c.id === removed.id)
        if (idx >= 0) s.customs.splice(idx, 1)
        if (s.selected.prompt?.kind === 'custom' && s.selected.prompt.id === removed.id) {
          const rest = selectors.customsOf(s.customs, s.scope, s.meta)[0]
          s.selected.prompt = rest ? { kind: 'custom', id: rest.id } : null
        }
        pushToast(s, '已删除自定义', '撤销', async () => {
          const undo = await syncMany(
            [{ type: 'custom.save', scope: { ...removed.scope }, custom: removed }],
            { continueOnError: false },
          )
          if (undo.failed.length) throw new Error(formatHostError(undo.failed[0]?.error))
          mutate((p) => { p.selected.prompt = { kind: 'custom', id: removed.id } })
        }, 6000)
      })
    },

  }
}
