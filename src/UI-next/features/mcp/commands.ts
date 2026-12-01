import type { CommandInput, McpServerRecord, Scope, ToolRecord } from '../../../shared/types'
import { buildServerRecord, type ServerFormValues } from './serverForm'

/** 表单 -> mcp.save；server 只带键名，值走 secrets 补丁。 */
export function saveServerCommand(
  values: ServerFormValues,
  base: McpServerRecord | null,
  scope: Scope,
): CommandInput {
  const { server, secrets } = buildServerRecord(values, base, scope)
  return { type: 'mcp.save', scope, server, secrets }
}

export function toggleServerCommand(scope: Scope, name: string): CommandInput {
  return { type: 'mcp.toggle', scope, name }
}

export function deleteServerCommand(scope: Scope, name: string): CommandInput {
  return { type: 'mcp.delete', scope, name }
}

export function saveToolsCommand(scope: Scope, name: string, tools: ToolRecord[]): CommandInput {
  return { type: 'mcp.tools', scope, name, tools }
}

/** 详情地址：stdio 展示命令与参数，HTTP 展示 URL，和旧面板一致。 */
export function serverAddress(server: McpServerRecord): string {
  if (server.transport === 'http') return server.url ?? '未填写地址'
  return [server.command ?? '', ...(server.args ?? [])].filter(Boolean).join(' ') || '未填写命令'
}
