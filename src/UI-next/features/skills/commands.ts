import type { CommandInput, Scope, SkillPolicyInput } from '../../../shared/types'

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
