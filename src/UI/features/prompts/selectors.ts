/** 提示词选择器：自有/DSH 合并、分组与归属。 */

import type {
  CustomPromptRecord,
  GroupRecord,
  PromptSectionView,
  Scope,
  SectionRecord,
} from '../../../shared/types'
import { tokenEstimate } from '../../../shared/resolve'
import { isSameScope } from '../../shared/lib/scope'
import type { PromptDetailKind, PromptFilter, PromptSelection } from './state'

export interface PromptEntry {
  selection: PromptSelection
  name: string
  title: string
  source: string
  tokens: number
  kindLabel: string
  searchText: string
  enabled?: boolean
}

export interface PromptGroup {
  key: PromptFilter
  label: string
  items: PromptEntry[]
}

export interface PromptDetailView {
  selection: PromptSelection
  title: string
  kindLabel: string
  source: string
  tokens: number
  text: string
  readOnly: boolean
}

const KIND_LABEL: Record<PromptDetailKind | 'custom', string> = {
  custom: '自定义',
  section: '提示词段',
  context: '运行上下文',
  tool: '工具定义',
}

function ownSection(
  records: SectionRecord[],
  name: string,
  kind: PromptDetailKind,
): SectionRecord | undefined {
  return records.find((entry) => entry.name === name && entry.kind === kind)
}

function liveSection(
  prompts: PromptSectionView[],
  name: string,
  kind: PromptDetailKind,
): PromptSectionView | undefined {
  return prompts.find((entry) => entry.name === name && entry.kind === kind)
}

function ownEntry(record: SectionRecord): PromptEntry {
  return {
    selection: { kind: record.kind === 'context' ? 'context' : 'section', name: record.name },
    name: record.name,
    title: record.name,
    source: record.source,
    tokens: record.tokens,
    kindLabel: KIND_LABEL[record.kind === 'context' ? 'context' : 'section'],
    searchText: (record.name + ' ' + record.source).toLowerCase(),
  }
}

function liveEntry(record: PromptSectionView, source: string): PromptEntry {
  const kind = record.kind === 'tool' ? 'tool' : record.kind
  const name = kind === 'tool' ? record.name.slice('tool-schema:'.length) : record.name
  return {
    selection: kind === 'tool' ? { kind: 'tool', name } : { kind, name },
    name,
    title: name,
    source,
    tokens: record.tokens,
    kindLabel: KIND_LABEL[kind],
    searchText: (name + ' ' + source).toLowerCase(),
  }
}

function customEntry(record: CustomPromptRecord): PromptEntry {
  return {
    selection: { kind: 'custom', id: record.id },
    name: record.id,
    title: record.title,
    source: '本层自定义',
    tokens: tokenEstimate(record.text),
    kindLabel: KIND_LABEL.custom,
    searchText: (record.title + ' ' + record.id).toLowerCase(),
    enabled: record.enabled !== false,
  }
}

/** 与旧 promptCatalog 相同：自有段优先，DSH 段去重；上下文优先运行时装配结果。 */
export function selectPromptEntries(
  sections: SectionRecord[],
  live: PromptSectionView[],
): Pick<PromptGroup, 'key' | 'label' | 'items'>[] {
  const ownSections = sections.filter((entry) => entry.kind === 'section')
  const ownNames = new Set(ownSections.map((entry) => entry.name))
  const liveSections = live
    .filter(
      (entry) =>
        entry.kind === 'section' &&
        !entry.name.startsWith('dsh-csmm:') &&
        !ownNames.has(entry.name),
    )
    .map((entry) => liveEntry(entry, 'DSH'))
  const liveContexts = live
    .filter((entry) => entry.kind === 'context')
    .map((entry) => liveEntry(entry, 'DSH · 运行上下文'))
  const contexts = liveContexts.length
    ? liveContexts
    : sections.filter((entry) => entry.kind === 'context').map(ownEntry)
  const tools = live
    .filter((entry) => entry.kind === 'tool' && entry.name.startsWith('tool-schema:'))
    .map((entry) => liveEntry(entry, 'DSH'))

  return [
    { key: 'section', label: '提示词段', items: [...ownSections.map(ownEntry), ...liveSections] },
    { key: 'context', label: '运行上下文', items: contexts },
    { key: 'tool', label: '工具定义', items: tools },
  ]
}

