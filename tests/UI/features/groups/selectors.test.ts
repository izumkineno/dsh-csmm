import { describe, expect, it } from 'vitest'
import type {
  DshSkill,
  GroupItemRecord,
  GroupRecord,
  PromptSectionView,
  SectionRecord,
} from '../../../../src/shared/types'
import {
  activeGroupValue,
  buildGroupResources,
  countGroupItems,
  filterDshSkills,
  filterGroupOptions,
  formatGroupCounts,
  groupItemsDirty,
  groupScopeIsCurrent,
  groupStatusLabel,
  groupToolsBySource,
  setPolicyDraftMany,
  setPolicyDraftState,
  toggleGroupItem,
  uniqueGroupName,
} from '../../../../src/UI/features/groups/selectors'
import { groupPolicyKey } from '../../../../src/UI/features/groups/state'

const globalScope = { kind: 'global' as const }
const workspace = { kind: 'workspace' as const, id: 'w1' }

function own(name: string, patch: Partial<SectionRecord> = {}): SectionRecord {
  return { name, source: 'prompt', tokens: 10, kind: 'section', text: name, ...patch }
}

function live(name: string, patch: Partial<PromptSectionView> = {}): PromptSectionView {
  return { name, kind: 'section', tokens: 5, text: name, ...patch }
}

function dsh(name: string, patch: Partial<DshSkill> = {}): DshSkill {
  return {
    name,
    description: '说明',
    source: 'bundled',
    provider: 'DSH',
    model: true,
    user: true,
    origin: 'global',
    rootPriority: 10,
    rootLabel: '内置',
    canDisable: true,
    policy: 'on',
    policyFrom: 'default',
    disabled: false,
    ...patch,
  }
}

function group(patch: Partial<GroupRecord> = {}): GroupRecord {
  return { id: 'g1', name: '默认组', scope: globalScope, enabled: true, items: [], ...patch }
}

describe('group selectors', () => {
  it('groups tools by their classified source', () => {
    const resources = buildGroupResources(
      [],
      [
        live('tool-schema:omd_state_write', {
          kind: 'tool',
          tokens: 5,
          source: {
            kind: 'plugin',
            id: 'oh-my-dsh',
            label: 'oh-my-dsh',
            inferred: true,
            presets: ['standard'],
          },
        }),
        live('tool-schema:read', {
          kind: 'tool',
          tokens: 5,
          source: {
            kind: 'builtin',
            id: 'dsh',
            label: 'DSH 内置',
            inferred: true,
            presets: ['cordis', 'standard'],
          },
        }),
        live('tool-schema:unknown_tool', { kind: 'tool', tokens: 5 }),
      ],
      [],
      [],
      [],
    )
    const groups = groupToolsBySource(resources.tools)
    const builtin = groups.find((group) => group.key === 'builtin:dsh')
    expect(builtin?.inferred).toBe(true)
    expect(builtin?.presets).toEqual(['cordis', 'standard'])
    expect(builtin?.tools.map((tool) => tool.name)).toEqual(['read'])
    expect(groups.find((group) => group.key === 'plugin:oh-my-dsh')).toBeTruthy()
    expect(groups.at(-1)?.key).toBe('unknown')
  })

  it('merges own and DSH prompt sections, strips tool prefixes, and skips internal sections', () => {
    const resources = buildGroupResources(
      [own('own', { tokens: 10 })],
      [
        live('own', { tokens: 99 }),
        live('dsh'),
        live('dsh-csmm:internal'),
        live('tool-schema:read', { kind: 'tool', tokens: 30 }),
      ],
      [{ name: 'mcp-one', label: 'MCP 一', tokens: 7 }],
      [{ name: 'alpha', label: 'Alpha', tokens: 12 }],
      [dsh('dsh-one')],
    )
    expect(resources.prompts.map((entry) => entry.name)).toEqual(['own', 'dsh'])
    expect(resources.prompts[0].tokens).toBe(10)
    expect(resources.tools).toEqual([
      { kind: 'tool', name: 'read', label: 'read', source: '未分类', tokens: 30 },
    ])
    expect(resources.servers[0]).toMatchObject({ name: 'mcp-one', tokens: 7 })
    expect(resources.skills[0]).toMatchObject({ name: 'alpha', tokens: 12 })
    expect(resources.dshSkills.map((skill) => skill.name)).toEqual(['dsh-one'])
  })

  it('toggles members, counts tokens, and filters by query and selection', () => {
    const items: GroupItemRecord[] = [{ kind: 'section', name: 'own' }]
    const added = toggleGroupItem(items, 'tool', 'read', true)
    expect(added).toEqual([
      { kind: 'section', name: 'own' },
      { kind: 'tool', name: 'read' },
    ])
    expect(toggleGroupItem(added, 'tool', 'read', false)).toEqual([
      { kind: 'section', name: 'own' },
    ])
    expect(groupItemsDirty(added, [...added].reverse())).toBe(false)
    expect(groupItemsDirty(added, [])).toBe(true)

    const resources = buildGroupResources(
      [own('own', { tokens: 10 })],
      [live('tool-schema:read', { kind: 'tool', tokens: 30 })],
      [],
      [],
      [],
    )
    const counts = countGroupItems(added, resources)
    expect(counts).toEqual({ items: 2, tokens: 40, sections: 1, tools: 1, skills: 0, mcp: 0 })
    expect(formatGroupCounts(counts)).toBe('2 项 · ≈40 tokens · 1 段 / 1 工具 / 0 技能 / 0 MCP')
    expect(filterGroupOptions(resources.prompts, 'ow', 'all', added, 'section')).toHaveLength(1)
    expect(filterGroupOptions(resources.prompts, '', 'unselected', added, 'section')).toHaveLength(
      0,
    )
    expect(filterGroupOptions(resources.tools, '', 'selected', added, 'tool')).toHaveLength(1)
  })

  it('tracks policy drafts and filters DSH skills by their pending state', () => {
    const one = dsh('dsh-one')
    const two = dsh('dsh-two', { source: 'user-agents' })
    let drafts = setPolicyDraftState(undefined, one, 'off')
    expect(drafts[groupPolicyKey(one)]).toEqual({
      name: 'dsh-one',
      source: 'bundled',
      state: 'off',
    })
    drafts = setPolicyDraftState(drafts, one, 'on')
    expect(drafts).toEqual({})
    drafts = setPolicyDraftMany(undefined, [one, two], 'off')
    expect(Object.keys(drafts)).toHaveLength(2)
    expect(filterDshSkills([one, two], '', 'selected', drafts)).toHaveLength(2)
    expect(filterDshSkills([one, two], '', 'unselected', drafts)).toHaveLength(0)
  })

  it('resolves active values, scope ownership, status, and unique names', () => {
    expect(activeGroupValue({}, globalScope)).toBe('__none')
    expect(activeGroupValue({}, workspace)).toBe('__inherit')
    expect(activeGroupValue({ 'workspace:w1': '' }, workspace)).toBe('__none')
    expect(activeGroupValue({ 'workspace:w1': 'g1' }, workspace)).toBe('g1')
    expect(groupScopeIsCurrent(group(), globalScope)).toBe(true)
    expect(groupScopeIsCurrent(group(), workspace)).toBe(false)
    expect(groupStatusLabel(group(), 'g1', globalScope)).toBe('生效中')
    expect(groupStatusLabel(group(), '', globalScope)).toBe('本层不使用配置集')
    expect(uniqueGroupName([group({ name: '配置集 2' })], globalScope)).toBe('配置集 3')
    expect(uniqueGroupName([group({ name: '配置集 1' })], globalScope)).toBe('配置集 2')
  })
})
