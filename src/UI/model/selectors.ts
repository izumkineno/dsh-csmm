// 纯派生数据层：只读 state，不产生副作用，也不接触任何 Mock 内容。
import { DSH_SOURCE_LABEL } from '../contracts'
import type {
  AppState,
  BudgetBreakdown,
  CoveredLayers,
  CustomPrompt,
  DshCatalogSummary,
  DshSkill,
  DshSkillGroup,
  EffectiveItems,
  Group,
  GroupItem,
  GroupItemKind,
  McpServer,
  Meta,
  PromptCatalog,
  PromptDetailKind,
  PromptDetailView,
  ResourceRef,
  Scope,
  Section,
  Selectors,
  Skill,
  SkillDraft,
  WinningLayer,
} from '../contracts'

export const scopeKey = (scope: Scope): string => scope.kind + ':' + (scope.id || '')
export const sameScope = (a: Scope, b: Scope): boolean => scopeKey(a) === scopeKey(b)
export const draftId = (group: Group): string => scopeKey(group.scope) + '#' + group.id
export const formatKB = (bytes: number): number => Math.round((bytes / 1024) * 10) / 10

export function tokenEstimate(text: string): number {
  if (!text) return 0
  const cjkRe = /[\u3400-\u9fff\uf900-\ufaff\u3040-\u30ff]/g
  const cjk = (text.match(cjkRe) || []).length
  const rest = text.replace(cjkRe, ' ')
  const words = (rest.match(/[A-Za-z0-9_]+/g) || []).length
  const other = rest.replace(/[A-Za-z0-9_]+/g, ' ').replace(/\s+/g, '').length
  return Math.round(cjk + words * 1.3 + other * 0.5)
}

export function currentWsId(scope: Scope, _meta: Meta): string | null {
  return scope.kind === 'workspace' ? scope.id ?? null : null
}

/** 工作区信任：未标记为不可信即视为可信；全局始终可信。 */
export const isTrustedWorkspace = (meta: Meta, wsId: string | null | undefined): boolean => {
  if (!wsId) return true
  const workspace = (meta.workspaces || []).find((w) => w.id === wsId)
  return !workspace || workspace.trusted !== false
}

type ScopedDef = { name: string; scope: 'global' | 'workspace'; wsId?: string }

const defScope = (def: ScopedDef): Scope => ({ kind: def.scope, id: def.wsId ?? null })

export function skillVisible(skill: Skill, scope: Scope, meta: Meta): boolean {
  if (skill.scope === 'global') return true
  const ws = currentWsId(scope, meta)
  return !!ws && skill.wsId === ws && isTrustedWorkspace(meta, ws)
}

export function serverVisible(server: McpServer, scope: Scope, meta: Meta): boolean {
  if (server.scope === 'global') return true
  const ws = currentWsId(scope, meta)
  return !!ws && server.wsId === ws && isTrustedWorkspace(meta, ws)
}

export const isRestricted = (state: AppState): boolean =>
  state.scope.kind === 'workspace' && !isTrustedWorkspace(state.meta, state.scope.id)

export function chainFor(scope: Scope, meta: Meta): Scope[] {
  const out: Scope[] = [{ kind: 'global' }]
  if (scope.kind === 'workspace' && isTrustedWorkspace(meta, scope.id)) out.push(scope)
  return out
}

/** 在同一名称的多个作用域定义里，取当前链上最具体的一层。 */
const resolveInChain = <T extends ScopedDef>(defs: T[], state: AppState, name: string | null | undefined): T | undefined => {
  if (!name) return undefined
  const chain = chainFor(state.scope, state.meta)
  for (let i = chain.length - 1; i >= 0; i--) {
    const hit = defs.find((def) => def.name === name && sameScope(defScope(def), chain[i]))
    if (hit) return hit
  }
  return undefined
}

export const resolvedSkill = (state: AppState, name: string | null | undefined): Skill | undefined =>
  resolveInChain(state.skills, state, name)

export const resolvedServer = (state: AppState, name: string | null | undefined): McpServer | undefined =>
  resolveInChain(state.servers, state, name)

