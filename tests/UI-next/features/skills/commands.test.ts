import { describe, expect, it } from 'vitest'
import {
  copySkillCommand,
  deleteSkillCommand,
  saveSkillCommand,
  skillPolicyCommand,
  toggleSkillCommand,
} from '../../../../src/UI-next/features/skills/commands'
import type { SkillRecord } from '../../../../src/shared/types'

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

  it('builds save and copy commands', () => {
    const record: SkillRecord = {
      name: 'alpha',
      label: 'Alpha 技能',
      scope: 'workspace',
      wsId: 'w1',
      bytes: 4,
      model: true,
      user: true,
      desc: '说明',
      text: '正文',
    }
    expect(saveSkillCommand(workspace, record)).toEqual({
      type: 'skill.save',
      scope: workspace,
      skill: record,
    })
    expect(copySkillCommand({ kind: 'global' }, workspace, ['alpha'])).toEqual({
      type: 'skill.copy',
      from: { kind: 'global' },
      to: workspace,
      names: ['alpha'],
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
