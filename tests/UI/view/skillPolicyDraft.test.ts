import assert from 'node:assert/strict'
import test from 'node:test'
import type { DshSkill } from '../../../src/UI/contracts'
import {
  policyDraftKey,
  policyDraftState,
  setPolicyDraftForSkills,
  setPolicyDraftState,
} from '../../../src/UI/model/skillPolicyDraft'

const skill = (patch: Partial<DshSkill> = {}): DshSkill => ({
  name: 'demo',
  description: '',
  source: 'user-dsh',
  provider: 'test',
  model: true,
  user: true,
  origin: 'global',
  rootPriority: 4,
  rootLabel: '用户 .dsh',
  canDisable: true,
  policy: 'on',
  policyFrom: 'default',
  disabled: false,
  ...patch,
})

test('policyDraftKey 区分同名不同来源的技能', () => {
  const a = skill({ name: 'demo', source: 'user-dsh' })
  const b = skill({ name: 'demo', source: 'bundled' })
  assert.notEqual(policyDraftKey(a), policyDraftKey(b))
})

test('setPolicyDraftState 只记录偏离当前策略的草稿', () => {
  const a = skill({ name: 'a' })
  const off = setPolicyDraftState({}, a, 'off')
  assert.deepEqual(off[policyDraftKey(a)], { name: 'a', source: 'user-dsh', state: 'off' })
  assert.equal(policyDraftState(off, a), 'off')
  assert.deepEqual(setPolicyDraftState(off, a, 'on'), {})
})

test('setPolicyDraftForSkills 批量只保留需要写入的条目', () => {
  const a = skill({ name: 'a', policy: 'on' })
  const b = skill({ name: 'b', source: 'bundled', policy: 'off' })
  const draft = setPolicyDraftForSkills({}, [a, b], 'on')
  assert.equal(draft[policyDraftKey(a)], undefined)
  assert.deepEqual(draft[policyDraftKey(b)], { name: 'b', source: 'bundled', state: 'on' })
  assert.deepEqual(setPolicyDraftForSkills(draft, [b], 'off'), {})
})
