import { describe, expect, it } from 'vitest'
import type {
  CustomPromptRecord,
  GroupRecord,
  PromptSectionView,
  SectionRecord,
} from '../../../../src/shared/types'
import {
  firstPromptSelection,
  selectGroupsUsing,
  selectPromptCounts,
  selectPromptDetail,
  selectPromptGroups,
} from '../../../../src/UI-next/features/prompts/selectors'

const scope = { kind: 'global' as const }
const sections: SectionRecord[] = [
  { name: 'own', source: 'prompt', tokens: 10, kind: 'section', text: '自有段落' },
  { name: 'own-ctx', source: 'prompt', tokens: 5, kind: 'context', text: '自有上下文' },
]
const live: PromptSectionView[] = [
  { name: 'own', kind: 'section', tokens: 99, text: '运行时同名段落' },
  { name: 'dsh', kind: 'section', tokens: 20, text: 'DSH 段落' },
  { name: 'dsh-csmm:skip', kind: 'section', tokens: 1, text: '跳过' },
  { name: 'ctx', kind: 'context', tokens: 7, text: '运行时上下文' },
  { name: 'tool-schema:read', kind: 'tool', tokens: 30, text: '读取工具' },
]
const customs: CustomPromptRecord[] = [
  { id: 'c1', title: '本地规则', scope, text: '规则正文', enabled: true },
  { id: 'c2', title: '别的作用域', scope: { kind: 'workspace', id: 'w1' }, text: 'x' },
]

describe('prompt selectors', () => {
  it('merges own, live, context and tool entries into four groups', () => {
    const groups = selectPromptGroups(customs, sections, live, scope, '', 'all')
    expect(groups.map((group) => group.key)).toEqual(['custom', 'section', 'context', 'tool'])
    const section = groups.find((group) => group.key === 'section')
    expect(section?.items.map((item) => item.name)).toEqual(['own', 'dsh'])
    expect(section?.items[0].source).toBe('prompt')
    expect(groups.find((group) => group.key === 'context')?.items.map((item) => item.name)).toEqual(
      ['ctx'],
    )
    expect(groups.find((group) => group.key === 'tool')?.items.map((item) => item.name)).toEqual([
      'read',
    ])
    expect(groups.find((group) => group.key === 'custom')?.items.map((item) => item.name)).toEqual([
      'c1',
    ])
  })

  it('filters by type and query and counts scoped entries', () => {
    expect(selectPromptCounts(customs, sections, live, scope)).toEqual({
      all: 5,
      custom: 1,
      section: 2,
      context: 1,
      tool: 1,
    })
    const searched = selectPromptGroups(customs, sections, live, scope, 'dsh', 'section')
    expect(searched).toHaveLength(1)
    expect(searched[0].items.map((item) => item.name)).toEqual(['dsh'])
    const customOnly = selectPromptGroups(customs, sections, live, scope, '', 'custom')
    expect(customOnly.map((group) => group.key)).toEqual(['custom'])
  })

  it('prefers own sections, live contexts and strips the tool prefix in details', () => {
    expect(
      selectPromptDetail(customs, sections, live, { kind: 'section', name: 'own' }),
    ).toMatchObject({
      text: '自有段落',
      source: 'prompt',
      readOnly: true,
    })
    expect(
      selectPromptDetail(customs, sections, live, { kind: 'context', name: 'ctx' }),
    ).toMatchObject({
      text: '运行时上下文',
      source: 'DSH · 运行上下文',
    })
    expect(
      selectPromptDetail(customs, sections, live, { kind: 'tool', name: 'read' }),
    ).toMatchObject({
      title: 'read',
      kindLabel: '工具定义',
      text: '读取工具',
    })
    expect(selectPromptDetail(customs, sections, live, { kind: 'custom', id: 'c1' })).toMatchObject(
      {
        title: '本地规则',
        readOnly: false,
      },
    )
    expect(
      selectPromptDetail(customs, sections, live, { kind: 'custom', id: 'missing' }),
    ).toBeNull()
  })

  it('finds group membership only for sections and tools', () => {
    const groups: GroupRecord[] = [
      {
        id: 'g1',
        name: '默认组',
        scope,
        enabled: true,
        items: [
          { kind: 'section', name: 'own' },
          { kind: 'tool', name: 'read' },
        ],
      },
    ]
    expect(
      selectGroupsUsing(groups, { kind: 'section', name: 'own' }).map((group) => group.name),
    ).toEqual(['默认组'])
    expect(selectGroupsUsing(groups, { kind: 'tool', name: 'read' })).toHaveLength(1)
    expect(selectGroupsUsing(groups, { kind: 'context', name: 'ctx' })).toEqual([])
    expect(selectGroupsUsing(groups, { kind: 'custom', id: 'c1' })).toEqual([])
    expect(
      firstPromptSelection(selectPromptGroups(customs, sections, live, scope, '', 'all')),
    ).toEqual({
      kind: 'custom',
      id: 'c1',
    })
  })
})
