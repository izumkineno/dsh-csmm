/** 预览选择器：预算、注入项与复制文本。 */

import type {
  CustomPromptRecord,
  GroupItemRecord,
  GroupRecord,
  PromptSectionView,
  Scope,
  SectionRecord,
} from '../../../shared/types'
import { isSameScope, scopeKey, scopeLabel } from '../../shared/lib/scope'
import type { CatalogState, SessionState } from '../../app/state/types'
import type { BudgetLevel } from './tokenEstimate'
import { CONTEXT_BUDGET, budgetLevel, tokenEstimate } from './tokenEstimate'

export type PreviewRowKind = 'context' | 'section' | 'skill' | 'mcp' | 'tool' | 'custom'

export interface PreviewRow {
  kind: PreviewRowKind
  name: string
  label: string
  source: string
  text: string
  tokens: number
  meta?: string
  disabled?: boolean
  missing?: boolean
  /** 技能正文不随快照下发；复制时按需读取。 */
  loadable?: boolean
}

export interface PreviewGroupView {
  group: GroupRecord
  items: GroupItemRecord[]
  scope: Scope
  scopeTitle: string
  inherited: boolean
  draft: boolean
  active: boolean
}

export interface PreviewCovered {
  scope: Scope
  scopeTitle: string
  group: GroupRecord
  items: number
}

export interface PreviewBreakdown {
  context: number
  section: number
  skill: number
  mcp: number
  tool: number
  custom: number
  total: number
  counts: { section: number; mcp: number; skill: number; tool: number }
}

export interface PreviewModel {
  breakdown: PreviewBreakdown
  contextWindow: number
  percent: number
  level: BudgetLevel
  viewGroup: PreviewGroupView | null
  activeGroup: PreviewGroupView | null
  covered: PreviewCovered[]
  contexts: PreviewRow[]
  sections: PreviewRow[]
  skills: PreviewRow[]
  mcp: PreviewRow[]
  tools: PreviewRow[]
  customs: PreviewRow[]
  empty: boolean
}

export interface PreviewOverride {
  group: GroupRecord
  items: readonly GroupItemRecord[]
}

export interface PreviewWinner {
  scope: Scope
  group: GroupRecord | null
  customs: CustomPromptRecord[]
  inherited: boolean
  depth: number
}

function sameScope(left: Scope, right: Scope): boolean {
  return isSameScope(left, right)
}

function sameItems(left: readonly GroupItemRecord[], right: readonly GroupItemRecord[]): boolean {
  if (left.length !== right.length) return false
  const keys = new Set(right.map((item) => item.kind + '\u0000' + item.name))
  return left.every((item) => keys.has(item.kind + '\u0000' + item.name))
}

export function previewChain(session: SessionState): Scope[] {
  const chain: Scope[] = [{ kind: 'global' }]
  if (session.scope.kind === 'workspace') {
    const workspace = session.workspaces.find((entry) => entry.id === session.scope.id)
    if (workspace && workspace.trusted !== false) chain.push(session.scope)
  }
  return chain
}

export function previewWinningLayer(session: SessionState, catalog: CatalogState): PreviewWinner {
  const chain = previewChain(session)
  for (let index = chain.length - 1; index >= 0; index -= 1) {
    const scope = chain[index]
    const key = scopeKey(scope)
    if (!Object.prototype.hasOwnProperty.call(session.activeGroup, key)) continue
    const id = session.activeGroup[key]
    if (id === '') {
      return { scope, group: null, customs: [], inherited: index > 0, depth: index }
    }
    const group = catalog.groups.find((entry) => entry.id === id) ?? null
    if (!group) continue
    return {
      scope,
      group,
      customs: catalog.customs.filter(
        (custom) => sameScope(custom.scope, scope) && custom.enabled !== false,
      ),
      inherited: index > 0,
      depth: index,
    }
  }
  return { scope: chain[0], group: null, customs: [], inherited: false, depth: -1 }
}

export function previewCoveredLayers(
  session: SessionState,
  catalog: CatalogState,
  winner: PreviewWinner,
): PreviewCovered[] {
  if (!winner.group || winner.depth < 0) return []
  const chain = previewChain(session)
  const covered: PreviewCovered[] = []
  for (let index = 0; index < winner.depth; index += 1) {
    const scope = chain[index]
    const id = session.activeGroup[scopeKey(scope)]
    if (!id) continue
    const group = catalog.groups.find((entry) => entry.id === id)
    if (group) {
      covered.push({
        scope,
        scopeTitle: scopeLabel(scope, session.workspaces),
        group,
        items: group.items.length,
      })
    }
  }
  return covered
}

