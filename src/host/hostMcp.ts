/** 宿主 MCP 发现：合并 mcpManager 的配置/注册项与 Loader 中的 MCP 客户端插件条目。 */

import type { HostMcpServer } from '../shared/types'

/** 宿主 mcpManager 的最小读取面；只是发现来源，不接管其生命周期。 */
interface McpManagedServerLike {
  name: string
  configured: boolean
  status?: { state?: string; lastError?: string }
}

/** mcpManager 的只读面：list() 同步返回配置项与运行时记录。 */
export interface McpManagerLike {
  list?: () => McpManagedServerLike[]
}

/** Loader 条目里发现 MCP 客户端插件所需的最小字段。 */
export interface LoaderEntryLike {
  options?: { id?: string; name?: string; config?: unknown; disabled?: unknown }
  disabled?: boolean
  fiber?: unknown
}

/** Loader 的只读面：entries() 递归遍历当前条目树。 */
export interface LoaderLike {
  entries?: () => Iterable<LoaderEntryLike>
}

/** 直接以插件条目挂载的 MCP 服务器都来自这个包。 */
const MCP_CLIENT_PLUGIN = '@deepseek-ai/dsh-mcp-client'

function managerServers(manager: McpManagerLike | undefined): HostMcpServer[] {
  let rows: McpManagedServerLike[]
  try {
    rows = manager?.list?.() ?? []
  } catch {
    return []
  }
  if (!Array.isArray(rows)) return []
  return rows
    .filter((row): row is McpManagedServerLike => Boolean(row?.name))
    .map((row) => {
      const status = row.status
      const error =
        typeof status?.lastError === 'string' && status.lastError ? status.lastError : undefined
      return {
        name: row.name,
        configured: row.configured !== false,
        state: typeof status?.state === 'string' ? status.state : 'unknown',
        source: 'manager' as const,
        ...(error ? { error } : {}),
      }
    })
}

function loaderServers(loader: LoaderLike | undefined): HostMcpServer[] {
  if (typeof loader?.entries !== 'function') return []
  const rows: HostMcpServer[] = []
  let entries: Iterable<LoaderEntryLike>
  try {
    entries = loader.entries()
  } catch {
    return rows
  }
  for (const entry of entries) {
    const options = entry?.options
    if (options?.name !== MCP_CLIENT_PLUGIN) continue
    const config =
      options.config && typeof options.config === 'object'
        ? (options.config as Record<string, unknown>)
        : {}
    const serverName = typeof config.serverName === 'string' ? config.serverName.trim() : ''
    const name = serverName || (typeof options.id === 'string' ? options.id : '')
    if (!name) continue

    let disabled = false
    try {
      disabled = entry.disabled === true
    } catch {
      disabled = options.disabled === true
    }
    rows.push({
      name,
      configured: true,
      state: disabled ? 'disabled' : entry.fiber ? 'loaded' : 'configured',
      source: 'plugin',
    })
  }
  return rows
}

/**
 * 按 name 合并两个来源：mcpManager 的状态更新更准确，优先保留；
 * Loader 条目只补充直接以 @deepseek-ai/dsh-mcp-client 挂载、mcpManager 看不到的服务器。
 */
export function collectHostMcpServers(
  manager: McpManagerLike | undefined,
  loader: LoaderLike | undefined,
): HostMcpServer[] {
  const rows = managerServers(manager)
  const seen = new Set(rows.map((row) => row.name))
  for (const row of loaderServers(loader)) {
    if (seen.has(row.name)) continue
    seen.add(row.name)
    rows.push(row)
  }
  return rows
}
