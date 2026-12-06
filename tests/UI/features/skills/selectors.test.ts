import { describe, expect, it } from 'vitest'
import type {
  DshSkill,
  GroupRecord,
  SkillSummary,
  WorkspaceRecord,
} from '../../../../src/shared/types'
import {
  buildSkillDraft,
  firstSkillSelection,
  isDshShadowed,
  selectDshPolicyActions,
  selectDshSkillRows,
  selectDshSourceOptions,
  selectEffectiveSkillNames,
  selectGroupsUsingSkill,
  selectPluginSkillRows,
  selectPolicyStatusLabel,
  selectSkillCounts,
  selectSkillGroups,
  skillDraftDirty,
  skillFilePreview,
  skillRecordFromDraft,
} from '../../../../src/UI/features/skills/selectors'

const globalScope = { kind: 'global' as const }
const workspaceScope = { kind: 'workspace' as const, id: 'w1' }
const workspaces: WorkspaceRecord[] = [{ id: 'w1', title: '工作区', path: '/repo', trusted: true }]

function plugin(patch: Partial<SkillSummary> = {}): SkillSummary {
  return {
    name: 'alpha',
    label: 'Alpha 技能',
    scope: 'global',
    bytes: 2048,
    model: true,
    user: true,
    desc: '插件说明',
    tokens: 12,
    ...patch,
  }
}

function dsh(patch: Partial<DshSkill> = {}): DshSkill {
  return {
    name: 'dsh-one',
    description: 'DSH 说明',
    source: 'bundled',
    provider: 'DSH',
    model: true,
    user: true,
    origin: 'global',
    rootPriority: 10,
    rootLabel: '内置根',
    canDisable: true,
    policy: 'on',
    policyFrom: 'default',
    disabled: false,
    ...patch,
  }
}

function group(patch: Partial<GroupRecord> = {}): GroupRecord {
  return {
    id: 'g1',
    name: '默认组',
    scope: globalScope,
    enabled: true,
    items: [{ kind: 'skill', name: 'alpha' }],
    ...patch,
  }
}

