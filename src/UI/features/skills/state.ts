/** 技能页局部状态。 */

import type { DshSkillDetail, SkillPolicyState, SkillSourceBackup } from '../../../shared/types'

export type SkillFilter = 'all' | 'disabled' | 'override'

export type SkillSelection = { kind: 'plugin' | 'dsh'; name: string }

export interface SkillTextEntry {
  status: 'idle' | 'loading' | 'ready' | 'error'
  text?: string
  error?: string | null
}

export interface SkillDraft {
  label: string
  desc: string
  text: string
  model: boolean
  user: boolean
}

export interface SkillPolicyEntry {
  name: string
  source: string
  state: SkillPolicyState
}

export interface SkillSourceState {
  status: 'idle' | 'loading' | 'ready' | 'saving' | 'saved' | 'error' | 'conflict'
  name?: string
  raw?: string
  sha256?: string
  error?: string | null
  conflictSha?: string
}

export interface DshDocState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  name?: string
  detail?: DshSkillDetail
  error?: string | null
}

export interface SkillsState {
  selected: SkillSelection | null
  query: string
  filter: SkillFilter
  dshSourceFilter: string
  dshSelection: string[]
  showDsh: boolean
  texts: Record<string, SkillTextEntry>
  dshDoc: DshDocState
  policyDraft: Record<string, SkillPolicyEntry>
  /** 按技能名保存的编辑草稿；切换选择或刷新目录后仍保留，保存/还原时清除。 */
  drafts: Record<string, SkillDraft>
  source: SkillSourceState
  backups: SkillSourceBackup[]
}

export function createInitialSkillsState(): SkillsState {
  return {
    selected: null,
    query: '',
    filter: 'all',
    dshSourceFilter: 'all',
    dshSelection: [],
    showDsh: false,
    texts: {},
    dshDoc: { status: 'idle' },
    policyDraft: {},
    drafts: {},
    source: { status: 'idle' },
    backups: [],
  }
}
