import type { AppState, Bootstrap, ModalState, Skill, SkillCatalogResult, SkillPolicyEntry } from '../contracts'

export function makeInitialState(bootstrap: Bootstrap): AppState {
  return {
    scope: { kind: 'global', id: null },
    active: { kind: 'group', id: 'g1' },
    detail: null,
    tab: 'prompt',
    selected: { prompt: null, skill: null, mcp: null },
    groupFocus: null,
    saved: {},
    activeGroup: { ...bootstrap.activeGroup },
    overrides: { skill: {}, mcp: {}, tool: {} },
    groups: bootstrap.groups,
    customs: bootstrap.customs,
    skills: bootstrap.skills,
    servers: bootstrap.servers,
    catalog: { status: 'idle' },
    dshDoc: { status: 'idle' },
    skillSel: [],
    skillFilter: 'all',
    dshSourceFilter: 'all',
    dshSel: [],
    storeLocks: { status: 'idle', locks: [], error: null, clearingKey: null },
    q: {},
    showPlugin: true,
    skDelConfirm: null,
    mcpDelConfirm: null,
    drafts: {},
    groupNameDrafts: {},
    groupPolicyDrafts: {},
    skillDrafts: {},
    skillText: {},
    sourceState: { status: 'idle' },
    modal: null,
    toasts: [],
    disabledPrompts: [...bootstrap.disabledPrompts],
    contextWindow: bootstrap.contextWindow ?? 200_000,
    dshPrompts: [],
    dshPromptsState: 'idle',
    dshPromptsError: null,
    meta: {
      workspaces: bootstrap.workspaces,
      sections: bootstrap.sections,
    },
    copy: bootstrap.copy,
  }
}

// 每次更新构造一份带独立嵌套容器的快照，命令里可以自由改动，React 仍能感知变化。
export function cloneState(prev: AppState): AppState {
  return {
    ...prev,
    meta: prev.meta,
    copy: prev.copy,
    scope: { ...prev.scope },
    active: { ...prev.active },
    detail: prev.detail ? { ...prev.detail } : null,
    selected: {
      prompt: prev.selected.prompt ? { ...prev.selected.prompt } : null,
      skill: prev.selected.skill ? { ...prev.selected.skill } : null,
      mcp: prev.selected.mcp ? { ...prev.selected.mcp } : null,
    },
    groupFocus: prev.groupFocus ? { ...prev.groupFocus } : null,
    q: { ...prev.q },
    activeGroup: { ...prev.activeGroup },
    overrides: {
      skill: Object.fromEntries(Object.entries(prev.overrides.skill).map(([k, v]) => [k, { ...v }])),
      mcp: Object.fromEntries(Object.entries(prev.overrides.mcp).map(([k, v]) => [k, { ...v }])),
      tool: Object.fromEntries(
        Object.entries(prev.overrides.tool).map(([k, v]) => [
          k,
          Object.fromEntries(Object.entries(v).map(([j, u]) => [j, { ...u }])),
        ]),
      ),
    },
    saved: { ...prev.saved },
    groups: prev.groups.map((g) => ({ ...g, scope: { ...g.scope }, items: g.items.map((it) => ({ ...it })) })),
    customs: prev.customs.map((c) => ({ ...c, scope: { ...c.scope } })),
    skills: prev.skills.map((s) => ({ ...s })),
    servers: prev.servers.map((s) => ({ ...s, tools: s.tools.map((t) => ({ ...t })) })),
    catalog: {
      ...prev.catalog,
      ...(prev.catalog.result
        ? {
            result: {
              ...prev.catalog.result,
              skills: prev.catalog.result.skills.map((s) => ({ ...s })),
              errors: [...prev.catalog.result.errors],
            },
          }
        : {}),
    },
    dshDoc: {
      ...prev.dshDoc,
      ...(prev.dshDoc.detail ? { detail: { ...prev.dshDoc.detail } } : {}),
    },
    drafts: Object.fromEntries(
      Object.entries(prev.drafts).map(([k, v]) => [k, Array.isArray(v) ? v.map((it) => ({ ...it })) : { ...v }]),
    ) as AppState['drafts'],
    groupNameDrafts: { ...prev.groupNameDrafts },
    groupPolicyDrafts: Object.fromEntries(
      Object.entries(prev.groupPolicyDrafts).map(([k, drafts]) => [
        k,
        Object.fromEntries(Object.entries(drafts).map(([key, entry]) => [key, { ...entry }])),
      ]),
    ),
    skillDrafts: Object.fromEntries(Object.entries(prev.skillDrafts).map(([k, v]) => [k, { ...v }])),
    skillText: Object.fromEntries(Object.entries(prev.skillText).map(([k, v]) => [k, { ...v }])),
    sourceState: { ...prev.sourceState },
    modal: prev.modal ? ({ ...prev.modal } as ModalState) : null,
    toasts: [...prev.toasts],
    dshSel: [...prev.dshSel],
    storeLocks: {
      ...prev.storeLocks,
      locks: prev.storeLocks.locks.map((lock) => ({ ...lock })),
    },
    disabledPrompts: [...prev.disabledPrompts],
    contextWindow: prev.contextWindow,
    dshPrompts: prev.dshPrompts.map((p) => ({ ...p })),
  }
}