/** 当前作用域可见的定义，同名时工作区覆盖全局，每个名字只保留一条。 */
export const visibleSkills = (state: AppState): Skill[] => {
  const chosen = new Map<string, Skill>()
  for (const skill of state.skills) {
    if (!skillVisible(skill, state.scope, state.meta)) continue
    const current = chosen.get(skill.name)
    if (!current || (current.scope === 'global' && skill.scope === 'workspace')) chosen.set(skill.name, skill)
  }
  return state.skills.filter((skill) => chosen.get(skill.name) === skill)
}

export const visibleServers = (state: AppState): McpServer[] => {
  const chosen = new Map<string, McpServer>()
  for (const server of state.servers) {
    if (!serverVisible(server, state.scope, state.meta)) continue
    const current = chosen.get(server.name)
    if (!current || (current.scope === 'global' && server.scope === 'workspace')) chosen.set(server.name, server)
  }
  return state.servers.filter((server) => chosen.get(server.name) === server)
}

export const groupsOf = (groups: Group[], scope: Scope, meta: Meta): Group[] => {
  if (scope.kind === 'workspace' && !isTrustedWorkspace(meta, scope.id)) return []
  return groups.filter((g) => sameScope(g.scope, scope))
}
export const customsOf = (customs: CustomPrompt[], scope: Scope, meta: Meta): CustomPrompt[] => {
  if (scope.kind === 'workspace' && !isTrustedWorkspace(meta, scope.id)) return []
  return customs.filter((c) => sameScope(c.scope, scope))
}
export const hasItem = (list: GroupItem[], kind: GroupItemKind, name: string): boolean =>
  list.some((it) => it.kind === kind && it.name === name)

export const scopeTitle = (scope: Scope | null | undefined, meta: Meta): string => {
  if (!scope || scope.kind === 'global') return '全局'
  return (meta.workspaces || []).find((w) => w.id === scope.id)?.title || '工作区'
}

export const scopeCrumb = (scope: Scope, meta: Meta): string =>
  scope.kind === 'global' ? '全局' : (SCOPE_LABEL_MAP[scope.kind] ?? scope.kind) + ' · ' + scopeTitle(scope, meta)

// 避免运行时循环依赖：这里只镜像 contracts 里的标签字面量。
const SCOPE_LABEL_MAP: Record<Scope['kind'], string> = {
  global: '全局',
  workspace: '工作区',
}

export const groupCounts = (group: Group): Record<GroupItemKind, number> => {
  const counts: Record<GroupItemKind, number> = { section: 0, mcp: 0, skill: 0, tool: 0 }
  for (const item of group.items) counts[item.kind] += 1
  return counts
}

const sectionTokens = (state: AppState, name: string): number => {
  const section = state.meta.sections.find((x) => x.name === name)
  if (section) return section.tokens
  const dsh = state.dshPrompts.find((x) => x.name === name)
  return dsh ? dsh.tokens : 0
}

const serverTokens = (state: AppState, name: string): number => {
  const server = resolvedServer(state, name)
  return server ? server.tokens : 0
}

const skillTokens = (state: AppState, name: string): number => {
  const skill = resolvedSkill(state, name)
  if (!skill) return 0
  // 快照里的 tokens 是正文未加载时的权威预算；加载后仍可用（正文不会变）。
  return typeof skill.tokens === 'number' ? skill.tokens : tokenEstimate(skill.text ?? '')
}

const toolTokens = (state: AppState, name: string): number => {
  const tool = state.dshPrompts.find(
    (entry) => entry.kind === 'tool' && entry.name === 'tool-schema:' + name,
  )
  return tool ? tool.tokens : 0
}

/** 只读预览：从宿主装配清单里解析全文；自有段优先于同名 DSH 注册段。 */
export const resolvePromptDetail = (
  state: AppState,
  name: string,
  kind: PromptDetailKind,
): PromptDetailView | undefined => {
  if (kind === 'section') {
    const own = state.meta.sections.find((entry) => entry.name === name && entry.kind === 'section')
    if (own) return { name, kind, source: own.source, tokens: own.tokens, text: own.text }
    const dsh = state.dshPrompts.find((entry) => entry.name === name && entry.kind === 'section')
    return dsh ? { name, kind, source: 'DSH', tokens: dsh.tokens, text: dsh.text } : undefined
  }
  if (kind === 'context') {
    const dsh = state.dshPrompts.find((entry) => entry.name === name && entry.kind === 'context')
    if (dsh) return { name, kind, source: 'DSH · 运行上下文', tokens: dsh.tokens, text: dsh.text }
    const own = state.meta.sections.find((entry) => entry.name === name && entry.kind === 'context')
    return own ? { name, kind, source: own.source, tokens: own.tokens, text: own.text } : undefined
  }
  const tool = state.dshPrompts.find((entry) => entry.kind === 'tool' && entry.name === 'tool-schema:' + name)
  return tool ? { name, kind, source: 'DSH · 工具定义', tokens: tool.tokens, text: tool.text } : undefined
}

