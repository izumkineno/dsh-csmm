import type { McpServerRecord, Scope, ToolRecord } from '../../../shared/types'
import type { StatusTone } from '../../shared/ui/StatusTag'
import type { McpState } from './state'

export interface McpServerGroup {
  key: 'local' | 'inherited'
  label: string
  items: McpServerRecord[]
}

function inScope(server: McpServerRecord, scope: Scope): boolean {
  if (scope.kind === 'global') return server.scope === 'global'
  return server.scope === 'workspace' && server.wsId === scope.id
}

function matches(server: McpServerRecord, query: string): boolean {
  const needle = query.trim().toLowerCase()
  if (!needle) return true
  return [server.name, server.label, server.transport, server.url ?? '', server.command ?? ''].some(
    (value) => value.toLowerCase().includes(needle),
  )
}

/** 当前作用域本地定义在前，工作区里继承的全局定义在后。 */
export function selectMcpGroups(
  servers: McpServerRecord[],
  scope: Scope,
  query: string,
): McpServerGroup[] {
  const local: McpServerRecord[] = []
  const inherited: McpServerRecord[] = []
  for (const server of servers) {
    if (!matches(server, query)) continue
    if (inScope(server, scope)) local.push(server)
    else if (scope.kind === 'workspace' && server.scope === 'global') inherited.push(server)
  }
  const groups: McpServerGroup[] = [{ key: 'local', label: '本层定义', items: local }]
  if (scope.kind === 'workspace') {
    groups.push({ key: 'inherited', label: '继承全局', items: inherited })
  }
  return groups
}

export function selectMcpServer(
  servers: McpServerRecord[],
  name: string | null,
): McpServerRecord | null {
  if (!name) return null
  return servers.find((server) => server.name === name) ?? null
}

export function selectEffectiveTools(mcp: McpState, server: McpServerRecord | null): ToolRecord[] {
  if (!server) return []
  return mcp.toolDrafts[server.name] ?? server.tools
}

export function selectToolRows(tools: ToolRecord[], query: string): ToolRecord[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return tools
  return tools.filter((tool) => tool.name.toLowerCase().includes(needle))
}

export function selectToolCounts(tools: ToolRecord[]): { on: number; total: number } {
  return { on: tools.filter((tool) => tool.on).length, total: tools.length }
}

export function selectServerAddress(server: McpServerRecord): string {
  if (server.transport === 'http') return server.url ?? '未填写地址'
  return [server.command ?? '', ...(server.args ?? [])].filter(Boolean).join(' ') || '未填写命令'
}

export function selectServerStatus(
  mcp: McpState,
  server: McpServerRecord,
): McpServerRecord['status'] {
  return mcp.testStatuses[server.name] ?? server.status
}

export function selectTestMessage(mcp: McpState, server: McpServerRecord): string {
  return mcp.testMessages[server.name] ?? ''
}

const STATUS_TEXT: Record<McpServerRecord['status'], string> = {
  connected: '已连接',
  disconnected: '未连接',
  error: '连接失败',
}

const STATUS_TONE: Record<McpServerRecord['status'], StatusTone> = {
  connected: 'success',
  disconnected: 'default',
  error: 'error',
}

export function statusLabel(status: McpServerRecord['status']): string {
  return STATUS_TEXT[status]
}

export function statusTone(status: McpServerRecord['status']): StatusTone {
  return STATUS_TONE[status]
}
