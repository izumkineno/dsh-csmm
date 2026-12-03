import { describe, expect, it } from 'vitest'
import {
  CONTEXT_BUDGET,
  budgetLevel,
  budgetPercentText,
  formatWindow,
  tokenEstimate,
} from '../../../../src/UI-next/features/preview/tokenEstimate'

describe('preview tokenEstimate', () => {
  it('counts CJK, latin words and punctuation like the legacy inspector', () => {
    expect(tokenEstimate('你好')).toBe(2)
    expect(tokenEstimate('hello world')).toBe(3)
    expect(tokenEstimate('hi, 你好!')).toBe(4)
    expect(tokenEstimate('')).toBe(0)
  })

  it('formats the context window in K and M units', () => {
    expect(CONTEXT_BUDGET).toBe(200_000)
    expect(formatWindow(200_000)).toBe('200K')
    expect(formatWindow(999)).toBe('1K')
    expect(formatWindow(1_000_000)).toBe('1M')
    expect(formatWindow(1_500_000)).toBe('1.5M')
  })

  it('maps budget percentages to warning levels', () => {
    expect(budgetLevel(0)).toBe('ok')
    expect(budgetLevel(69.9)).toBe('ok')
    expect(budgetLevel(70)).toBe('warn')
    expect(budgetLevel(89.9)).toBe('warn')
    expect(budgetLevel(90)).toBe('danger')
  })

  it('keeps sub-one-percent usage readable', () => {
    expect(budgetPercentText(0.4)).toBe('<1%')
    expect(budgetPercentText(42.6)).toBe('43%')
    expect(budgetPercentText(100)).toBe('100%')
  })
})