export const promptCatalog = (state: AppState): PromptCatalog => {
  const ownSections = state.meta.sections
    .filter((entry) => entry.kind === 'section')
    .map((entry) => ({ name: entry.name, source: entry.source, tokens: entry.tokens }))
  const ownNames = new Set(ownSections.map((entry) => entry.name))
  const dshSections = state.dshPrompts
    .filter((entry) => entry.kind === 'section' && !entry.name.startsWith('dsh-csmm:') && !ownNames.has(entry.name))
    .map((entry) => ({ name: entry.name, source: 'DSH', tokens: entry.tokens }))
  const dshContexts = state.dshPrompts
    .filter((entry) => entry.kind === 'context')
    .map((entry) => ({ name: entry.name, source: 'DSH', tokens: entry.tokens }))
  const contexts = dshContexts.length
    ? dshContexts
    : state.meta.sections
      .filter((entry) => entry.kind === 'context')
      .map((entry) => ({ name: entry.name, source: entry.source, tokens: entry.tokens }))
  const tools = state.dshPrompts
    .filter((entry) => entry.kind === 'tool' && entry.name.startsWith('tool-schema:'))
    .map((entry) => ({ name: entry.name.slice('tool-schema:'.length), source: 'DSH', tokens: entry.tokens }))
  return { sections: [...ownSections, ...dshSections], contexts, tools }
}

export const groupTokens = (group: Pick<Group, 'items'>, state: AppState): number => {
  let total = 0
  for (const item of group.items) {
    if (item.kind === 'section') total += sectionTokens(state, item.name)
    if (item.kind === 'mcp') total += serverTokens(state, item.name)
    if (item.kind === 'skill') total += skillTokens(state, item.name)
    if (item.kind === 'tool') total += toolTokens(state, item.name)
  }
  return total
}

// 最近一层有映射的层通吃：组内容 + 本层自定义。
// 键缺席 = 继承上层；值为空串 = 显式不用任何分组（阻断继承）。
export const winningLayer = (state: AppState): WinningLayer => {
  const chain = chainFor(state.scope, state.meta)
  for (let i = chain.length - 1; i >= 0; i--) {
    const sc = chain[i]
    const key = scopeKey(sc)
    if (!(key in state.activeGroup)) continue
    const groupId = state.activeGroup[key]
    if (!groupId) {
      return { sc, group: null, customs: [], inherited: i < chain.length - 1, depth: i }
    }
    const group = state.groups.find((x) => x.id === groupId) ?? null
    if (group) {
      return {
        sc,
        group,
        customs: customsOf(state.customs, sc, state.meta).filter((c) => c.enabled !== false),
        inherited: i < chain.length - 1,
        depth: i,
      }
    }
  }
  return { sc: chain[0], group: null, customs: [], inherited: false, depth: -1 }
}

export const coveredLayers = (state: AppState): CoveredLayers => {
  const winner = winningLayer(state)
  if (winner.depth < 0) return { winner, covered: [] }
  const chain = chainFor(state.scope, state.meta)
  const covered: Array<{ sc: Scope; group: Group }> = []
  for (let i = 0; i < winner.depth; i++) {
    const groupId = state.activeGroup[scopeKey(chain[i])]
    const group = groupId ? state.groups.find((x) => x.id === groupId) : null
    if (group) covered.push({ sc: chain[i], group })
  }
  return { winner, covered }
}

export const effectiveItems = (state: AppState): EffectiveItems | null => {
  const winner = winningLayer(state)
  if (!winner.group) return null
  const used: EffectiveItems = { section: new Set(), mcp: new Set(), skill: new Set(), tool: new Set() }
  for (const item of winner.group.items) used[item.kind].add(item.name)
  return used
}

