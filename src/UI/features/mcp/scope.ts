/** MCP 作用域与 serverKey 辅助函数。 */

import type { McpServerEntry, McpServerRecord, Scope } from '../../../shared/types'

export function scopeOf(entry: Pick<McpServerRecord, 'scope' | 'wsId'>): Scope {
  return entry.scope === 'workspace'
    ? { kind: 'workspace', id: entry.wsId ?? '' }
    : { kind: 'global' }
}

/** 作用域签名：异步响应回来时用它判断视图是否已经切换。 */
export function scopeSignature(scope: Scope): string {
  return scope.kind === 'global' ? 'global' : 'workspace:' + (scope.id ?? '')
}

export function isInheritedEntry(entry: McpServerEntry, scope: Scope): boolean {
  return scope.kind === 'workspace' && entry.scope === 'global'
}

export function sourceBadge(entry: McpServerEntry): string {
  return entry.scope === 'global' ? '全局' : '工作区'
}
