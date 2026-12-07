/** 配置集选择器：成员统计、可选项与生效解析。 */

import type {
  DshSkill,
  GroupItemKind,
  GroupItemRecord,
  GroupRecord,
  PromptSectionView,
  PromptToolSource,
  Scope,
  SectionRecord,
  SkillPolicyState,
} from '../../../shared/types'
import { isSameScope, scopeKey } from '../../shared/lib/scope'
import { dshSkillOrigin, DSH_SOURCE_LABEL } from '../skills/sourceLabels'
import type { SkillPolicyEntry } from '../skills/state'
import type { GroupItemFilter, GroupLane } from './state'
import { groupPolicyKey } from './state'

export interface GroupPromptOption {
  kind: 'section'
  name: string
  label: string
  source: string
  origin: 'own' | 'dsh'
  tokens: number
}

export interface GroupToolOption {
  kind: 'tool'
  name: string
  label: string
  source: string
  tokens: number
  /** 宿主分类出的来源；旧 fixture/无分类数据时缺省。 */
  toolSource?: PromptToolSource
}

export interface GroupToolSourceGroup {
  key: string
  label: string
  inferred: boolean
  presets: string[]
  tools: GroupToolOption[]
}

export interface GroupServerOption {
  kind: 'mcp'
  name: string
  label: string
  source: string
  tokens: number
}

export interface GroupSkillOption {
  kind: 'skill'
  name: string
  label: string
  source: string
  tokens: number
}

export interface GroupResources {
  prompts: GroupPromptOption[]
  tools: GroupToolOption[]
  servers: GroupServerOption[]
  skills: GroupSkillOption[]
  dshSkills: DshSkill[]
}

export interface GroupCounts {
  items: number
  tokens: number
  sections: number
  tools: number
  skills: number
  mcp: number
}

function itemKey(kind: GroupItemKind, name: string): string {
  return kind + '\u0000' + name
}

export function groupItemKeys(items: readonly GroupItemRecord[]): Set<string> {
  return new Set(items.map((item) => itemKey(item.kind, item.name)))
}

export function hasGroupItem(
  items: readonly GroupItemRecord[],
  kind: GroupItemKind,
  name: string,
): boolean {
  return items.some((item) => item.kind === kind && item.name === name)
}

export function toggleGroupItem(
  items: readonly GroupItemRecord[],
  kind: GroupItemKind,
  name: string,
  add: boolean,
): GroupItemRecord[] {
  const exists = hasGroupItem(items, kind, name)
  if (add && !exists) return [...items, { kind, name }]
  if (!add && exists) return items.filter((item) => !(item.kind === kind && item.name === name))
  return items.slice()
}

export function removeGroupItem(
  items: readonly GroupItemRecord[],
  kind: GroupItemKind,
  name: string,
): GroupItemRecord[] {
  return items.filter((item) => !(item.kind === kind && item.name === name))
}

function sameItems(left: readonly GroupItemRecord[], right: readonly GroupItemRecord[]): boolean {
  if (left.length !== right.length) return false
  const keys = groupItemKeys(right)
  return left.every((item) => keys.has(itemKey(item.kind, item.name)))
}

export function groupItemsDirty(
  draft: readonly GroupItemRecord[],
  saved: readonly GroupItemRecord[],
): boolean {
  return !sameItems(draft, saved)
}

/** 按工具来源分组；未分类固定排最后，预设 id 保持稳定顺序。 */
export function groupToolsBySource(tools: readonly GroupToolOption[]): GroupToolSourceGroup[] {
  const groups = new Map<string, GroupToolSourceGroup>()
  for (const tool of tools) {
    const source = tool.toolSource
    const key = source ? source.kind + ':' + source.id : 'unknown'
    let group = groups.get(key)
    if (!group) {
      group = {
        key,
        label: source?.label ?? '未分类',
        inferred: source?.inferred ?? true,
        presets: [],
        tools: [],
      }
      groups.set(key, group)
    }
    group.tools.push(tool)
    for (const preset of source?.presets ?? []) {
      if (!group.presets.includes(preset)) group.presets.push(preset)
    }
  }
  for (const group of groups.values()) group.presets.sort()
  return [...groups.values()].sort((left, right) => {
    if (left.key === 'unknown') return 1
    if (right.key === 'unknown') return -1
    return left.label.localeCompare(right.label, 'zh-Hans-CN')
  })
}

