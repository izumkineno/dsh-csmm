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

/** 切换 OAuth 布尔；继承的全局定义会按当前作用域保存成本层副本。 */
export function toggleOAuthCommand(scope: Scope, server: McpServerRecord): CommandInput {
  return {
    type: 'mcp.save',
    scope,
    server: {
      ...server,
      scope: scope.kind,
      wsId: scope.kind === 'workspace' ? (scope.id ?? undefined) : undefined,
      oauth: server.oauth !== true,
    },
  }
}

/** 详情地址：stdio 展示命令与参数，HTTP 展示 URL，和旧面板一致。 */
export function serverAddress(server: McpServerRecord): string {
  if (server.transport === 'http') return server.url ?? '未填写地址'
  return [server.command ?? '', ...(server.args ?? [])].filter(Boolean).join(' ') || '未填写命令'
}

const SENSITIVE_QUERY = /token|key|secret|password|auth/i

/** URL 中的账号、密码和敏感查询参数替换为 ***；不解析失败时原样返回。 */
function maskedUrl(raw: string | undefined): string | undefined {
  if (!raw) return raw
  try {
    const url = new URL(raw)
    if (url.username) url.username = '***'
    if (url.password) url.password = '***'
    for (const key of [...url.searchParams.keys()]) {
      if (SENSITIVE_QUERY.test(key)) url.searchParams.set(key, '***')
    }
    return url.toString()
  } catch {
    return raw
  }
}

/** 服务器定义原文：只输出键名与配置，绝不输出 env/headers 的值。 */
export function maskedServerDefinition(server: McpServerRecord): string {
  const definition: Record<string, unknown> = {
    name: server.name,
    label: server.label,
    scope: server.scope,
  }
  if (server.wsId) definition.wsId = server.wsId
  definition.transport = server.transport
  definition.auth = server.auth
  definition.oauth = server.oauth === true
  definition.enabled = server.enabled !== false
  if (server.transport === 'http') {
    definition.url = maskedUrl(server.url)
  } else {
    definition.command = server.command
    if (server.args?.length) definition.args = server.args
    if (server.cwd) definition.cwd = server.cwd
  }
  definition.envKeys = server.envKeys ?? []
  definition.headerKeys = server.headerKeys ?? []
  if (server.toolCallTimeoutMs !== undefined) {
    definition.toolCallTimeoutMs = server.toolCallTimeoutMs
  }
  if (server.failOnStartupError !== undefined) {
    definition.failOnStartupError = server.failOnStartupError
  }
  if (server.reconnect) definition.reconnect = server.reconnect
  return JSON.stringify(definition, null, 2)
}