export const effSkillEnabled = (state: AppState, name: string, _skipKey?: string): boolean => {
  const skill = resolvedSkill(state, name)
  return skill ? skill.enabled !== false : true
}

export const effServerEnabled = (state: AppState, name: string, _skipKey?: string): boolean => {
  const server = resolvedServer(state, name)
  return server ? server.enabled !== false : true
}

export const effToolOn = (state: AppState, server: string, tool: string, _skipKey?: string): boolean => {
  const target = resolvedServer(state, server)
  const entry = target?.tools.find((t) => t.name === tool)
  return entry ? entry.on !== false : true
}

/** 只统计生效分组内、且当前可用的服务器上的被关工具。 */
export const denyCountFor = (state: AppState): number => {
  const used = effectiveItems(state)
  const names = used ? Array.from(used.mcp) : visibleServers(state).map((server) => server.name)
  let count = 0
  for (const name of names) {
    const server = resolvedServer(state, name)
    if (!server || !effServerEnabled(state, name)) continue
    for (const tool of server.tools) {
      if (!effToolOn(state, server.name, tool.name)) count++
    }
  }
  return count
}

export const shadowCountFor = (state: AppState): number => {
  const used = effectiveItems(state)
  if (!used) return 0
  return visibleSkills(state).filter((skill) => !used.skill.has(skill.name)).length
}

export const filteredSkills = (state: AppState): Skill[] => {
  let base = visibleSkills(state).filter((skill) => state.showPlugin !== false || !skill.bundled)
  if (state.skillFilter === 'disabled') {
    base = base.filter((skill) => effSkillEnabled(state, skill.name) === false)
  } else if (state.skillFilter === 'override') {
    base = state.scope.kind === 'workspace'
      ? base.filter((skill) => skill.scope === 'workspace'
        && state.skills.some((other) => other.scope === 'global' && other.name === skill.name))
      : []
  }
  const query = (state.q.skill || '').trim().toLowerCase()
  if (!query) return base
  return base.filter((s) => (s.name + ' ' + s.label + ' ' + s.desc).toLowerCase().indexOf(query) >= 0)
}

export const visibleDshSkills = (state: AppState): DshSkill[] =>
  (state.catalog.result?.skills ?? []).filter((skill) => {
    if (state.showPlugin === false && skill.source === 'bundled') return false
    return true
  })

/**
 * 只有真正注册进宿主的插件技能才构成遮蔽：生效配置集包含该技能，且定义未停用。
 * 与 src/host/materialize.ts 的注册条件（组内条目 + enabled !== false）保持一致。
 */
export const isDshShadowed = (state: AppState, name: string): boolean => {
  const skill = resolvedSkill(state, name)
  if (!skill || skill.enabled === false) return false
  return effectiveItems(state)?.skill.has(name) === true
}

export const filteredDshSkills = (state: AppState): DshSkill[] => {
  let base = visibleDshSkills(state)
  if (state.dshSourceFilter !== 'all') {
    base = base.filter((skill) => dshSkillOrigin(skill) === state.dshSourceFilter)
  }
  if (state.skillFilter === 'disabled') {
    base = base.filter((skill) => skill.disabled)
  } else if (state.skillFilter === 'override') {
    base = base.filter((skill) => skill.policyFrom === state.scope.kind)
  }
  const query = (state.q.skill || '').trim().toLowerCase()
  if (!query) return base
  return base.filter((skill) => {
    const haystack = (skill.name + ' ' + skill.description + ' ' + (skill.whenToUse || '') + ' ' + skill.source + ' ' + skill.provider).toLowerCase()
    return haystack.indexOf(query) >= 0
  })
}

/** DSH 技能的来源标签：已知 source 用可读标签，未知 source 原样显示，空 source 回退 provider。 */
export const dshSkillOrigin = (skill: DshSkill): string => {
  const source = skill.source.trim()
  if (source && !(source in DSH_SOURCE_LABEL)) return source
  return DSH_SOURCE_LABEL[source] || skill.provider.trim() || source || '未知来源'
}