function sectionRow(
  name: string,
  sections: readonly SectionRecord[],
  live: readonly PromptSectionView[],
): PreviewRow {
  const own = sections.find((section) => section.name === name && section.kind === 'section')
  if (own) {
    return {
      kind: 'section',
      name,
      label: name,
      source: own.source,
      text: own.text,
      tokens: own.tokens,
    }
  }
  const remote = live.find((section) => section.name === name && section.kind === 'section')
  if (remote) {
    return {
      kind: 'section',
      name,
      label: name,
      source: 'DSH',
      text: remote.text,
      tokens: remote.tokens ?? 0,
    }
  }
  return {
    kind: 'section',
    name,
    label: name,
    source: '提示词段',
    text: '',
    tokens: 0,
    meta: '缺失',
    missing: true,
  }
}

function toolRow(name: string, live: readonly PromptSectionView[]): PreviewRow {
  const tool = live.find(
    (entry) =>
      entry.kind === 'tool' && (entry.name === 'tool-schema:' + name || entry.name === name),
  )
  if (!tool) {
    return {
      kind: 'tool',
      name,
      label: name,
      source: '工具定义',
      text: '',
      tokens: 0,
      meta: '缺失',
      missing: true,
    }
  }
  return {
    kind: 'tool',
    name,
    label: name,
    source: '工具定义',
    text: tool.text,
    tokens: tool.tokens ?? 0,
  }
}

function skillRow(name: string, catalog: CatalogState): PreviewRow {
  const skill = catalog.skills.find((entry) => entry.name === name)
  if (!skill) {
    return {
      kind: 'skill',
      name,
      label: name,
      source: '插件技能',
      text: '',
      tokens: 0,
      meta: '缺失',
      missing: true,
    }
  }
  const disabled = skill.enabled === false
  return {
    kind: 'skill',
    name,
    label: skill.label || name,
    source: '插件技能',
    text: '',
    tokens: disabled ? 0 : skill.tokens,
    disabled,
    loadable: !disabled,
    meta: disabled
      ? '已停用 · 不计入预算'
      : skill.model
        ? '模型可调用'
        : skill.user
          ? '仅用户可用'
          : '不可调用',
  }
}

function mcpRow(name: string, catalog: CatalogState): PreviewRow {
  const server = catalog.servers.find((entry) => entry.name === name)
  if (!server) {
    return {
      kind: 'mcp',
      name,
      label: name,
      source: 'MCP',
      text: '',
      tokens: 0,
      meta: '缺失',
      missing: true,
    }
  }
  const disabled = server.enabled === false
  const denied = server.tools.filter((tool) => tool.on === false).length
  const health = catalog.mcpServers.find((entry) => entry.name === name)?.health
  const connection = disabled
    ? '已停用'
    : health === 'ready'
      ? '已连接'
      : health === 'error'
        ? '连接错误'
        : health === 'probing'
          ? '探测中'
          : '未探测'
  return {
    kind: 'mcp',
    name,
    label: server.label || name,
    source: 'MCP',
    text: server.instructions,
    tokens: disabled ? 0 : server.tokens,
    disabled,
    meta: connection + (denied ? ' · ' + denied + ' 个工具已停用' : ''),
  }
}

function groupView(
  winner: PreviewWinner,
  session: SessionState,
  items: readonly GroupItemRecord[],
  draft: boolean,
): PreviewGroupView {
  return {
    group: winner.group as GroupRecord,
    items: items.slice(),
    scope: winner.scope,
    scopeTitle: scopeLabel(winner.scope, session.workspaces),
    inherited: winner.inherited,
    draft,
    active: !draft,
  }
}

