/** 技能选择器：来源分组、遮蔽解析与编辑器基线。 */

import type {
  DshSkill,
  GroupRecord,
  Scope,
  SkillRecord,
  SkillSummary,
  WorkspaceRecord,
} from '../../../shared/types'
import { scopeKey } from '../../shared/lib/scope'
import { DSH_SOURCE_LABEL, dshSkillOrigin, policyStateLabel } from './sourceLabels'
import type { SkillDraft, SkillFilter, SkillSelection } from './state'

export interface SkillRow {
  selection: SkillSelection
  title: string
  name: string
  description: string
  meta: string
  tags: string[]
  enabled: boolean
  sourceLabel: string
  searchText: string
}

export interface SkillGroup {
  key: string
  label: string
  items: SkillRow[]
}

export interface SkillCounts {
  plugin: number
  dsh: number
  total: number
}

export interface DshPolicyAction {
  value: 'on' | 'off' | 'inherit'
  label: string
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return bytes + ' B'
  return (bytes / 1024).toFixed(1) + ' KB'
}

function matches(haystacks: Array<string | undefined>, query: string): boolean {
  const needle = query.trim().toLowerCase()
  if (!needle) return true
  return haystacks.some((value) => (value ?? '').toLowerCase().includes(needle))
}

function pluginEnabled(skill: SkillSummary): boolean {
  return skill.enabled !== false
}

/** 与宿主 materialize 一致：生效分组包含该技能，且定义未停用，才遮蔽同名 DSH。 */
export function selectEffectiveSkillNames(
  activeGroup: Record<string, string>,
  groups: GroupRecord[],
  scope: Scope,
  workspaces: WorkspaceRecord[],
): Set<string> {
  const chain: Scope[] = [{ kind: 'global' }]
  if (scope.kind === 'workspace') {
    const workspace = workspaces.find((entry) => entry.id === scope.id)
    if (workspace?.trusted !== false) chain.push({ kind: 'workspace', id: scope.id })
  }
  for (let index = chain.length - 1; index >= 0; index -= 1) {
    const key = scopeKey(chain[index])
    if (!(key in activeGroup)) continue
    const groupId = activeGroup[key]
    if (!groupId) return new Set()
    const group = groups.find((entry) => entry.id === groupId)
    if (group) {
      return new Set(group.items.filter((item) => item.kind === 'skill').map((item) => item.name))
    }
  }
  return new Set()
}

export function isDshShadowed(
  skill: DshSkill,
  skills: SkillSummary[],
  effectiveSkills: Set<string>,
): boolean {
  if (!effectiveSkills.has(skill.name)) return false
  return skills.some((entry) => entry.name === skill.name && pluginEnabled(entry))
}

export function selectDshSourceOptions(dshSkills: DshSkill[]): string[] {
  return [...new Set(dshSkills.map((skill) => dshSkillOrigin(skill)))].sort((left, right) =>
    left.localeCompare(right, 'zh-Hans-CN'),
  )
}

export function selectPluginSkillRows(
  skills: SkillSummary[],
  dshSkills: DshSkill[],
  filter: SkillFilter,
  query: string,
): SkillRow[] {
  const dshNames = new Set(dshSkills.map((skill) => skill.name))
  return skills
    .filter((skill) => {
      if (filter === 'disabled' && pluginEnabled(skill)) return false
      if (filter === 'override' && skill.scope !== 'workspace') return false
      return matches([skill.name, skill.label, skill.desc], query)
    })
    .map((skill) => {
      const enabled = pluginEnabled(skill)
      const tags = [skill.scope === 'global' ? '全局' : '工作区']
      if (skill.bundled) tags.push('内置')
      else tags.push('插件')
      if (enabled && dshNames.has(skill.name)) tags.push('遮蔽同名 DSH')
      if (skill.copiedFrom)
        tags.push('复制自' + (skill.copiedFrom.from === 'global' ? '全局' : '工作区'))
      return {
        selection: { kind: 'plugin' as const, name: skill.name },
        title: skill.label || skill.name,
        name: skill.name,
        description: skill.desc || '无描述',
        meta: skill.tokens + ' tok · ' + formatBytes(skill.bytes),
        tags,
        enabled,
        sourceLabel: '插件',
        searchText: [skill.name, skill.label, skill.desc, enabled ? '' : '已停用', ...tags]
          .filter(Boolean)
          .join(' ')
          .toLowerCase(),
      }
    })
}