/** 构建每个配置集编辑器共享的可选资源列表。 */
export function buildGroupResources(
  sections: readonly SectionRecord[],
  live: readonly PromptSectionView[],
  servers: readonly { name: string; label: string; tokens: number }[],
  skills: readonly { name: string; label: string; tokens: number }[],
  dshSkills: readonly DshSkill[],
): GroupResources {
  const own = sections.filter((section) => section.kind === 'section')
  const ownNames = new Set(own.map((section) => section.name))
  const prompts: GroupPromptOption[] = own.map((section) => ({
    kind: 'section',
    name: section.name,
    label: section.name,
    source: section.source,
    origin: 'own',
    tokens: section.tokens,
  }))
  for (const section of live) {
    if (section.kind !== 'section') continue
    if (section.name.startsWith('dsh-csmm:')) continue
    if (ownNames.has(section.name)) continue
    if (prompts.some((entry) => entry.name === section.name)) continue
    prompts.push({
      kind: 'section',
      name: section.name,
      label: section.name,
      source: 'DSH',
      origin: 'dsh',
      tokens: section.tokens ?? 0,
    })
  }
  const tools: GroupToolOption[] = []
  for (const prompt of live) {
    if (prompt.kind !== 'tool') continue
    const name = prompt.name.startsWith('tool-schema:')
      ? prompt.name.slice('tool-schema:'.length)
      : prompt.name
    if (tools.some((entry) => entry.name === name)) continue
    tools.push({
      kind: 'tool',
      name,
      label: name,
      source: prompt.source?.label ?? '未分类',
      tokens: prompt.tokens ?? 0,
      ...(prompt.source ? { toolSource: prompt.source } : {}),
    })
  }
  return {
    prompts,
    tools,
    servers: servers.map((server) => ({
      kind: 'mcp',
      name: server.name,
      label: server.label || server.name,
      source: 'MCP',
      tokens: server.tokens,
    })),
    skills: skills.map((skill) => ({
      kind: 'skill',
      name: skill.name,
      label: skill.label || skill.name,
      source: '插件技能',
      tokens: skill.tokens,
    })),
    dshSkills: dshSkills.slice(),
  }
}

export function countGroupItems(
  items: readonly GroupItemRecord[],
  resources: GroupResources,
): GroupCounts {
  const counts: GroupCounts = {
    items: items.length,
    tokens: 0,
    sections: 0,
    tools: 0,
    skills: 0,
    mcp: 0,
  }
  for (const item of items) {
    if (item.kind === 'section') {
      counts.sections += 1
      counts.tokens += resources.prompts.find((entry) => entry.name === item.name)?.tokens ?? 0
    } else if (item.kind === 'tool') {
      counts.tools += 1
      counts.tokens += resources.tools.find((entry) => entry.name === item.name)?.tokens ?? 0
    } else if (item.kind === 'skill') {
      counts.skills += 1
      counts.tokens += resources.skills.find((entry) => entry.name === item.name)?.tokens ?? 0
    } else {
      counts.mcp += 1
      counts.tokens += resources.servers.find((entry) => entry.name === item.name)?.tokens ?? 0
    }
  }
  return counts
}

export function formatGroupCounts(counts: GroupCounts): string {
  return (
    counts.items +
    ' 项 · ≈' +
    counts.tokens +
    ' tokens · ' +
    counts.sections +
    ' 段 / ' +
    counts.tools +
    ' 工具 / ' +
    counts.skills +
    ' 技能 / ' +
    counts.mcp +
    ' MCP'
  )
}

export function groupScopeIsCurrent(group: GroupRecord, scope: Scope): boolean {
  return isSameScope(group.scope, scope)
}

