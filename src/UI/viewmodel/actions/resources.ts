import type { Actions, Group, McpServer, Scope, Skill, SkillDraft, SkillTextLoadResult } from '../../contracts'
import type { SkillSourceBackupsResult } from '../../../shared/types'
import { formatHostError } from '../../model/hostErrors'
import { sameScope, scopeKey, selectors, skillStorageLocation } from '../../model/selectors'
import { MAX_SKILL_TEXT_BYTES, buildWorkspaceSkillFromDsh, byteLengthUtf8, parseSkillMarkdown, selectSkillSources, uniqueSkillName } from '../../../shared/skillMarkdown'
import type { ActionContext } from '../action-context'
import { copyGroups, copyServer, currentDef, ensureServer, ensureSkill, removeGroupRefs, resolveServer, resolveSkill } from '../helpers'

const draftFromRecord = (skill: Skill): SkillDraft => ({
  label: skill.label,
  desc: skill.desc,
  text: skill.text ?? '',
  model: skill.model,
  user: skill.user,
})

async function sha256Text(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function createResourceActions(
  ctx: ActionContext,
): Pick<Actions, 'toggleSkill' | 'setSkDelConfirm' | 'deleteSkill' | 'moveSkill' | 'openSkillDir' | 'addSkillsFromFiles' | 'refreshServers' | 'toggleTool' | 'setAllTools' | 'saveToolList' | 'testConnection' | 'toggleMcp' | 'oauthToggle' | 'deleteMcp' | 'setMcpDelConfirm' | 'restartConnection' | 'setSkillDraft' | 'setDshSourceText' | 'revertSkill' | 'saveSkill' | 'ensureSkillText' | 'ensureSkillTexts' | 'copyDshSkillToWorkspace' | 'copyDshSkillsToWorkspace' | 'revokeWorkspaceTrust' | 'setSkillFilter' | 'setDshSourceFilter' | 'toggleDshCheck' | 'setDshCheck' | 'saveDshSkillSource' | 'reloadDshSkillSource' | 'listDshSkillBackups' | 'restoreDshSkillBackup' | 'retryGroupAppend'> {
  const { mutate, getState, sync, syncMany, pushToast, toast, host } = ctx

  /** 只把技能追加到当前作用域本层生效组；继承的全局组绝不在本层复制或修改。 */
  const appendSkillsToLocalGroup = async (names: string[]): Promise<{ ok: boolean; group?: Group; error?: string }> => {
    const s = getState()
    const group = selectors.localCurrentGroup(s)
    if (!group) return { ok: false, error: '当前没有本层生效配置集' }
    const next = copyGroups([group])[0]
    for (const name of names) {
      if (!next.items.some((item) => item.kind === 'skill' && item.name === name)) {
        next.items.push({ kind: 'skill', name })
      }
    }
    const result = await syncMany([{
      type: 'group.save',
      scope: { ...group.scope },
      group: next,
    }], { continueOnError: false })
    if (result.failed.length) return { ok: false, group, error: formatHostError(result.failed[0].error) }
    return { ok: true, group }
  }

  const retryAppend = async (names: string[]): Promise<void> => {
    const result = await appendSkillsToLocalGroup(names)
    if (result.ok) toast('已加入配置集「' + (result.group?.name ?? '') + '」')
    else toast('加入配置集失败：' + (result.error ?? '未知错误'))
  }

  type SkillTextFlight = {
    name: string
    ok: boolean
    text?: string
    missing: boolean
    error?: string
    aborted?: boolean
  }
  const textFlights = new Map<string, Promise<SkillTextFlight>>()
  const flightKey = (key: string, name: string): string => key + '\u0000' + name

  /** 一次 RPC 读一批正文；只把结果落到发起时的作用域。 */
  const loadSkillTexts = async (names: string[], scope: Scope, key: string): Promise<Map<string, SkillTextFlight>> => {
    const out = new Map<string, SkillTextFlight>()
    const getTexts = host.getSkillTexts
    if (!getTexts) {
      const error = '宿主未提供技能正文接口'
      mutate((s) => {
        if (scopeKey(s.scope) !== key) return
        for (const name of names) s.skillText[name] = { status: 'error', error }
      })
      toast('读取技能正文失败：' + error)
      for (const name of names) out.set(name, { name, ok: false, missing: true, error })
      return out
    }
    mutate((s) => {
      if (scopeKey(s.scope) !== key) return
      for (const name of names) s.skillText[name] = { status: 'loading', error: null }
    })
    try {
      const result = await getTexts.call(host, names, { ...scope })
      if (scopeKey(getState().scope) !== key) {
        for (const name of names) out.set(name, { name, ok: false, missing: false, aborted: true, error: '作用域已切换' })
        return out
      }
      const missing: string[] = []
      mutate((s) => {
        for (const name of names) {
          const text = result.texts[name]
          if (typeof text === 'string') {
            const skill = resolveSkill(s, name)
            if (skill) {
              skill.text = text
              skill.bytes = byteLengthUtf8(text)
              skill.tokens = selectors.tokenEstimate(text)
            }
            s.skillText[name] = { status: 'idle', error: null }
            out.set(name, { name, ok: true, text, missing: false })
          } else {
            const error = '宿主未返回该技能正文'
            s.skillText[name] = { status: 'error', error }
            out.set(name, { name, ok: false, missing: true, error })
            missing.push(name)
          }
        }
      })
      if (missing.length) toast('部分技能正文未返回：' + missing.join('、'))
      return out
    } catch (err: unknown) {
      const message = formatHostError(err)
      if (scopeKey(getState().scope) === key) {
        mutate((s) => {
          for (const name of names) s.skillText[name] = { status: 'error', error: message }
        })
      }
      toast('读取技能正文失败：' + message)
      for (const name of names) out.set(name, { name, ok: false, missing: true, error: message })
      return out
    }
  }

  /** 按作用域+技能名合并并发请求；已加载的直接复用，失败不写空正文。 */
  const ensureSkillTexts = async (names: string[]): Promise<SkillTextLoadResult> => {
    const unique = [...new Set(names.filter((name) => typeof name === 'string' && name.length > 0))]
    if (!unique.length) return { ok: true, texts: {}, missing: [] }
    const state = getState()
    const scope = { ...state.scope }
    const key = scopeKey(scope)
    const texts: Record<string, string> = {}
    const pending: string[] = []
    for (const name of unique) {
      const skill = selectors.resolvedSkill(state, name)
      if (skill && typeof skill.text === 'string') texts[name] = skill.text
      else pending.push(name)
    }
    const flights: Array<Promise<SkillTextFlight>> = []
    const fresh: string[] = []
    for (const name of pending) {
      const existing = textFlights.get(flightKey(key, name))
      if (existing) flights.push(existing)
      else fresh.push(name)
    }
    if (fresh.length) {
      const batch = loadSkillTexts(fresh, scope, key)
      for (const name of fresh) {
        const flight = batch.then((result) => result.get(name) ?? {
          name, ok: false, missing: true, error: '技能正文未返回',
        })
        textFlights.set(flightKey(key, name), flight)
        flights.push(flight)
        void flight.then(
          () => {
            if (textFlights.get(flightKey(key, name)) === flight) textFlights.delete(flightKey(key, name))
          },
          () => {
            if (textFlights.get(flightKey(key, name)) === flight) textFlights.delete(flightKey(key, name))
          },
        )
      }
    }
    const results = await Promise.all(flights)
    if (scopeKey(getState().scope) !== key) return { ok: false, texts: {}, missing: [] }
    let aborted = false
    for (const result of results) {
      if (result.aborted) { aborted = true; continue }
      if (result.ok && typeof result.text === 'string') texts[result.name] = result.text
    }
    const missing = [...new Set(results.filter((result) => !result.ok).map((result) => result.name))]
    return { ok: !aborted && missing.length === 0, texts: aborted ? {} : texts, missing }
  }

  const ensureSkillText = (name: string): Promise<SkillTextLoadResult> => ensureSkillTexts([name])

  const nextGroupName = (scope: Scope): string => {
    const state = getState()
    const used = new Set(state.groups.filter((group) => sameScope(group.scope, scope)).map((group) => group.name))
    let index = used.size + 1
    while (used.has('配置集 ' + index)) index += 1
    return '配置集 ' + index
  }

  const activateCreatedGroup = async (group: Group, scope: Scope): Promise<void> => {
    if (scopeKey(getState().scope) !== scopeKey(scope)) {
      toast('作用域已切换，未设为生效')
      return
    }
    const result = await syncMany([{
      type: 'group.activate',
      scope: { ...scope },
      group,
      name: group.name,
    }], { continueOnError: false })
    if (result.failed.length) {
      toast('设为生效失败：' + formatHostError(result.failed[0]?.error))
      return
    }
    mutate((s) => {
      s.activeGroup[scopeKey(scope)] = group.id
      s.active = { kind: 'group', id: group.id }
      s.detail = null
      if (!s.groups.some((item) => item.id === group.id)) {
        s.groups.push({ ...group, scope: { ...group.scope }, items: group.items.map((item) => ({ ...item })) })
      }
      pushToast(s, '已设为生效：' + group.name)
    })
  }

  /** 无本层生效组时，用导入/复制已经落盘的技能新建本层配置集；失败保留可重试入口。 */
  const createGroupWithSkills = async (names: string[], scope: Scope): Promise<void> => {
    const uniqueNames = [...new Set(names)]
    if (!uniqueNames.length) return
    if (scopeKey(getState().scope) !== scopeKey(scope)) {
      toast('作用域已切换，未新建配置集；请切回原作用域后重试')
      return
    }
    const group: Group = {
      id: 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
      name: nextGroupName(scope),
      scope: { ...scope },
      enabled: true,
      items: uniqueNames.map((name) => ({ kind: 'skill', name })),
    }
    const saved = await syncMany([{
      type: 'group.save',
      scope: { ...scope },
      group,
      name: group.name,
    }], { continueOnError: false })
    if (saved.failed.length) {
      const message = '新建配置集失败：' + formatHostError(saved.failed[0]?.error)
      mutate((s) => pushToast(s, message, '重试新建配置集', () => createGroupWithSkills(uniqueNames, scope), 8000))
      return
    }
    mutate((s) => {
      if (!s.groups.some((item) => item.id === group.id)) {
        s.groups.push({ ...group, scope: { ...group.scope }, items: group.items.map((item) => ({ ...item })) })
      }
      s.active = { kind: 'group', id: group.id }
      s.detail = null
      pushToast(s, '已新建配置集「' + group.name + '」并加入 ' + uniqueNames.length + ' 个技能；尚未生效', '设为生效', () => activateCreatedGroup(group, scope), 8000)
    })
  }

  /** 复制一个全局 DSH 技能到当前工作区；quiet 时只返回结果，由批量调用统一提示。 */
  const copyDshSkill = async (name: string, quiet = false): Promise<boolean> => {
    const notify = (message: string): void => { if (!quiet) toast(message) }
    const state = getState()
    const dsh = selectors.dshSkill(state, name)
    if (!dsh) { notify('DSH 技能不存在：' + name); return false }
    if (dsh.origin !== 'global') { notify('只有全局 DSH 技能可以复制到工作区'); return false }
    const wsId = state.scope.kind === 'workspace' ? state.scope.id : null
    if (!wsId) { notify('请先切换到目标工作区'); return false }
    const existing = state.skills.find((skill) => skill.name === name && skill.scope === 'workspace' && skill.wsId === wsId)
    if (existing) {
      mutate((s) => {
        s.selected.skill = { kind: 'skill', name }
        s.dshDoc = { status: 'idle' }
        s.sourceState = { status: 'idle' }
      })
      notify('当前工作区已有同名插件技能，已选中')
      return true
    }
    if (!host.getDshSkill) { notify('宿主未提供技能正文接口'); return false }
    const scope: Scope = { kind: 'workspace', id: wsId }
    try {
      let detail = state.dshDoc.status === 'ready' && state.dshDoc.name === name ? state.dshDoc.detail : undefined
      if (!detail || !detail.sha256) {
        const loaded = await host.getDshSkill(name, scope)
        if (!loaded.skill) { notify('读取 DSH 技能失败：' + formatHostError(loaded.errors[0] ?? '正文为空')); return false }
        detail = loaded.skill
      }
      let before = detail.sha256
      if (!before) before = await sha256Text(detail.content)
      if (!before) { notify('无法校验源技能 SHA-256，已取消复制'); return false }
      const skill = {
        ...buildWorkspaceSkillFromDsh(detail, wsId),
        copiedFrom: {
          from: 'global' as const,
          name: detail.name,
          ...(detail.source ? { source: detail.source } : {}),
          sha256: before,
          at: new Date().toISOString(),
        },
      }
      const saved = await syncMany([{ type: 'skill.save', scope, skill }], { continueOnError: false })
      if (saved.failed.length) { notify('保存副本失败：' + formatHostError(saved.failed[0].error)); return false }
      const afterResult = await host.getDshSkill(name, scope)
      const afterDetail = afterResult.skill
      const after = afterDetail ? (afterDetail.sha256 ?? await sha256Text(afterDetail.content)) : undefined
      if (!after || after !== before) {
        const rollback = await syncMany([{ type: 'skill.delete', scope, name }], { continueOnError: false })
        notify(rollback.failed.length
          ? '副本已保存但源已变化，请手动删除副本'
          : '源技能在复制期间被修改，已撤销副本，请重试')
        return false
      }
      const localGroup = selectors.localCurrentGroup(getState())
      if (localGroup) {
        const appended = await appendSkillsToLocalGroup([name])
        if (appended.ok) notify('已复制并加入配置集「' + (appended.group?.name ?? localGroup.name) + '」')
        else {
          if (!quiet) {
            mutate((s) => pushToast(
              s,
              '技能已保存，但加入配置集失败：' + (appended.error ?? '未知错误'),
              '重试加入配置集',
              () => retryAppend([name]),
              6000,
            ))
          }
          notify('已复制技能；加入配置集失败')
        }
      } else if (!quiet) {
        const inherited = !!selectors.currentGroup(getState())
        mutate((s) => pushToast(
          s,
          inherited
            ? '已保存；当前生效组继承自全局，未自动加入'
            : '已保存；当前没有生效配置集，技能不会注入',
          '新建配置集并加入',
          () => createGroupWithSkills([name], scope),
          8000,
        ))
      }
      mutate((s) => {
        s.selected.skill = { kind: 'skill', name }
        s.dshDoc = { status: 'idle' }
        s.sourceState = { status: 'idle' }
      })
      return true
    } catch (err: unknown) {
      notify('复制技能失败：' + formatHostError(err))
      return false
    }
  }

  return {
    // ---- 技能管理 ----
    setSkillFilter(filter) { mutate((s) => { s.skillFilter = filter }) },
    setDshSourceFilter(source) { mutate((s) => { s.dshSourceFilter = source || 'all' }) },
    toggleDshCheck(name) {
      mutate((s) => {
        s.dshSel = s.dshSel.includes(name)
          ? s.dshSel.filter((item) => item !== name)
          : [...s.dshSel, name]
      })
    },
    setDshCheck(names) { mutate((s) => { s.dshSel = [...new Set(names)] }) },
    async toggleSkill(name) {
      let state = getState()
      let local = currentDef(state.skills, state, name)
      let base = local ?? resolveSkill(state, name)
      if (!base) return
      if (typeof base.text !== 'string') {
        const loaded = await ensureSkillText(name)
        if (!loaded.ok || typeof loaded.texts[name] !== 'string') {
          toast('读取技能正文失败，未切换启用状态：' + name)
          return
        }
        state = getState()
        local = currentDef(state.skills, state, name)
        base = local ?? resolveSkill(state, name)
        if (!base) return
      }
      mutate((s) => {
        const sk = ensureSkill(s, name)
        if (!sk) return
        sk.enabled = sk.enabled === false
        pushToast(s, (sk.enabled === false ? '已停用 ' : '已启用 ') + name
          + (sk.scope === 'workspace' ? '（当前工作区）' : '（全局）'))
      })
      const s = getState()
      const nextLocal = currentDef(s.skills, s, name)
      const nextBase = nextLocal ?? resolveSkill(s, name)
      if (nextBase) {
        const scope: Scope = nextLocal
          ? nextLocal.scope === 'global'
            ? { kind: 'global', id: null }
            : { kind: 'workspace', id: nextLocal.wsId }
          : { ...s.scope }
        sync({
          type: 'skill.save',
          scope,
          skill: {
            ...nextBase,
            scope: scope.kind,
            wsId: scope.kind === 'workspace' ? scope.id ?? undefined : undefined,
            enabled: (nextLocal ? nextLocal.enabled !== false : nextBase.enabled !== false) === false,
          },
        })
      }
    },
    setSkDelConfirm(name) { mutate((s) => { s.skDelConfirm = name }) },
    async deleteSkill(name) {
      let before = getState()
      let localBefore = currentDef(before.skills, before, name)
      const guard = localBefore ?? resolveSkill(before, name)
      if (guard && typeof guard.text !== 'string') {
        const loaded = await ensureSkillText(name)
        if (!loaded.ok || typeof loaded.texts[name] !== 'string') {
          toast('读取技能正文失败，未删除/停用：' + name)
          return
        }
        before = getState()
        localBefore = currentDef(before.skills, before, name)
      }
      const scopeBefore: Scope = localBefore?.scope === 'global'
        ? { kind: 'global', id: null }
        : localBefore?.scope === 'workspace'
          ? { kind: 'workspace', id: localBefore.wsId }
          : { ...before.scope }
      const sameScope = (a: Scope, b: Scope): boolean =>
        a.kind === b.kind && (a.kind === 'global' || a.id === b.id)
      if (!localBefore) {
        const base = resolveSkill(before, name)
        if (!base) {
          mutate((s) => { s.skDelConfirm = null })
          return
        }
        if (scopeBefore.kind === 'workspace') {
          const result = await syncMany([{
            type: 'skill.save',
            scope: { ...scopeBefore },
            skill: { ...base, scope: 'workspace', wsId: scopeBefore.id ?? undefined, enabled: false },
          }], { continueOnError: false })
          if (result.failed.length) {
            mutate((s) => { s.skDelConfirm = null })
            toast('停用技能失败：' + formatHostError(result.failed[0]?.error))
            return
          }
          mutate((s) => {
            const copy = ensureSkill(s, name)
            if (copy) copy.enabled = false
            s.skDelConfirm = null
            pushToast(s, '已在本工作区停用 ' + name + '（全局定义仍保留）')
          })
          return
        }
        // 全局定义缺失时不再兜底。
        mutate((s) => { s.skDelConfirm = null })
        return
      }
      const removed: Skill = { ...localBefore }
      const affected = before.groups.filter(
        (g) => sameScope(g.scope, scopeBefore) && g.items.some((it) => it.kind === 'skill' && it.name === name),
      )
      const nextGroups = copyGroups(affected).map((g) => ({
        ...g,
        items: g.items.filter((it) => !(it.kind === 'skill' && it.name === name)),
      }))
      const result = await syncMany([
        { type: 'skill.delete', scope: { ...scopeBefore }, name },
        ...nextGroups.map((g) => ({ type: 'group.save', scope: { ...g.scope }, group: g, name: g.name })),
      ], { continueOnError: false })
      if (result.failed.length) {
        mutate((s) => { s.skDelConfirm = null })
        toast('删除技能失败：' + formatHostError(result.failed[0]?.error))
        return
      }
      mutate((s) => {
        const idx = s.skills.findIndex((x) => x.name === name && x.scope === removed.scope && x.wsId === removed.wsId)
        if (idx >= 0) s.skills.splice(idx, 1)
        for (const g of nextGroups) {
          const target = s.groups.find((x) => x.id === g.id)
          if (target) target.items = g.items.map((it) => ({ ...it }))
        }
        s.skDelConfirm = null
        s.skillSel = s.skillSel.filter((n) => n !== name)
        if (s.selected.skill?.kind === 'skill' && s.selected.skill.name === name && s.selected.skill.dsh !== true) {
          // 删除插件定义后，若注册表仍有同名技能则回退到 DSH 条目，而不是清空。
          if (selectors.dshSkill(s, name)) s.selected.skill = { kind: 'skill', name, dsh: true }
          else {
            const vis = selectors.visibleSkills(s)
            s.selected.skill = vis.length ? { kind: 'skill', name: vis[0].name } : null
          }
        }
        pushToast(s, '已删除 ' + name + (removed.scope === 'workspace' ? '（当前工作区覆盖）' : '（全局定义）'), '撤销', async () => {
          // 撤销 = 反向写：恢复技能定义，并把组引用恢复为删除前快照。
          const undoResult = await syncMany([
            { type: 'skill.save', scope: { ...scopeBefore }, skill: { ...removed } },
            ...affected.map((g) => ({
              type: 'group.save',
              scope: { ...g.scope },
              group: { ...g, items: g.items.map((it) => ({ ...it })) },
              name: g.name,
            })),
          ], { continueOnError: false })
          if (undoResult.failed.length) throw new Error(formatHostError(undoResult.failed[0]?.error))
          mutate((p) => { p.selected.skill = { kind: 'skill', name } })
        }, 6000)
      })
    },
    moveSkill(name, target) {
      const before = getState()
      const local = currentDef(before.skills, before, name)
      const base = local || resolveSkill(before, name)
      const wsId = before.scope.kind === 'workspace' ? before.scope.id ?? undefined : before.meta.workspaces[0]?.id
      if (!base) return
      if (target === 'global' && before.skills.some((x) => x.name === name && x.scope === 'global')) {
        toast(name + ' 已在全局定义中')
        return
      }
      if (target === 'workspace' && before.skills.some((x) => x.name === name && x.scope === 'workspace' && x.wsId === wsId)) {
        toast(name + ' 已在当前工作区定义中')
        return
      }
      const from: Scope = base.scope === 'global'
        ? { kind: 'global', id: null }
        : { kind: 'workspace', id: base.wsId }
      const to: Scope = target === 'global'
        ? { kind: 'global', id: null }
        : { kind: 'workspace', id: wsId }
      // 先让宿主落盘，成功后才提示；快照由 commit 统一刷新，不再手工改内存。
      void (async () => {
        const result = await syncMany([{ type: 'skill.copy', from, to, names: [name] }], { continueOnError: false })
        if (result.failed.length) {
          toast('复制技能失败：' + formatHostError(result.failed[0]?.error))
          return
        }
        toast((target === 'global' ? '已复制到全局：' : '已复制到当前工作区：') + name)
      })().catch((err: unknown) => {
        toast('复制技能失败：' + formatHostError(err))
      })
    },
    openSkillDir() {
      const state = getState()
      const ref = state.selected.skill
      const name = ref && 'name' in ref ? ref.name : null
      if (!name) { toast('请先在列表中选择一个技能'); return }
      const dshSide = ref?.kind === 'skill' && ref.dsh === true
      const location = skillStorageLocation(state, name, dshSide ? 'dsh' : 'plugin')
      if (!dshSide && selectors.resolvedSkill(state, name)) {
        toast('插件技能保存在 dsh-csmm store 中，没有独立文件；位置：' + location)
        return
      }
      const dsh = selectors.dshSkill(state, name)
      if (!dsh?.path) { toast('无法复制路径：' + location); return }
      const clipboard = typeof navigator !== 'undefined' ? navigator.clipboard : undefined
      if (!clipboard) { toast('当前环境无法访问剪贴板，路径：' + dsh.path); return }
      void clipboard.writeText(dsh.path).then(
        () => toast('已复制路径：' + dsh.path),
        () => toast('复制路径失败，请手动复制：' + dsh.path),
      )
    },
    async addSkillsFromFiles(files, fromFolder) {
      const initial = getState()
      if (selectors.isRestricted(initial)) {
        toast('当前工作区未受信任，请先信任后再导入技能')
        return
      }
      const list = Array.from(files || [])
      if (!list.length) {
        toast('没有选中文件')
        return
      }
      const scope = { ...initial.scope }
      const scopeLabel = scope.kind === 'global' ? '全局' : '当前工作区'
      const byPath = new Map<string, File>()
      for (const file of list) byPath.set(file.webkitRelativePath || file.name, file)
      const selection = selectSkillSources(list.map((file) => ({
        path: file.webkitRelativePath || file.name,
        size: file.size,
      })))
      const problems: string[] = selection.rejected.map((item) => item.path + '（' + item.reason + '）')
      const local = initial.skills.filter((skill) => scope.kind === 'global'
        ? skill.scope === 'global'
        : skill.scope === 'workspace' && skill.wsId === scope.id)
      const existingNames = new Set(local.map((skill) => skill.name))
      const existingLabels = new Set(local.map((skill) => skill.label.toLowerCase()))
      const used = new Set(existingNames)
      let skipped = 0
      const commands: Record<string, unknown>[] = []
      const names: string[] = []
      const paths: string[] = []
      for (const picked of selection.picked) {
        const file = byPath.get(picked.path)
        if (!file) { problems.push(picked.path + '（读取失败：文件对象缺失）'); continue }
        let raw: string
        try {
          raw = await file.text()
        } catch (err: unknown) {
          problems.push(picked.path + '（读取失败：' + (err instanceof Error ? err.message : String(err)) + '）')
          continue
        }
        let parsed
        try {
          parsed = parseSkillMarkdown(raw, picked.fallbackName)
        } catch (err: unknown) {
          problems.push(picked.path + '（解析失败：' + (err instanceof Error ? err.message : String(err)) + '）')
          continue
        }
        if (existingLabels.has(parsed.displayName.toLowerCase())
          || (parsed.name === parsed.displayName && existingNames.has(parsed.name))) {
          skipped += 1
          continue
        }
        if (byteLengthUtf8(parsed.text) > MAX_SKILL_TEXT_BYTES) {
          problems.push(picked.path + '（正文超过 ' + MAX_SKILL_TEXT_BYTES + ' 字节）')
          continue
        }
        const name = uniqueSkillName(parsed.name, used)
        used.add(name)
        existingLabels.add(parsed.displayName.toLowerCase())
        const skill: Skill = {
          name,
          label: parsed.displayName,
          scope: scope.kind === 'global' ? 'global' : 'workspace',
          wsId: scope.kind === 'workspace' ? scope.id ?? undefined : undefined,
          bytes: byteLengthUtf8(parsed.text),
          model: parsed.model,
          user: parsed.user,
          desc: parsed.description,
          text: parsed.text,
          enabled: true,
          ...(parsed.whenToUse ? { whenToUse: parsed.whenToUse } : {}),
        } as Skill
        commands.push({ type: 'skill.save', scope, skill })
        names.push(name)
        paths.push(picked.path)
      }
      let savedNames: string[] = []
      if (commands.length) {
        const result = await syncMany(commands, { continueOnError: true })
        const failedIndexes = new Set(result.failed.map((item) => item.index))
        for (const failure of result.failed) {
          const path = paths[failure.index] ?? names[failure.index] ?? '未知文件'
          problems.push(path + '（保存失败：' + formatHostError(failure.error) + '）')
        }
        savedNames = names.filter((_, index) => !failedIndexes.has(index))
      }
      const notes: string[] = []
      let offerNewGroup = false
      if (savedNames.length && scopeKey(getState().scope) === scopeKey(scope)) {
        const state = getState()
        const localGroup = selectors.localCurrentGroup(state)
        if (localGroup) {
          const appended = await appendSkillsToLocalGroup(savedNames)
          if (appended.ok) {
            notes.push('已加入配置集「' + (appended.group?.name ?? localGroup.name) + '」')
          } else {
            const error = appended.error ?? '未知错误'
            notes.push('加入配置集失败：' + error)
            mutate((s) => pushToast(
              s,
              '已保存 ' + savedNames.length + ' 个技能，但加入配置集失败：' + error,
              '重试加入配置集',
              () => retryAppend(savedNames),
              6000,
            ))
          }
        } else {
          notes.push(selectors.currentGroup(state)
            ? '当前生效组继承自全局，未自动加入'
            : '当前没有生效配置集，技能不会注入')
          offerNewGroup = true
        }
        const lastName = savedNames[savedNames.length - 1]
        mutate((s) => { s.selected.skill = { kind: 'skill', name: lastName } })
      }
      const failureNote = problems.length
        ? '失败 ' + problems.length + ' 个：' + problems.slice(0, 3).join('、')
          + (problems.length > 3 ? ' 等 ' + problems.length + ' 个' : '')
        : ''
      const skippedNote = skipped ? '跳过 ' + skipped + ' 个同名（已存在相同显示名或名称）' : ''
      if (!savedNames.length) {
        toast(['没有导入新技能', skippedNote, failureNote, ...notes].filter(Boolean).join('；'))
        return
      }
      const message = [
        '已添加 ' + savedNames.length + ' 个技能到' + scopeLabel,
        ...notes,
        skippedNote,
        failureNote,
      ].filter(Boolean).join('；')
      if (offerNewGroup) {
        mutate((s) => pushToast(s, message, '新建配置集并加入', () => createGroupWithSkills(savedNames, scope), 12000))
      } else {
        toast(message)
      }
    },
    setSkillDraft(name, patch) {
      const state = getState()
      const record = currentDef(state.skills, state, name) ?? resolveSkill(state, name)
      if (!record) return
      mutate((s) => {
        const base = s.skillDrafts[name] ?? draftFromRecord(record)
        s.skillDrafts[name] = { ...base, ...patch }
      })
    },
    setDshSourceText(text) {
      mutate((s) => { s.sourceState = { ...s.sourceState, raw: text } })
    },
    revertSkill(name) {
      mutate((s) => { delete s.skillDrafts[name] })
    },
    ensureSkillText,
    ensureSkillTexts,
    async saveSkill(name, target) {
      let state = getState()
      let record = currentDef(state.skills, state, name) ?? resolveSkill(state, name)
      if (!record) { toast('技能不存在：' + name); return false }
      if (typeof record.text !== 'string') {
        const loaded = await ensureSkillText(name)
        if (!loaded.ok || typeof loaded.texts[name] !== 'string') {
          toast('读取技能正文失败，未保存：' + name)
          return false
        }
        state = getState()
        record = currentDef(state.skills, state, name) ?? resolveSkill(state, name)
        if (!record) { toast('技能不存在：' + name); return false }
      }
      const draft = state.skillDrafts[name] ?? draftFromRecord(record)
      if (byteLengthUtf8(draft.text) > MAX_SKILL_TEXT_BYTES) {
        toast('技能正文超过 ' + MAX_SKILL_TEXT_BYTES + ' 字节，未保存；请精简后再试')
        return false
      }
      const saveGlobal = target === 'global'
      const local = currentDef(state.skills, state, name)
      // 编辑继承来的全局定义时，普通保存写入当前工作区覆盖；明确选择全局时才改全局定义。
      const createsWorkspaceOverride = !saveGlobal && !local && record.scope === 'global' && state.scope.kind === 'workspace'
      const globalRecord = state.skills.find((skill) => skill.name === name && skill.scope === 'global')
      const base: Skill | null = saveGlobal
        ? (globalRecord ? { ...globalRecord, scope: 'global', wsId: undefined } : null)
        : local ?? (state.scope.kind === 'workspace'
          ? { ...record, scope: 'workspace', wsId: state.scope.id ?? undefined }
          : record)
      if (!base) { toast(saveGlobal ? '全局技能不存在：' + name : '技能不存在：' + name); return false }
      if (!saveGlobal) mutate((s) => { ensureSkill(s, name) })
      const scope: Scope = base.scope === 'global'
        ? { kind: 'global', id: null }
        : { kind: 'workspace', id: base.wsId }
      const skill: Skill = {
        ...base,
        label: draft.label,
        desc: draft.desc,
        text: draft.text,
        model: draft.model,
        user: draft.user,
        bytes: byteLengthUtf8(draft.text),
      }
      const result = await syncMany([{ type: 'skill.save', scope, skill }], { continueOnError: false })
        .catch((error: unknown) => {
          toast('保存技能失败：' + formatHostError(error))
          return null
        })
      if (!result) return false
      if (result.failed.length) { toast('保存技能失败：' + formatHostError(result.failed[0].error)); return false }
      mutate((s) => {
        delete s.skillDrafts[name]
        const saved: Skill = {
          ...skill,
          text: draft.text,
          bytes: byteLengthUtf8(draft.text),
          tokens: selectors.tokenEstimate(draft.text),
        }
        const idx = s.skills.findIndex((item) => item.name === name && item.scope === saved.scope
          && (item.wsId ?? '') === (saved.wsId ?? ''))
        if (idx >= 0) s.skills[idx] = saved
        s.skillText[name] = { status: 'idle', error: null }
      })
      toast(saveGlobal
        ? '已保存到全局技能 ' + name
        : createsWorkspaceOverride ? '已保存为当前工作区覆盖（全局定义未改）' : '已保存技能 ' + name)
      return true
    },
    copyDshSkillToWorkspace(name, quiet = false): Promise<boolean> {
      return copyDshSkill(name, quiet)
    },
    async copyDshSkillsToWorkspace(names) {
      const ordered = [...new Set(names)]
      if (!ordered.length) return
      const state = getState()
      if (state.scope.kind !== 'workspace' || !state.scope.id) {
        toast('请先切换到目标工作区')
        return
      }
      const failed: string[] = []
      let success = 0
      for (const name of ordered) {
        let ok = false
        try {
          ok = await copyDshSkill(name, true)
        } catch {
          ok = false
        }
        if (ok) success += 1
        else failed.push(name)
      }
      mutate((s) => {
        const succeeded = new Set(ordered.filter((name) => !failed.includes(name)))
        const kept = s.dshSel.filter((name) => !succeeded.has(name))
        s.dshSel = [...new Set([...kept, ...failed])]
      })
      const message = '复制完成：成功 ' + success + ' 个，失败 ' + failed.length + ' 个'
        + (failed.length ? '；失败项已保留勾选，可重试' : '')
      const successful = ordered.filter((name) => !failed.includes(name))
      const targetScope: Scope = { ...state.scope }
      if (success > 0 && !selectors.localCurrentGroup(getState())) {
        mutate((s) => pushToast(s, message, '新建配置集并加入', () => createGroupWithSkills(successful, targetScope), 10000))
      } else {
        toast(message)
      }
    },
    async revokeWorkspaceTrust(wsId): Promise<boolean> {
      const target = getState().meta.workspaces.find((workspace) => workspace.id === wsId)
      if (!target) { toast('工作区不存在：' + wsId); return false }
      if (target.trusted !== true) { toast('该工作区当前未受信任'); return false }
      const result = await syncMany([{ type: 'trust.set', workspaceId: wsId, trusted: false }], { continueOnError: false })
      if (result.failed.length) {
        toast('撤销信任失败：' + formatHostError(result.failed[0]?.error))
        return false
      }
      mutate((s) => {
        const workspace = s.meta.workspaces.find((item) => item.id === wsId)
        if (workspace) workspace.trusted = false
        if (s.modal && s.modal.type === 'workspaceTrust' && s.modal.wsId === wsId) s.modal = null
        pushToast(s, '已撤销对工作区 ' + (workspace ? workspace.title : wsId) + ' 的信任；该工作区进入受限模式，可点击左栏重新信任')
      })
      return true
    },
    async saveDshSkillSource(name, text): Promise<boolean> {
      const state = getState()
      const detail = state.dshDoc.status === 'ready' && state.dshDoc.name === name ? state.dshDoc.detail : undefined
      if (!detail || detail.origin !== 'workspace') { toast('只有工作区 DSH 技能支持源文件编辑'); return false }
      if (!detail.sha256) { toast('源文件缺少 SHA-256，无法安全保存'); return false }
      if (!host.saveDshSkillSource) { toast('宿主未提供源文件保存接口'); return false }
      const scope: Scope = { ...state.scope }
      if (scope.kind !== 'workspace' || !scope.id) { toast('保存源文件需要工作区作用域'); return false }
      if (!text.trim()) {
        mutate((s) => {
          if (s.dshDoc.name === name) s.sourceState = { status: 'error', name, raw: text, sha256: detail.sha256, error: '源文件正文不能为空' }
        })
        toast('源文件正文不能为空')
        return false
      }
      if (byteLengthUtf8(text) > MAX_SKILL_TEXT_BYTES) {
        mutate((s) => {
          if (s.dshDoc.name === name) s.sourceState = { status: 'error', name, raw: text, sha256: detail.sha256, error: '源文件超过 800000 字节' }
        })
        toast('源文件超过 800000 字节')
        return false
      }
      const expected = detail.sha256
      mutate((s) => {
        if (s.dshDoc.name === name) s.sourceState = { status: 'saving', name, raw: text, sha256: expected }
      })
      try {
        const saved = await host.saveDshSkillSource(name, text, expected, scope)
        mutate((s) => {
          if (scopeKey(s.scope) !== scopeKey(scope)) return
          if (s.dshDoc.name === name && s.dshDoc.detail) {
            s.dshDoc.detail = { ...s.dshDoc.detail, raw: text, sha256: saved.sha256 }
          }
          s.sourceState = { status: 'saved', name, raw: text, sha256: saved.sha256 }
        })
        toast('源文件已保存；当前会话已加载的正文不会自动刷新，重开会话后读取新正文')
        return true
      } catch (err: unknown) {
        if (scopeKey(getState().scope) !== scopeKey(scope)) return false
        const code = (err as { code?: string } | null)?.code
        const message = err instanceof Error ? err.message : String(err)
        const conflictSha = /([0-9a-f]{64})/i.exec(message)?.[1] ?? expected
        mutate((s) => {
          if (s.dshDoc.name !== name) return
          s.sourceState = code === 'E_SKILL_CONFLICT'
            ? { status: 'conflict', name, raw: text, sha256: expected, error: message, conflictSha }
            : { status: 'error', name, raw: text, sha256: expected, error: message }
        })
        toast('保存源文件失败：' + formatHostError(err))
        return false
      }
    },
    async reloadDshSkillSource(name) {
      if (!host.getDshSkill) { toast('宿主未提供技能正文接口'); return }
      const scope: Scope = { ...getState().scope }
      const key = scopeKey(scope)
      mutate((s) => {
        s.dshDoc = { status: 'loading', name }
        s.sourceState = { status: 'loading', name }
      })
      try {
        const result = await host.getDshSkill(name, scope)
        if (scopeKey(getState().scope) !== key) return
        mutate((s) => {
          if (s.dshDoc.name !== name) return
          if (!result.skill) {
            const error = result.errors[0] ?? '技能正文为空'
            s.dshDoc = { status: 'error', name, error }
            s.sourceState = { status: 'error', name, error }
            return
          }
          const detail = result.skill
          s.dshDoc = { status: 'ready', name, detail, error: null }
          s.sourceState = detail.raw !== undefined
            ? { status: 'ready', name, raw: detail.raw, sha256: detail.sha256 }
            : { status: 'ready', name, sha256: detail.sha256 }
        })
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err)
        mutate((s) => {
          if (s.dshDoc.name !== name) return
          s.dshDoc = { status: 'error', name, error: message }
          s.sourceState = { status: 'error', name, error: message }
        })
      }
    },
    async listDshSkillBackups(name): Promise<SkillSourceBackupsResult> {
      const scope: Scope = { ...getState().scope }
      if (scope.kind !== 'workspace' || !scope.id) throw new Error('历史版本只在工作区技能上可用')
      if (!host.listDshSkillBackups) throw new Error('宿主未提供历史版本接口')
      return host.listDshSkillBackups(name, scope)
    },
    async restoreDshSkillBackup(name, file) {
      const state = getState()
      const detail = state.dshDoc.status === 'ready' && state.dshDoc.name === name ? state.dshDoc.detail : undefined
      if (!detail || detail.origin !== 'workspace') {
        toast('只有工作区 DSH 技能支持恢复历史版本')
        return { ok: false, error: '只有工作区 DSH 技能支持恢复历史版本' }
      }
      if (!detail.sha256) {
        toast('源文件缺少 SHA-256，无法安全恢复')
        return { ok: false, error: '源文件缺少 SHA-256，无法安全恢复' }
      }
      if (!host.restoreDshSkillBackup) {
        toast('宿主未提供历史版本恢复接口')
        return { ok: false, error: '宿主未提供历史版本恢复接口' }
      }
      const scope: Scope = { ...state.scope }
      if (scope.kind !== 'workspace' || !scope.id) {
        toast('恢复历史版本需要工作区作用域')
        return { ok: false, error: '恢复历史版本需要工作区作用域' }
      }
      const draftRaw = state.sourceState.raw ?? detail.raw ?? ''
      const expected = detail.sha256
      mutate((s) => {
        if (s.dshDoc.name === name) s.sourceState = { status: 'saving', name, raw: draftRaw, sha256: expected }
      })
      try {
        const restored = await host.restoreDshSkillBackup(name, file, expected, scope)
        if (scopeKey(getState().scope) !== scopeKey(scope)) {
          return { ok: false, error: '作用域已切换，未应用恢复结果' }
        }
        mutate((s) => {
          if (s.dshDoc.name !== name || !s.dshDoc.detail) return
          s.dshDoc.detail = { ...s.dshDoc.detail, raw: restored.text, sha256: restored.sha256 }
          s.sourceState = { status: 'saved', name, raw: restored.text, sha256: restored.sha256 }
        })
        toast('已恢复；当前会话已加载正文不自动刷新，重开会话读取新正文')
        return { ok: true }
      } catch (err: unknown) {
        const message = formatHostError(err)
        if (scopeKey(getState().scope) !== scopeKey(scope)) {
          return { ok: false, error: '作用域已切换，未应用恢复结果' }
        }
        mutate((s) => {
          if (s.dshDoc.name !== name) return
          s.sourceState = { status: 'error', name, raw: draftRaw, sha256: expected, error: message }
        })
        toast('恢复历史版本失败：' + message)
        return { ok: false, error: message }
      }
    },
    async retryGroupAppend(name) {
      await retryAppend([name])
    },
    refreshServers() { mutate((s) => { pushToast(s, s.copy.refreshServers) }) },

    // ---- MCP 管理 ----
    toggleTool(serverName, toolName, on) {
      mutate((s) => {
        const srv = ensureServer(s, serverName)
        if (!srv) return
        const tool = srv.tools.find((x) => x.name === toolName)
        if (tool) tool.on = on
        srv.filterDirty = true
      })
      const s = getState()
      const srv = currentDef(s.servers, s, serverName) ?? resolveServer(s, serverName)
      if (srv) {
        const scope: Scope = srv.scope === 'global' ? { kind: 'global', id: null } : { kind: 'workspace', id: srv.wsId }
        sync({ type: 'mcp.tools', scope, name: serverName, tools: srv.tools.map((t) => ({ ...t, on: t.name === toolName ? on : t.on })) })
      }
    },
    setAllTools(serverName, on, names) {
      mutate((s) => {
        const srv = ensureServer(s, serverName)
        if (!srv) return
        const set = names ? new Set(names) : null
        srv.tools.forEach((t) => {
          if (set && !set.has(t.name)) return
          t.on = on
        })
        srv.filterDirty = true
      })
      const s = getState()
      const srv = currentDef(s.servers, s, serverName) ?? resolveServer(s, serverName)
      if (srv) {
        const scope: Scope = srv.scope === 'global' ? { kind: 'global', id: null } : { kind: 'workspace', id: srv.wsId }
        const set = names ? new Set(names) : null
        sync({
          type: 'mcp.tools',
          scope,
          name: serverName,
          tools: srv.tools.map((t) => ({ ...t, on: set && !set.has(t.name) ? t.on : on })),
        })
      }
    },
    saveToolList(serverName) {
      mutate((s) => {
        const srv = currentDef(s.servers, s, serverName) || resolveServer(s, serverName)
        if (!srv) return
        srv.filterDirty = false
        const denied = srv.tools.filter((t) => t.on === false).length
        srv.testMsg = '已保存工具清单：' + denied + ' 个工具 deny' + s.copy.toolSaved
        pushToast(s, '已保存工具清单 · ' + denied + ' 个 deny')
      })
    },
    testConnection(name) {
      let target: McpServer | null = null
      mutate((s) => {
        target = currentDef(s.servers, s, name) || resolveServer(s, name) || null
        if (target && currentDef(s.servers, s, name)) target.testing = true
      })
      if (!target) return
      void host.testConnection(target).then((outcome) => {
        mutate((s) => {
          const srv = currentDef(s.servers, s, name)
          if (srv) {
            srv.testing = false
            srv.tools = outcome.tools.map((t) => ({ ...t }))
            srv.status = outcome.status
            srv.testMsg = outcome.message
          }
          pushToast(s, outcome.toast + (srv ? '' : '（继承定义未被改写）'))
        })
      })
    },
    toggleMcp(name) {
      mutate((s) => {
        const srv = ensureServer(s, name)
        if (!srv) return
        srv.enabled = srv.enabled === false
        srv.testMsg = srv.enabled === false
          ? '已停用：全部 mcp__' + name + '__* 工具从这份定义里消失。'
          : '已启用：工具重新出现在当前作用域链。'
        pushToast(s, (srv.enabled === false ? '已停用 ' : '已启用 ') + name
          + (srv.scope === 'workspace' ? '（当前工作区）' : '（全局）'))
      })
      const s = getState()
      const local = currentDef(s.servers, s, name)
      const base = local ?? resolveServer(s, name)
      if (base) {
        const scope: Scope = s.scope
        sync({
          type: 'mcp.save',
          scope,
          server: { ...base, scope: scope.kind, wsId: scope.kind === 'workspace' ? scope.id ?? undefined : undefined, enabled: (local ? local.enabled !== false : base.enabled !== false) === false },
        })
      }
    },
    oauthToggle(name) {
      mutate((s) => {
        const srv = ensureServer(s, name)
        if (!srv) return
        srv.oauth = !srv.oauth
        pushToast(s, srv.oauth ? s.copy.oauthOn : s.copy.oauthOff)
      })
      const s = getState()
      const local = currentDef(s.servers, s, name)
      const base = local ?? resolveServer(s, name)
      if (base) {
        const scope: Scope = s.scope
        sync({
          type: 'mcp.save',
          scope,
          server: { ...base, scope: scope.kind, wsId: scope.kind === 'workspace' ? scope.id ?? undefined : undefined, oauth: base.oauth !== true },
        })
      }
    },
    async deleteMcp(name) {
      const before = getState()
      const localBefore = currentDef(before.servers, before, name)
      const scopeBefore: Scope = localBefore?.scope === 'global'
        ? { kind: 'global', id: null }
        : localBefore?.scope === 'workspace'
          ? { kind: 'workspace', id: localBefore.wsId }
          : { ...before.scope }
      const sameScope = (a: Scope, b: Scope): boolean =>
        a.kind === b.kind && (a.kind === 'global' || a.id === b.id)
      if (!localBefore) {
        const base = resolveServer(before, name)
        if (!base) {
          mutate((s) => { s.mcpDelConfirm = null })
          return
        }
        if (scopeBefore.kind === 'workspace') {
          const result = await syncMany([{
            type: 'mcp.save',
            scope: { ...scopeBefore },
            server: { ...base, scope: 'workspace', wsId: scopeBefore.id ?? undefined, enabled: false },
          }], { continueOnError: false })
          if (result.failed.length) {
            mutate((s) => { s.mcpDelConfirm = null })
            toast('停用 MCP 失败：' + formatHostError(result.failed[0]?.error))
            return
          }
          mutate((s) => {
            const copy = ensureServer(s, name)
            if (copy) copy.enabled = false
            s.mcpDelConfirm = null
            pushToast(s, '已在本工作区停用 ' + name + '（全局定义仍保留）')
          })
          return
        }
        mutate((s) => { s.mcpDelConfirm = null })
        return
      }
      const removed = copyServer(localBefore)
      // 删除会同时清除 secrets.json 中的密钥；密钥不可回读，此时绝不提供“恢复空密钥”的假撤销。
      const hasSecrets = (removed.envKeys?.length ?? 0) > 0 ||
        (removed.headerKeys?.length ?? 0) > 0 ||
        Object.keys(removed.env ?? {}).length > 0 ||
        Object.keys(removed.headers ?? {}).length > 0
      const affected = before.groups.filter(
        (g) => sameScope(g.scope, scopeBefore) && g.items.some((it) => it.kind === 'mcp' && it.name === name),
      )
      const nextGroups = copyGroups(affected).map((g) => ({
        ...g,
        items: g.items.filter((it) => !(it.kind === 'mcp' && it.name === name)),
      }))
      const result = await syncMany([
        { type: 'mcp.delete', scope: { ...scopeBefore }, name },
        ...nextGroups.map((g) => ({ type: 'group.save', scope: { ...g.scope }, group: g, name: g.name })),
      ], { continueOnError: false })
      if (result.failed.length) {
        mutate((s) => { s.mcpDelConfirm = null })
        toast('删除 MCP 失败：' + formatHostError(result.failed[0]?.error))
        return
      }
      mutate((s) => {
        const idx = s.servers.findIndex((x) => x.name === name && x.scope === removed.scope && x.wsId === removed.wsId)
        if (idx >= 0) s.servers.splice(idx, 1)
        for (const g of nextGroups) {
          const target = s.groups.find((x) => x.id === g.id)
          if (target) target.items = g.items.map((it) => ({ ...it }))
        }
        if (s.selected.mcp?.kind === 'mcp' && s.selected.mcp.name === name) {
          const vis = selectors.visibleServers(s)
          s.selected.mcp = vis.length ? { kind: 'mcp', name: vis[0].name } : null
        }
        s.mcpDelConfirm = null
        const label = '已删除 ' + name + (removed.scope === 'workspace' ? '（当前工作区覆盖）' : '（全局定义）')
        if (hasSecrets) {
          pushToast(s, label + '；密钥已随删除清除，无法撤销', undefined, undefined, 6000)
          return
        }
        pushToast(s, label, '撤销', async () => {
          const undoResult = await syncMany([
            { type: 'mcp.save', scope: { ...scopeBefore }, server: copyServer(removed) },
            ...affected.map((g) => ({
              type: 'group.save',
              scope: { ...g.scope },
              group: { ...g, items: g.items.map((it) => ({ ...it })) },
              name: g.name,
            })),
          ], { continueOnError: false })
          if (undoResult.failed.length) throw new Error(formatHostError(undoResult.failed[0]?.error))
          mutate((p) => { p.selected.mcp = { kind: 'mcp', name } })
        }, 6000)
      })
    },
    setMcpDelConfirm(name) { mutate((s) => { s.mcpDelConfirm = name }) },
    restartConnection() { mutate((s) => { pushToast(s, s.copy.restart) }) },
  }
}
