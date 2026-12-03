/** 参考预算：200K 上下文窗口的保守估算，仅用于展示，不参与注入决策。 */
export const CONTEXT_BUDGET = 200_000

export function formatWindow(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1) + 'M'
  return Math.round(n / 1_000) + 'K'
}

/** 与旧 UI 相同的保守 token 估算：CJK 一字 1，英文/数字词 1.3，其他非空字符 0.5。 */
export function tokenEstimate(text: string): number {
  if (!text) return 0
  const cjkRe = /[\u3400-\u9fff\uf900-\ufaff\u3040-\u30ff]/g
  const cjk = (text.match(cjkRe) || []).length
  const rest = text.replace(cjkRe, ' ')
  const words = (rest.match(/[A-Za-z0-9_]+/g) || []).length
  const other = rest.replace(/[A-Za-z0-9_]+/g, ' ').replace(/\s+/g, '').length
  return Math.round(cjk + words * 1.3 + other * 0.5)
}

export type BudgetLevel = 'ok' | 'warn' | 'danger'

export function budgetLevel(percent: number): BudgetLevel {
  if (percent >= 90) return 'danger'
  if (percent >= 70) return 'warn'
  return 'ok'
}

export function budgetPercentText(percent: number): string {
  if (percent > 0 && percent < 1) return '<1%'
  return Math.round(percent) + '%'
}
