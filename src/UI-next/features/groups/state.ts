import type { GroupItemRecord } from '../../../shared/types'
import type { SkillPolicyEntry } from '../skills/state'

export interface GroupsState {
  selectedId: string | null
  /** 组 id -> 编辑器里的成员草稿；保存成功后才替换 catalog。 */
  drafts: Record<string, GroupItemRecord[]>
  nameDrafts: Record<string, string>
  /** 组 id -> 策略草稿键 -> 待提交策略。 */
  policyDrafts: Record<string, Record<string, SkillPolicyEntry>>
}

export function createInitialGroupsState(): GroupsState {
  return { selectedId: null, drafts: {}, nameDrafts: {}, policyDrafts: {} }
}
