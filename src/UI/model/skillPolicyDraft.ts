import type { DshSkill } from '../contracts'

export type PolicyDraftState = 'on' | 'off'

export interface PolicyDraftEntry {
  name: string
  source: string
  state: PolicyDraftState
}

export type PolicyDraft = Record<string, PolicyDraftEntry>

export const policyDraftKey = (skill: Pick<DshSkill, 'name' | 'source'>): string =>
  skill.source + '\u0000' + skill.name

export const policyDraftState = (
  draft: PolicyDraft,
  skill: Pick<DshSkill, 'name' | 'source' | 'policy'>,
): PolicyDraftState => draft[policyDraftKey(skill)]?.state ?? skill.policy

export const setPolicyDraftState = (
  draft: PolicyDraft,
  skill: Pick<DshSkill, 'name' | 'source' | 'policy'>,
  state: PolicyDraftState,
): PolicyDraft => {
  const key = policyDraftKey(skill)
  const next = { ...draft }
  if (state === skill.policy) delete next[key]
  else next[key] = { name: skill.name, source: skill.source, state }
  return next
}

export const setPolicyDraftForSkills = (
  draft: PolicyDraft,
  skills: Array<Pick<DshSkill, 'name' | 'source' | 'policy'>>,
  state: PolicyDraftState,
): PolicyDraft => {
  const next = { ...draft }
  for (const skill of skills) {
    const key = policyDraftKey(skill)
    if (state === skill.policy) delete next[key]
    else next[key] = { name: skill.name, source: skill.source, state }
  }
  return next
}
