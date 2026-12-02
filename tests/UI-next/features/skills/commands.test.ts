import { describe, expect, it } from 'vitest'
import {
  deleteSkillCommand,
  skillPolicyCommand,
  toggleSkillCommand,
} from '../../../../src/UI-next/features/skills/commands'

const workspace = { kind: 'workspace' as const, id: 'w1' }

describe('skills commands', () => {
  it('builds policy commands with the effective cwd only when provided', () => {
    expect(skillPolicyCommand(workspace, 'alpha', 'project-dsh', 'off', '/repo')).toEqual({
      type: 'skill.policy',
      scope: workspace,
      name: 'alpha',
      source: 'project-dsh',
      state: 'off',
      cwd: '/repo',
    })
    expect(skillPolicyCommand({ kind: 'global' }, 'alpha', 'bundled', 'inherit')).toEqual({
      type: 'skill.policy',
      scope: { kind: 'global' },
      name: 'alpha',
      source: 'bundled',
      state: 'inherit',
    })
  })

  it('builds toggle and delete commands', () => {
    expect(toggleSkillCommand(workspace, 'alpha')).toEqual({
      type: 'skill.toggle',
      scope: workspace,
      name: 'alpha',
    })
    expect(deleteSkillCommand(workspace, 'alpha')).toEqual({
      type: 'skill.delete',
      scope: workspace,
      name: 'alpha',
    })
  })
})