export function selectDshSkillRows(
  dshSkills: DshSkill[],
  skills: SkillSummary[],
  scope: Scope,
  filter: SkillFilter,
  sourceFilter: string,
  query: string,
  effectiveSkills: Set<string> = new Set(),
): SkillRow[] {
  return dshSkills
    .filter((skill) => {
      if (filter === 'disabled' && !skill.disabled) return false
      if (filter === 'override' && skill.policyFrom !== scope.kind) return false
      if (sourceFilter !== 'all' && dshSkillOrigin(skill) !== sourceFilter) return false
      return matches(
        [skill.name, skill.description, skill.whenToUse, skill.source, skill.provider],
        query,
      )
    })
    .map((skill) => {
      const sourceLabel = dshSkillOrigin(skill)
      const shadowed = isDshShadowed(skill, skills, effectiveSkills)
      const tags = [skill.origin === 'workspace' ? '工作区' : '全局']
      if (shadowed) tags.push('被插件遮蔽')
      if (skill.model && !skill.user) tags.push('仅模型')
      if (!skill.model && skill.user) tags.push('仅用户')
      if (!skill.model && !skill.user) tags.push('仅人工')
      return {
        selection: { kind: 'dsh' as const, name: skill.name },
        title: skill.name,
        name: skill.name,
        description: skill.description || '无描述',
        meta: [sourceLabel, skill.provider].filter(Boolean).join(' · '),
        tags,
        enabled: !skill.disabled,
        sourceLabel,
        searchText: [
          skill.name,
          skill.description,
          skill.whenToUse,
          skill.source,
          skill.provider,
          sourceLabel,
          skill.disabled ? '已停用' : '',
          ...tags,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase(),
      }
    })
}

export function selectSkillCounts(pluginRows: SkillRow[], dshRows: SkillRow[]): SkillCounts {
  return {
    plugin: pluginRows.length,
    dsh: dshRows.length,
    total: pluginRows.length + dshRows.length,
  }
}

/** 插件技能一个组；DSH 按来源各一个组，来源为空时保留一个空组。 */
export function selectSkillGroups(
  pluginRows: SkillRow[],
  allDshSkills: DshSkill[],
  dshRows: SkillRow[],
): SkillGroup[] {
  const groups: SkillGroup[] = [{ key: 'plugin', label: '本插件技能', items: pluginRows }]
  const sources = selectDshSourceOptions(allDshSkills)
  if (sources.length === 0) {
    groups.push({ key: 'dsh', label: 'DSH 技能', items: [] })
    return groups
  }
  const visibleSources = new Set(dshRows.map((row) => row.sourceLabel))
  for (const source of sources) {
    if (!visibleSources.has(source)) continue
    groups.push({
      key: 'dsh:' + source,
      label: 'DSH · ' + source,
      items: dshRows.filter((row) => row.sourceLabel === source),
    })
  }
  return groups
}

export function firstSkillSelection(groups: SkillGroup[]): SkillSelection | null {
  for (const group of groups) {
    const first = group.items[0]
    if (first) return first.selection
  }
  return null
}

export function selectGroupsUsingSkill(groups: GroupRecord[], name: string): string[] {
  return groups
    .filter((group) => group.items.some((item) => item.kind === 'skill' && item.name === name))
    .map((group) => group.name)
}

export function selectDshPolicyActions(skill: DshSkill, scope: Scope): DshPolicyAction[] {
  if (!skill.canDisable) return []
  const actions: DshPolicyAction[] = []
  if (scope.kind === 'workspace') actions.push({ value: 'inherit', label: '继承全局' })
  else if (skill.policyFrom === 'global') actions.push({ value: 'inherit', label: '恢复默认' })
  actions.push({ value: 'on', label: '启用' })
  actions.push({ value: 'off', label: '停用' })
  return actions
}

export function selectPolicyStatusLabel(skill: DshSkill, scope: Scope): string {
  const origin =
    skill.policyFrom === 'default'
      ? '默认'
      : skill.policyFrom === 'global' && scope.kind === 'workspace'
        ? '继承全局'
        : '本层覆盖'
  return policyStateLabel(skill.policy) + ' · ' + origin
}

export function selectDshInvocationLabel(skill: DshSkill): string {
  const model = skill.model ? '模型可调用' : skill.user ? '仅用户可用' : '不可调用'
  return model + ' · ' + (skill.user ? '用户可调用' : '不向用户暴露')
}

export function selectDshSourceLabel(skill: DshSkill): string {
  return (DSH_SOURCE_LABEL[skill.source] ?? skill.source) + ' · ' + skill.provider
}

/** 编辑器基线：元数据来自快照，正文来自按需读取的缓存。 */
export function buildSkillDraft(skill: SkillSummary, text: string): SkillDraft {
  return {
    label: skill.label,
    desc: skill.desc,
    text,
    model: skill.model,
    user: skill.user,
  }
}

export function skillDraftDirty(draft: SkillDraft, base: SkillDraft): boolean {
  return (
    draft.label !== base.label ||
    draft.desc !== base.desc ||
    draft.text !== base.text ||
    draft.model !== base.model ||
    draft.user !== base.user
  )
}

/** 编辑器预览与旧 UI 一致：合成 frontmatter + 标题 + 正文。 */
export function skillFilePreview(name: string, draft: SkillDraft): string {
  const lines = ['---', 'name: ' + name, 'description: ' + draft.desc]
  const invocation = [draft.model ? 'model' : '', draft.user ? 'user' : ''].filter(Boolean)
  if (invocation.length) lines.push('invocation: ' + invocation.join(', '))
  lines.push('---', '', '# ' + (draft.label || name), '', draft.text)
  return lines.join('\n')
}

/** 保存草稿时保留快照里的其余字段；目标作用域由调用方给出。 */
export function skillRecordFromDraft(
  skill: SkillSummary,
  draft: SkillDraft,
  scope: Scope,
  bytes: number,
): SkillRecord {
  return {
    name: skill.name,
    label: draft.label,
    scope: scope.kind,
    wsId: scope.kind === 'workspace' ? (scope.id ?? undefined) : undefined,
    bytes,
    model: draft.model,
    user: draft.user,
    desc: draft.desc,
    text: draft.text,
    ...(skill.whenToUse ? { whenToUse: skill.whenToUse } : {}),
    ...(skill.enabled !== undefined ? { enabled: skill.enabled } : {}),
    ...(skill.bundled !== undefined ? { bundled: skill.bundled } : {}),
    ...(skill.copiedFrom ? { copiedFrom: skill.copiedFrom } : {}),
  }
}
