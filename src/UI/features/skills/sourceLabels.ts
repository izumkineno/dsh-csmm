/** 技能来源标签与可编辑性说明。 */

import type { DshSkill, SkillPolicyState } from '../../../shared/types'

export const DSH_SOURCE_LABEL: Record<string, string> = {
  'user-dsh': '用户级 .dsh',
  'user-agents': '用户级 .agents',
  'project-dsh': '项目 .dsh',
  'project-agents': '项目 .agents',
  bundled: 'DSH 内置',
  runtime: '运行时注册',
  custom: '插件注册',
}

/** 不可停用来源的准确说明：project-dsh 可受控编辑，project-agents 才是 Git 只读。 */
export function dshSkillLockedLabel(source: string): string {
  if (source === 'project-dsh') return '项目 .dsh · 可受控编辑源文件 · 运行时不可停用'
  if (source === 'project-agents') return '项目 .agents · Git 管理只读 · 不可停用'
  if (source === 'runtime' || source.startsWith('dsh-csmm')) return '插件运行时 · 不可停用'
  return source
}

export function dshSkillOrigin(skill: DshSkill): string {
  return DSH_SOURCE_LABEL[skill.source] ?? (skill.source || skill.provider || '未知来源')
}

export function policyStateLabel(state: SkillPolicyState): string {
  return state === 'off' ? '停用' : '启用'
}
