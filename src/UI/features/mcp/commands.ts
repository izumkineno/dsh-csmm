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

/**
 * 已存在的 record -> mcp.save。写操作永远携带 record 自己的 {name, scope}，
 * 不能用当前视图作用域替代（全局记录不能被“编辑”到工作区）。
 */
export function saveRecordCommand(record: McpServerRecord, scope: Scope): CommandInput {
  return {
    type: 'mcp.save',
    scope,
    server: {
      ...record,
      scope: scope.kind,
      wsId: scope.kind === 'workspace' ? (scope.id ?? undefined) : undefined,
    },
  }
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

/**
 * 展示用地址：stdio 显示命令与参数；HTTP 显示脱敏 URL。
 * 原始 URL（含账号、密码、token 查询参数）只允许出现在明确的“查看原文”弹窗，
 * 且那里同样走 maskedUrl；列表、详情与搜索都不得拿到明文。
 */
export function serverAddress(server: McpServerRecord): string {
  if (server.transport === 'http') return maskedUrl(server.url) ?? '未填写地址'
  return [server.command ?? '', ...(server.args ?? [])].filter(Boolean).join(' ') || '未填写命令'
}

const SENSITIVE_QUERY = /token|key|secret|password|auth/i

/** 无法解析的 URL 一律显示固定占位：畸形串里也可能藏着 userinfo 或 token。 */
const MALFORMED_URL = '地址格式错误（已隐藏）'

/** URL 中的账号、密码和敏感查询参数替换为 ***；解析失败时返回固定占位，绝不回显原文。 */
export function maskedUrl(raw: string | undefined): string | undefined {
  if (!raw) return raw
  try {
    const url = new URL(raw)
    let sensitive = false
    if (url.username) {
      url.username = '***'
      sensitive = true
    }
    if (url.password) {
      url.password = '***'
      sensitive = true
    }
    for (const key of [...url.searchParams.keys()]) {
      if (SENSITIVE_QUERY.test(key)) {
        url.searchParams.set(key, '***')
        sensitive = true
      }
    }
    // 没有敏感片段时保留原字符串，避免 URL 规范化改写用户配置（如补尾斜杠）。
    return sensitive ? url.toString() : raw
  } catch {
    return MALFORMED_URL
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
  return JSON.stringify(definition, null, 2)
}