/** 把宿主读模型合并回视图状态；作用域/选中/弹窗等本地 UI 状态保持不变。 */
function skillIdentity(skill: Pick<Skill, 'name' | 'scope' | 'wsId'>): string {
  return skill.name + '\u0000' + skill.scope + '\u0000' + (skill.wsId ?? '')
}

export function applyBootstrap(prev: AppState, bootstrap: Bootstrap): AppState {
  const previous = new Map(prev.skills.map((skill) => [skillIdentity(skill), skill]))
  const skills = bootstrap.skills.map((summary) => {
    const old = previous.get(skillIdentity(summary))
    // 快照只有元数据；字节数一致时才沿用已加载正文，变了就丢弃旧正文。
    if (old && typeof old.text === 'string' && old.bytes === summary.bytes) {
      return { ...summary, text: old.text }
    }
    return { ...summary }
  })
  const loaded = new Set(skills.filter((skill) => typeof skill.text === 'string').map((skill) => skill.name))
  const skillText = Object.fromEntries(
    Object.entries(prev.skillText).filter(([name]) => loaded.has(name)),
  )
  return {
    ...prev,
    groups: bootstrap.groups,
    customs: bootstrap.customs,
    skills,
    skillText,
    servers: bootstrap.servers,
    activeGroup: { ...bootstrap.activeGroup },
    copy: bootstrap.copy,
    disabledPrompts: [...bootstrap.disabledPrompts],
    contextWindow: bootstrap.contextWindow ?? prev.contextWindow,
    meta: { workspaces: bootstrap.workspaces, sections: bootstrap.sections },
  }
}

/** 目录刷新只替换 catalog；dshDoc / sourceState 的未保存文本原样保留。 */
export function applySkillCatalog(prev: AppState, result: SkillCatalogResult): AppState {
  return { ...prev, catalog: { status: 'ready', result, error: null } }
}

/** 只从某组的策略草稿里删掉确认落盘的条目；失败条目保留。 */
export function prunePolicyDrafts(
  state: AppState,
  groupKey: string,
  saved: SkillPolicyEntry[],
): void {
  const drafts = state.groupPolicyDrafts[groupKey]
  if (!drafts || !saved.length) return
  const next = { ...drafts }
  for (const entry of saved) {
    const key = entry.source + '\u0000' + entry.name
    if (next[key]?.state === entry.state) delete next[key]
  }
  if (Object.keys(next).length) state.groupPolicyDrafts[groupKey] = next
  else delete state.groupPolicyDrafts[groupKey]
}