describe('skills selectors', () => {
  it('builds editor drafts, dirty checks, SKILL.md previews and save records', () => {
    const base = buildSkillDraft(plugin({ whenToUse: '需要时' }), '正文')
    expect(base).toEqual({
      label: 'Alpha 技能',
      desc: '插件说明',
      text: '正文',
      model: true,
      user: true,
    })
    expect(skillDraftDirty({ ...base }, base)).toBe(false)
    expect(skillDraftDirty({ ...base, model: false }, base)).toBe(true)
    const preview = skillFilePreview('alpha', base)
    expect(preview).toContain('name: alpha')
    expect(preview).toContain('description: 插件说明')
    expect(preview).toContain('invocation: model, user')
    expect(preview).toContain('# Alpha 技能')
    expect(preview).toContain('正文')
    expect(
      skillRecordFromDraft(plugin({ whenToUse: '需要时' }), base, workspaceScope, 4),
    ).toMatchObject({
      name: 'alpha',
      scope: 'workspace',
      wsId: 'w1',
      label: 'Alpha 技能',
      desc: '插件说明',
      text: '正文',
      bytes: 4,
      whenToUse: '需要时',
      model: true,
      user: true,
    })
  })

  it('filters plugin skills by state, scope and query, and labels the resolved source', () => {
    const skills = [
      plugin(),
      plugin({ name: 'beta', label: 'Beta', scope: 'workspace', wsId: 'w1' }),
      plugin({ name: 'gamma', label: 'Gamma', enabled: false }),
    ]
    expect(selectPluginSkillRows(skills, [], 'all', '').map((row) => row.name)).toEqual([
      'alpha',
      'beta',
      'gamma',
    ])
    expect(selectPluginSkillRows(skills, [], 'disabled', '').map((row) => row.name)).toEqual([
      'gamma',
    ])
    expect(selectPluginSkillRows(skills, [], 'override', '').map((row) => row.name)).toEqual([
      'beta',
    ])
    expect(selectPluginSkillRows(skills, [], 'all', 'beta').map((row) => row.name)).toEqual([
      'beta',
    ])
    const gamma = selectPluginSkillRows(skills, [], 'disabled', '')[0]
    expect(gamma.enabled).toBe(false)
    expect(gamma.tags).not.toContain('已停用')
    expect(gamma.searchText).toContain('已停用')
    const alpha = selectPluginSkillRows(skills, [dsh({ name: 'alpha' })], 'all', '')[0]
    expect(alpha.tags).toContain('遮蔽同名 DSH')
    expect(alpha.meta).toBe('12 tok · 2.0 KB')
    expect(alpha.title).toBe('Alpha 技能')
  })

  it('filters DSH skills by disabled/override/source/query and marks effective shadows', () => {
    const skills = [plugin()]
    const entries = [
      dsh(),
      dsh({
        name: 'beta',
        source: 'project-dsh',
        provider: '项目',
        disabled: true,
        policy: 'off',
        policyFrom: 'workspace',
        whenToUse: '需要检索时',
      }),
      dsh({ name: 'alpha', source: 'user-dsh', provider: '用户' }),
    ]
    expect(
      selectDshSkillRows(entries, skills, globalScope, 'disabled', 'all', '').map(
        (row) => row.name,
      ),
    ).toEqual(['beta'])
    const beta = selectDshSkillRows(entries, skills, globalScope, 'disabled', 'all', '')[0]
    expect(beta.enabled).toBe(false)
    expect(beta.tags).not.toContain('已停用')
    expect(beta.searchText).toContain('已停用')
    expect(
      selectDshSkillRows(entries, skills, workspaceScope, 'override', 'all', '').map(
        (row) => row.name,
      ),
    ).toEqual(['beta'])
    expect(
      selectDshSkillRows(entries, skills, globalScope, 'all', '项目 .dsh', '').map(
        (row) => row.name,
      ),
    ).toEqual(['beta'])
    expect(
      selectDshSkillRows(entries, skills, globalScope, 'all', 'all', '检索').map((row) => row.name),
    ).toEqual(['beta'])

    const shadowed = selectDshSkillRows(
      entries,
      skills,
      globalScope,
      'all',
      'all',
      '',
      new Set(['alpha']),
    ).find((row) => row.name === 'alpha')
    expect(shadowed?.tags).toContain('被插件遮蔽')
    expect(shadowed?.enabled).toBe(true)
    expect(shadowed?.selection).toEqual({ kind: 'dsh', name: 'alpha' })
    expect(shadowed?.selection).not.toEqual({ kind: 'plugin', name: 'alpha' })

    const notEffective = selectDshSkillRows(
      entries,
      skills,
      globalScope,
      'all',
      'all',
      '',
      new Set(),
    ).find((row) => row.name === 'alpha')
    expect(notEffective?.tags).not.toContain('被插件遮蔽')
    expect(selectDshSourceOptions(entries).length).toBe(3)
  })

  it('groups plugin and filtered DSH rows by source, keeping an empty DSH group only when no catalog', () => {
    const rows = selectDshSkillRows(
      [dsh(), dsh({ name: 'beta', source: 'project-dsh', provider: '项目' })],
      [],
      globalScope,
      'all',
      'all',
      '',
    )
    const groups = selectSkillGroups(
      [],
      [dsh(), dsh({ name: 'beta', source: 'project-dsh' })],
      rows,
    )
    expect(groups.map((entry) => entry.label)).toEqual([
      '本插件技能',
      'DSH · 项目 .dsh',
      'DSH · DSH 内置',
    ])
    expect(
      groups.find((entry) => entry.key === 'dsh:DSH 内置')?.items.map((row) => row.name),
    ).toEqual(['dsh-one'])

    const filtered = selectSkillGroups([], [dsh()], [])
    expect(filtered.map((entry) => entry.key)).toEqual(['plugin'])
    expect(selectSkillGroups([], [], []).map((entry) => entry.label)).toEqual([
      '本插件技能',
      'DSH 技能',
    ])
    expect(firstSkillSelection(groups)).toEqual({ kind: 'dsh', name: 'beta' })
    expect(selectSkillCounts([], rows)).toEqual({ plugin: 0, dsh: 2, total: 2 })
  })

  it('derives policy actions and status from the current scope', () => {
    expect(selectDshPolicyActions(dsh(), globalScope).map((action) => action.value)).toEqual([
      'on',
      'off',
    ])
    expect(
      selectDshPolicyActions(dsh({ policyFrom: 'global' }), globalScope).map(
        (action) => action.value,
      ),
    ).toEqual(['inherit', 'on', 'off'])
    expect(selectDshPolicyActions(dsh(), workspaceScope)[0]).toEqual({
      value: 'inherit',
      label: '继承全局',
    })
    expect(selectDshPolicyActions(dsh({ canDisable: false }), workspaceScope)).toEqual([])
    expect(selectPolicyStatusLabel(dsh(), globalScope)).toBe('启用 · 默认')
    expect(selectPolicyStatusLabel(dsh({ policyFrom: 'global' }), workspaceScope)).toBe(
      '启用 · 继承全局',
    )
    expect(selectPolicyStatusLabel(dsh({ policyFrom: 'workspace' }), workspaceScope)).toBe(
      '启用 · 本层覆盖',
    )
  })

  it('resolves the winning layer for effective skills and group membership', () => {
    const groups = [
      group(),
      group({
        id: 'g2',
        name: '工作区组',
        scope: workspaceScope,
        items: [{ kind: 'skill', name: 'beta' }],
      }),
    ]
    expect([
      ...selectEffectiveSkillNames({ 'global:': 'g1' }, groups, workspaceScope, workspaces),
    ]).toEqual(['alpha'])
    expect([
      ...selectEffectiveSkillNames(
        { 'global:': 'g1', 'workspace:w1': 'g2' },
        groups,
        workspaceScope,
        workspaces,
      ),
    ]).toEqual(['beta'])
    expect(
      selectEffectiveSkillNames(
        { 'global:': 'g1', 'workspace:w1': '' },
        groups,
        workspaceScope,
        workspaces,
      ).size,
    ).toBe(0)
    expect(
      selectEffectiveSkillNames({ 'global:': 'g1', 'workspace:w1': 'g2' }, groups, workspaceScope, [
        { ...workspaces[0], trusted: false },
      ]),
    ).toEqual(new Set(['alpha']))
    expect(
      selectEffectiveSkillNames(
        { 'global:': 'g1', 'workspace:w1': 'g2' },
        groups,
        workspaceScope,
        [],
      ),
    ).toEqual(new Set(['alpha']))
    expect(selectGroupsUsingSkill(groups, 'beta')).toEqual(['工作区组'])
    expect(isDshShadowed(dsh({ name: 'alpha' }), [plugin()], new Set(['alpha']))).toBe(true)
    expect(isDshShadowed(dsh({ name: 'alpha' }), [plugin()], new Set())).toBe(false)
  })
})
