/** 配置集页局部状态与动作。 */

import type { GroupItemKind, GroupItemRecord } from '../../../shared/types'
import type { SkillPolicyEntry } from '../skills/state'

export type GroupItemFilter = 'all' | 'selected' | 'unselected'
export type GroupLane = 'all' | GroupItemKind

export interface GroupsState {
  selectedId: string | null
  /** 从提示词/技能页跳到配置集编辑时的目标成员；编辑页消费后清除。 */
  focusItem: { kind: GroupItemKind; name: string } | null
  /** 组 id -> 编辑器里的成员草稿；保存成功后才替换 catalog。 */
  drafts: Record<string, GroupItemRecord[]>
  nameDrafts: Record<string, string>
  /** 组 id -> 策略草稿键 -> 待提交策略。 */
  policyDrafts: Record<string, Record<string, SkillPolicyEntry>>
  query: string
  itemFilter: GroupItemFilter
  lane: GroupLane
}

export function createInitialGroupsState(): GroupsState {
  return {
    selectedId: null,
    focusItem: null,
    drafts: {},
    nameDrafts: {},
    policyDrafts: {},
    query: '',
    itemFilter: 'all',
    lane: 'all',
  }
}

export function groupDraftItems(state: GroupsState, id: string, fallback: GroupItemRecord[]) {
  return state.drafts[id] ?? fallback
}

export function groupDraftName(state: GroupsState, id: string, fallback: string) {
  return state.nameDrafts[id] ?? fallback
}

export function groupPolicyKey(entry: { source: string; name: string }): string {
  return entry.source + '\u0000' + entry.name
}