export function selectPreviewModel(
  session: SessionState,
  catalog: CatalogState,
  override?: PreviewOverride,
): PreviewModel {
  const winner = previewWinningLayer(session, catalog)
  const contextsSource = session.livePrompts.prompts.some((entry) => entry.kind === 'context')
    ? session.livePrompts.prompts.filter((entry) => entry.kind === 'context')
    : catalog.sections.filter((section) => section.kind === 'context')
  const contexts: PreviewRow[] = contextsSource.map((section) => ({
    kind: 'context',
    name: section.name,
    label: section.name,
    source: '运行上下文',
    text: section.text,
    tokens: section.tokens,
  }))

  const activeGroup = winner.group ? groupView(winner, session, winner.group.items, false) : null

  let viewGroup = activeGroup
  let viewCustoms = winner.customs
  if (override) {
    const active =
      !!activeGroup &&
      activeGroup.group.id === override.group.id &&
      sameScope(activeGroup.scope, override.group.scope) &&
      sameItems(override.items, override.group.items)
    viewGroup = {
      group: override.group,
      items: override.items.slice(),
      scope: override.group.scope,
      scopeTitle: scopeLabel(override.group.scope, session.workspaces),
      inherited: false,
      draft: !active,
      active,
    }
    viewCustoms = catalog.customs.filter(
      (custom) => sameScope(custom.scope, override.group.scope) && custom.enabled !== false,
    )
  }

  const sections: PreviewRow[] = []
  const tools: PreviewRow[] = []
  const skills: PreviewRow[] = []
  const mcp: PreviewRow[] = []
  const breakdown: PreviewBreakdown = {
    context: contexts.reduce((sum, row) => sum + row.tokens, 0),
    section: 0,
    skill: 0,
    mcp: 0,
    tool: 0,
    custom: 0,
    total: 0,
    counts: { section: 0, mcp: 0, skill: 0, tool: 0 },
  }

  for (const item of viewGroup?.items ?? []) {
    breakdown.counts[item.kind] += 1
    if (item.kind === 'section') {
      const row = sectionRow(item.name, catalog.sections, session.livePrompts.prompts)
      sections.push(row)
      breakdown.section += row.tokens
    } else if (item.kind === 'tool') {
      const row = toolRow(item.name, session.livePrompts.prompts)
      tools.push(row)
      breakdown.tool += row.tokens
    } else if (item.kind === 'skill') {
      const row = skillRow(item.name, catalog)
      skills.push(row)
      breakdown.skill += row.tokens
    } else {
      const row = mcpRow(item.name, catalog)
      mcp.push(row)
      breakdown.mcp += row.tokens
    }
  }

  const customs: PreviewRow[] = viewCustoms.map((custom) => ({
    kind: 'custom',
    name: custom.id,
    label: custom.title,
    source: custom.scope.kind === 'global' ? '全局' : '工作区',
    text: custom.text,
    tokens: tokenEstimate(custom.text),
  }))
  breakdown.custom = customs.reduce((sum, row) => sum + row.tokens, 0)
  breakdown.total =
    breakdown.context +
    breakdown.section +
    breakdown.skill +
    breakdown.mcp +
    breakdown.tool +
    breakdown.custom

  const contextWindow =
    session.contextWindow && session.contextWindow > 0 ? session.contextWindow : CONTEXT_BUDGET
  const percent = contextWindow > 0 ? (breakdown.total / contextWindow) * 100 : 0

  return {
    breakdown,
    contextWindow,
    percent,
    level: budgetLevel(percent),
    viewGroup,
    activeGroup,
    covered: previewCoveredLayers(session, catalog, winner),
    contexts,
    sections,
    skills,
    mcp,
    tools,
    customs,
    empty: viewGroup === null,
  }
}

/** 复制用文本：上下文、配置集正文、自定义提示词；技能正文缺失时返回 null。 */
export function buildEffectiveText(
  model: PreviewModel,
  skillTexts: Record<string, string>,
): string | null {
  const lines: string[] = []
  if (model.contexts.length) {
    lines.push('# 运行上下文')
    for (const row of model.contexts) lines.push('\n## ' + row.name + '\n' + row.text)
  }
  if (model.viewGroup) {
    lines.push('# 配置集：' + model.viewGroup.group.name)
    for (const row of model.sections) {
      if (row.missing) continue
      lines.push('\n## ' + row.name + '（' + row.source + '）\n' + row.text)
    }
    for (const row of model.skills) {
      if (row.disabled || row.missing) continue
      const text = skillTexts[row.name]
      if (typeof text !== 'string') return null
      lines.push('\n## 技能：' + row.name + '\n' + text)
    }
    for (const row of model.mcp) {
      if (row.disabled || row.missing) continue
      lines.push('\n## MCP：' + row.name + '\n' + row.text)
    }
  }
  for (const row of model.customs) {
    lines.push('\n## 自定义：' + row.label + '\n' + row.text)
  }
  return lines.join('\n')
}