export function selectPromptGroups(
  customs: CustomPromptRecord[],
  sections: SectionRecord[],
  live: PromptSectionView[],
  scope: Scope,
  query: string,
  filter: PromptFilter = 'all',
): PromptGroup[] {
  const scopeCustoms = customs.filter((entry) => isSameScope(entry.scope, scope)).map(customEntry)
  const groups = selectPromptEntries(sections, live)
  const groupsWithCustom: PromptGroup[] = [
    { key: 'custom', label: '自定义提示词', items: scopeCustoms },
    ...groups,
  ]
  const needle = query.trim().toLowerCase()
  return groupsWithCustom
    .filter((group) => filter === 'all' || group.key === filter)
    .map((group) => ({
      ...group,
      items: needle ? group.items.filter((item) => item.searchText.includes(needle)) : group.items,
    }))
}

export function selectPromptDetail(
  customs: CustomPromptRecord[],
  sections: SectionRecord[],
  live: PromptSectionView[],
  selection: PromptSelection | null,
): PromptDetailView | null {
  if (!selection) return null
  if (selection.kind === 'custom') {
    const record = customs.find((entry) => entry.id === selection.id)
    if (!record) return null
    return {
      selection,
      title: record.title,
      kindLabel: KIND_LABEL.custom,
      source: '本层自定义',
      tokens: tokenEstimate(record.text),
      text: record.text,
      readOnly: false,
    }
  }

  if (selection.kind === 'section') {
    const own = ownSection(sections, selection.name, 'section')
    const found = own ?? liveSection(live, selection.name, 'section')
    if (!found) return null
    return {
      selection,
      title: selection.name,
      kindLabel: KIND_LABEL.section,
      source: own ? own.source : 'DSH',
      tokens: found.tokens,
      text: found.text,
      readOnly: true,
    }
  }

  if (selection.kind === 'context') {
    const dsh = liveSection(live, selection.name, 'context')
    const own = ownSection(sections, selection.name, 'context')
    const found = dsh ?? own
    if (!found) return null
    return {
      selection,
      title: selection.name,
      kindLabel: KIND_LABEL.context,
      source: dsh ? 'DSH · 运行上下文' : (own?.source ?? '宿主'),
      tokens: found.tokens,
      text: found.text,
      readOnly: true,
    }
  }

  const tool = live.find(
    (entry) => entry.kind === 'tool' && entry.name === 'tool-schema:' + selection.name,
  )
  if (!tool) return null
  return {
    selection,
    title: selection.name,
    kindLabel: KIND_LABEL.tool,
    source: 'DSH · 工具定义',
    tokens: tool.tokens,
    text: tool.text,
    readOnly: true,
  }
}

export function selectPromptCounts(
  customs: CustomPromptRecord[],
  sections: SectionRecord[],
  live: PromptSectionView[],
  scope: Scope,
): Record<PromptFilter, number> {
  const groups = selectPromptGroups(customs, sections, live, scope, '', 'all')
  const count = (key: PromptFilter) => groups.find((group) => group.key === key)?.items.length ?? 0
  return {
    all: groups.reduce((sum, group) => sum + group.items.length, 0),
    custom: count('custom'),
    section: count('section'),
    context: count('context'),
    tool: count('tool'),
  }
}

export function firstPromptSelection(groups: PromptGroup[]): PromptSelection | null {
  for (const group of groups) {
    const item = group.items[0]
    if (item) return item.selection
  }
  return null
}

/** 找出包含该条目的配置集；上下文与自定义提示词不属于配置集。 */
export function selectGroupsUsing(
  groups: GroupRecord[],
  selection: PromptSelection | null,
): GroupRecord[] {
  if (!selection || selection.kind === 'context' || selection.kind === 'custom') return []
  const kind = selection.kind === 'section' ? 'section' : 'tool'
  return groups.filter((group) =>
    group.items.some((item) => item.kind === kind && item.name === selection.name),
  )
}
