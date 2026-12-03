import { describe, expect, it } from 'vitest'
import type { GroupRecord } from '../../../../src/shared/types'
import {
  groupActivateCommand,
  groupDeleteCommand,
  groupInheritCommand,
  groupNoneCommand,
  groupSaveCommand,
  skillPolicyCommand,
} from '../../../../src/UI-next/features/groups/commands'

const globalScope = { kind: 'global' as const }
const workspace = { kind: 'workspace' as const, id: 'w1' }

function group(patch: Partial<GroupRecord> = {}): GroupRecord {
  return {
    id: 'g1',
    name: '旧名称',
    scope: globalScope,
    enabled: true,
    items: [
      { kind: 'section', name: 'own' },
      { kind: 'tool', name: 'read' },
    ],
    ...patch,
  }
}

describe('group commands', () => {
  it('saves renamed groups and activates a minimal item-only snapshot', () => {
    const saved = groupSaveCommand(globalScope, group(), '新名称', [
      { kind: 'section', name: 'own' },
    ])
    expect(saved).toMatchObject({
      type: 'group.save',
      scope: globalScope,
      name: '新名称',
      group: { id: 'g1', name: '新名称', items: [{ kind: 'section', name: 'own' }] },
    })

    const activated = groupActivateCommand(globalScope, group(), '默认组', [
      { kind: 'tool', name: 'read' },
    ])
    expect(activated).toMatchObject({
      type: 'group.activate',
      name: '默认组',
      group: { id: 'g1', name: '默认组', items: [{ kind: 'tool', name: 'read' }] },
    })
    expect(groupDeleteCommand(globalScope, 'g1')).toEqual({
      type: 'group.delete',
      scope: globalScope,
      id: 'g1',
    })
    expect(groupInheritCommand(workspace)).toEqual({ type: 'group.inherit', scope: workspace })
    expect(groupNoneCommand(workspace)).toEqual({ type: 'group.none', scope: workspace })
  })

  it('only carries cwd to workspace policy commands', () => {
    const entry = { name: 'dsh-one', source: 'bundled', state: 'off' as const }
    expect(skillPolicyCommand(workspace, entry, '/repo')).toEqual({
      type: 'skill.policy',
      scope: workspace,
      name: 'dsh-one',
      source: 'bundled',
      state: 'off',
      cwd: '/repo',
    })
    expect(skillPolicyCommand(globalScope, entry, '/repo')).toEqual({
      type: 'skill.policy',
      scope: globalScope,
      name: 'dsh-one',
      source: 'bundled',
      state: 'off',
    })
  })
})