/** 按来源把 DSH 技能分组，组名使用可读来源标签。 */
export const groupDshSkills = (skills: DshSkill[]): DshSkillGroup[] => {
  const groups = new Map<string, DshSkillGroup>()
  for (const skill of skills) {
    const label = dshSkillOrigin(skill)
    const group = groups.get(label)
    if (group) group.skills.push(skill)
    else groups.set(label, { key: label, label, skills: [skill] })
  }
  return [...groups.values()].sort((a, b) => a.label.localeCompare(b.label, 'zh-Hans-CN'))
}

/** 技能页可见的 DSH 技能，按来源分组。 */
export const dshSkillGroups = (state: AppState): DshSkillGroup[] => groupDshSkills(filteredDshSkills(state))

export const dshSkill = (state: AppState, name: string): DshSkill | undefined =>
  state.catalog.result?.skills.find((skill) => skill.name === name)

/** 当前可见 DSH 目录的规模与元数据 token 估算；不含正文，也不混入组预算。 */
export const dshCatalogSummary = (state: AppState): DshCatalogSummary => {
  const skills = visibleDshSkills(state)
  return {
    total: skills.length,
    enabled: skills.filter((skill) => !skill.disabled).length,
    tokens: skills.reduce((sum, skill) => {
      const meta = [skill.name, skill.description, skill.whenToUse].filter(Boolean).join(' ')
      return sum + tokenEstimate(meta)
    }, 0),
  }
}

/** 当前可见 DSH 技能的来源标签，去重后按中文排序；不含 all。 */
export const dshSourceOptions = (state: AppState): string[] =>
  [...new Set(visibleDshSkills(state).map(dshSkillOrigin))].sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'))

export const filteredServers = (state: AppState): McpServer[] => {
  const base = visibleServers(state)
  const query = (state.q.mcp || '').trim().toLowerCase()
  if (!query) return base
  return base.filter(
    (s) => (s.name + ' ' + (s.label || '') + ' ' + (s.url || '') + ' ' + (s.command || '')).toLowerCase().indexOf(query) >= 0,
  )
}

export const groupSources = (meta: Meta): string[] => {
  const out: string[] = []
  for (const section of meta.sections as Section[]) {
    if (section.kind !== 'section') continue
    if (!out.includes(section.source)) out.push(section.source)
  }
  return out
}

export const currentGroup = (state: AppState): Group | null => {
  const id = state.activeGroup[scopeKey(state.scope)]
  return id ? state.groups.find((g) => g.id === id) ?? null : null
}

/** 本层生效组；继承自全局时返回 null，用于判断“不能追加，只能提示”。 */
export const localCurrentGroup = (state: AppState): Group | null => {
  const id = state.activeGroup[scopeKey(state.scope)]
  if (!id) return null
  return state.groups.find((g) => g.id === id && sameScope(g.scope, state.scope)) ?? null
}

/**
 * 技能的真实存储位置：插件技能来自 dsh-csmm store，没有独立 SKILL.md；
 * DSH 技能用注册表给出的路径，注册表没给就如实说明。
 */
export const skillStorageLocation = (state: AppState, name: string, side: 'plugin' | 'dsh' = 'plugin'): string => {
  const managed = side === 'plugin' ? resolvedSkill(state, name) : undefined
  if (managed) {
    return managed.scope === 'global'
      ? 'dsh-csmm store · 全局定义（插件管理，无独立 SKILL.md）'
      : 'dsh-csmm store · 当前工作区定义（插件管理，无独立 SKILL.md）'
  }
  const dsh = dshSkill(state, name)
  if (dsh?.path) return dsh.path
  if (dsh) return 'DSH 注册表未提供路径'
  return '未找到该技能的位置'
}

export const skillDraft = (state: AppState, name: string): SkillDraft | null => state.skillDrafts[name] ?? null

export const skillDirty = (state: AppState, name: string): boolean => {
  const draft = state.skillDrafts[name]
  if (!draft) return false
  const record = resolvedSkill(state, name)
  if (!record) return false
  return draft.label !== record.label
    || draft.desc !== record.desc
    || (typeof record.text === 'string' && draft.text !== record.text)
    || draft.model !== record.model
    || draft.user !== record.user
}

/** 存在真正偏离已落盘记录的插件技能草稿（仅打开编辑器不算）。 */
export const hasUnsavedSkillEdits = (state: AppState): boolean =>
  Object.keys(state.skillDrafts).some((name) => skillDirty(state, name))

