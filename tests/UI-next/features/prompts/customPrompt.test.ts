import { describe, expect, it } from 'vitest'
import type { CustomPromptRecord } from '../../../../src/shared/types'
import {
  CUSTOM_TITLE_MAX,
  buildCustomPrompt,
  defaultCustomTitle,
  updateCustomPrompt,
  validateCustomPrompt,
} from '../../../../src/UI-next/features/prompts/customPrompt'

const scope = { kind: 'global' as const }
const existing: CustomPromptRecord[] = [
  { id: 'c1', title: '已有规则', scope, text: 'one' },
  { id: 'c2', title: '工作区规则', scope: { kind: 'workspace', id: 'w1' }, text: 'two' },
]

describe('custom prompt helpers', () => {
  it('numbers defaults per scope', () => {
    expect(defaultCustomTitle([], scope)).toBe('自定义 1')
    expect(defaultCustomTitle(existing, scope)).toBe('自定义 2')
    expect(defaultCustomTitle(existing, { kind: 'workspace', id: 'w1' })).toBe('自定义 2')
    expect(defaultCustomTitle(existing, { kind: 'workspace', id: 'w2' })).toBe('自定义 1')
  })

  it('rejects empty, too long and duplicate titles', () => {
    expect(validateCustomPrompt({ title: '   ', text: '' }, existing)).toEqual(['请填写标题'])
    expect(
      validateCustomPrompt({ title: 'x'.repeat(CUSTOM_TITLE_MAX + 1), text: '' }, existing)[0],
    ).toContain('标题不能超过')
    expect(validateCustomPrompt({ title: ' 已有规则 ', text: '' }, existing)[0]).toContain('同名')
    expect(validateCustomPrompt({ title: '已有规则', text: '' }, existing, 'c1')).toEqual([])
    expect(validateCustomPrompt({ title: '新规则', text: '' }, existing)).toEqual([])
  })

  it('builds a scoped record and trims blank titles to the fallback', () => {
    expect(buildCustomPrompt(scope, { title: '  新规则  ', text: 'body' }, 'id1')).toEqual({
      id: 'id1',
      title: '新规则',
      scope,
      text: 'body',
    })
    expect(buildCustomPrompt(scope, { title: '  ', text: '' }).title).toBe('未命名自定义')
  })

  it('updates text and title without changing id, scope or enabled state', () => {
    const base: CustomPromptRecord = { ...existing[0], enabled: false }
    const next = updateCustomPrompt(base, { title: '改名', text: '新正文' })
    expect(next).toMatchObject({
      id: 'c1',
      title: '改名',
      text: '新正文',
      enabled: false,
      scope: { kind: 'global' },
    })
    expect(next.scope).not.toBe(base.scope)
  })
})
