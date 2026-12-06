/** 作用域键与显示标签。 */

import type { Scope } from '../../../shared/types'

/** 全局与工作区作用域的稳定键；用于比较请求是否仍属于当前作用域。 */
export function scopeKey(scope: Scope): string {
  return `${scope.kind}:${scope.id ?? ''}`
}

export function isSameScope(left: Scope, right: Scope): boolean {
  return scopeKey(left) === scopeKey(right)
}

export function scopeLabel(
  scope: Scope,
  workspaces: readonly { id: string; title: string }[],
): string {
  if (scope.kind === 'global') return '全局'
  return workspaces.find((workspace) => workspace.id === scope.id)?.title ?? scope.id ?? '工作区'
}