export function groupStatusLabel(
  group: GroupRecord,
  activeGroupId: string | undefined,
  scope: Scope,
): string {
  if (groupScopeIsCurrent(group, scope) && activeGroupId === group.id) return '生效中'
  if (groupScopeIsCurrent(group, scope) && activeGroupId === '') return '本层不使用配置集'
  return '继承中'
}

export function activeGroupValue(activeGroup: Record<string, string>, scope: Scope): string {
  const id = activeGroup[scopeKey(scope)]
  if (id === undefined) return scope.kind === 'workspace' ? '__inherit' : '__none'
  if (id === '') return '__none'
  return id
}

export function uniqueGroupName(groups: readonly GroupRecord[], scope: Scope): string {
  const names = new Set(
    groups.filter((group) => groupScopeIsCurrent(group, scope)).map((group) => group.name),
  )
  let index = names.size + 1
  while (names.has('配置集 ' + index)) index += 1
  return '配置集 ' + index
}

export function selectPolicyState(
  skill: DshSkill,
  drafts: Record<string, SkillPolicyEntry> | undefined,
): SkillPolicyState {
  return drafts?.[groupPolicyKey(skill)]?.state ?? skill.policy
}

export function selectPolicyDraftCount(
  drafts: Record<string, SkillPolicyEntry> | undefined,
): number {
  return drafts ? Object.keys(drafts).length : 0
}

export function setPolicyDraftState(
  drafts: Record<string, SkillPolicyEntry> | undefined,
  skill: DshSkill,
  state: SkillPolicyState,
): Record<string, SkillPolicyEntry> {
  const next = { ...(drafts ?? {}) }
  const key = groupPolicyKey(skill)
  if (state === skill.policy) delete next[key]
  else next[key] = { name: skill.name, source: skill.source, state }
  return next
}

export function setPolicyDraftMany(
  drafts: Record<string, SkillPolicyEntry> | undefined,
  skills: readonly DshSkill[],
  state: SkillPolicyState,
): Record<string, SkillPolicyEntry> {
  let next = { ...(drafts ?? {}) }
  for (const skill of skills) next = setPolicyDraftState(next, skill, state)
  return next
}

export function filterGroupOptions<T extends { name: string; label: string; source: string }>(
  options: readonly T[],
  query: string,
  itemFilter: GroupItemFilter,
  items: readonly GroupItemRecord[],
  kind: GroupItemKind,
): T[] {
  const selected = groupItemKeys(items)
  const needle = query.trim().toLowerCase()
  return options.filter((option) => {
    if (itemFilter === 'selected' && !selected.has(itemKey(kind, option.name))) return false
    if (itemFilter === 'unselected' && selected.has(itemKey(kind, option.name))) return false
    if (!needle) return true
    return (
      option.name.toLowerCase().includes(needle) ||
      option.label.toLowerCase().includes(needle) ||
      option.source.toLowerCase().includes(needle)
    )
  })
}

export function filterDshSkills(
  skills: readonly DshSkill[],
  query: string,
  itemFilter: GroupItemFilter,
  drafts: Record<string, SkillPolicyEntry> | undefined,
): DshSkill[] {
  const needle = query.trim().toLowerCase()
  return skills.filter((skill) => {
    const state = selectPolicyState(skill, drafts)
    if (itemFilter === 'selected' && state === skill.policy) return false
    if (itemFilter === 'unselected' && state !== skill.policy) return false
    if (!needle) return true
    return (
      skill.name.toLowerCase().includes(needle) ||
      skill.description.toLowerCase().includes(needle) ||
      dshSkillOrigin(skill).toLowerCase().includes(needle) ||
      skill.source.toLowerCase().includes(needle)
    )
  })
}

export function laneShows(lane: GroupLane, kind: GroupItemKind): boolean {
  return lane === 'all' || lane === kind
}

export function dshSourceLabel(skill: DshSkill): string {
  const origin = dshSkillOrigin(skill)
  const known = DSH_SOURCE_LABEL[skill.source]
  return known || origin || skill.provider || '未知来源'
}

export function countDshPolicy(skills: readonly DshSkill[]): { enabled: number; total: number } {
  const total = skills.length
  const enabled = skills.filter((skill) => skill.policy === 'on').length
  return { enabled, total }
}