/** 源编辑器里有尚未落盘的文本：与已加载详情不同，或只有 raw 没有详情。 */
export const hasUnsavedSourceEdit = (state: AppState): boolean => {
  const source = state.sourceState
  if (typeof source.raw !== 'string') return false
  const detail = state.dshDoc.status === 'ready' && state.dshDoc.name === source.name
    ? state.dshDoc.detail
    : null
  return !detail || typeof detail.raw !== 'string' || source.raw !== detail.raw
}

/** 当前 tab 的资源选中项；分组与生效页没有资源选中项。 */
export const currentResource = (state: AppState): ResourceRef | null => {
  if (state.tab === 'prompt') return state.selected.prompt
  if (state.tab === 'skill') return state.selected.skill
  if (state.tab === 'mcp') return state.selected.mcp
  return null
}

export const itemsTokens = (items: GroupItem[], state: AppState): number => {
  let total = 0
  for (const item of items) {
    if (item.kind === 'section') total += sectionTokens(state, item.name)
    if (item.kind === 'mcp') total += serverTokens(state, item.name)
    if (item.kind === 'skill') total += skillTokens(state, item.name)
    if (item.kind === 'tool') total += toolTokens(state, item.name)
  }
  return total
}

/** 预算只统计真正会进入上下文的项：停用的技能 / MCP 服务器不计入。 */
export const budgetBreakdown = (state: AppState, groupOverride?: Group | null): BudgetBreakdown => {
  const winner = winningLayer(state)
  const group = groupOverride === undefined ? winner.group : groupOverride
  const out: BudgetBreakdown = {
    context: 0,
    section: 0,
    skill: 0,
    mcp: 0,
    tool: 0,
    custom: 0,
    total: 0,
    counts: { section: 0, mcp: 0, skill: 0, tool: 0 },
  }
  const contexts = state.dshPrompts.filter((entry) => entry.kind === 'context')
  if (contexts.length) {
    for (const entry of contexts) out.context += entry.tokens
  } else {
    for (const section of state.meta.sections) {
      if (section.kind === 'context') out.context += section.tokens
    }
  }
  if (group) {
    for (const item of group.items) {
      out.counts[item.kind] += 1
      if (item.kind === 'section') out.section += sectionTokens(state, item.name)
      if (item.kind === 'mcp' && effServerEnabled(state, item.name)) out.mcp += serverTokens(state, item.name)
      if (item.kind === 'skill' && effSkillEnabled(state, item.name)) out.skill += skillTokens(state, item.name)
      if (item.kind === 'tool') out.tool += toolTokens(state, item.name)
    }
  }
  const customs = groupOverride === undefined
    ? winner.customs
    : group
      ? customsOf(state.customs, group.scope, state.meta).filter((custom) => custom.enabled !== false)
      : []
  for (const custom of customs) out.custom += tokenEstimate(custom.text)
  out.total = out.context + out.section + out.skill + out.mcp + out.tool + out.custom
  return out
}

export const mergedTotal = (state: AppState): number => budgetBreakdown(state).total

export const selectors: Selectors = {
  scopeKey,
  sameScope,
  draftId,
  formatKB,
  tokenEstimate,
  currentWsId,
  skillVisible,
  isRestricted,
  chainFor,
  groupsOf,
  customsOf,
  hasItem,
  scopeTitle,
  scopeCrumb,
  groupCounts,
  groupTokens,
  winningLayer,
  coveredLayers,
  effectiveItems,
  denyCountFor,
  shadowCountFor,
  filteredSkills,
  visibleDshSkills,
  isDshShadowed,
  filteredDshSkills,
  groupDshSkills,
  dshSkillGroups,
  dshCatalogSummary,
  dshSourceOptions,
  dshSkill,
  filteredServers,
  resolvedSkill,
  resolvedServer,
  resolvePromptDetail,
  promptCatalog,
  visibleSkills,
  visibleServers,
  isTrustedWorkspace,
  groupSources,
  currentGroup,
  localCurrentGroup,
  skillDraft,
  skillDirty,
  hasUnsavedSkillEdits,
  hasUnsavedSourceEdit,
  currentResource,
  effSkillEnabled,
  effServerEnabled,
  effToolOn,
  itemsTokens,
  budgetBreakdown,
  mergedTotal,
}
