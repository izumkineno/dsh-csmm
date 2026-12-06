/** 技能写命令：保存、启停、删除、策略与源文件保存。 */

import type { CommandInput, Scope, SkillPolicyInput, SkillRecord } from '../../../shared/types'

export function saveSkillCommand(scope: Scope, skill: SkillRecord): CommandInput {
  return { type: 'skill.save', scope, skill }
}

export function copySkillCommand(from: Scope, to: Scope, names: string[]): CommandInput {
  return { type: 'skill.copy', from, to, names }
}

/** 技能策略写入当前作用域；工作区作用域必须带 cwd，宿主据此重注册。 */
export function skillPolicyCommand(
  scope: Scope,
  name: string,
  source: string,
  state: SkillPolicyInput,
  cwd?: string,
): CommandInput {
  return { type: 'skill.policy', scope, name, source, state, ...(cwd ? { cwd } : {}) }
}

export function toggleSkillCommand(scope: Scope, name: string): CommandInput {
  return { type: 'skill.toggle', scope, name }
}

export function deleteSkillCommand(scope: Scope, name: string): CommandInput {
  return { type: 'skill.delete', scope, name }
}
