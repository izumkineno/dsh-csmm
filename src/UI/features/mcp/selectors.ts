/** MCP 选择器：列表分组、健康态、详情与工具过滤。 */

import type {
  McpHealth,
  McpHealthState,
  McpServerEntry,
  Scope,
  ToolRecord,
} from '../../../shared/types'
import type { StatusTone } from '../../shared/ui/StatusTag'
import type { McpState, ProbeEntry } from './state'
import { serverAddress } from './commands'
import { isInheritedEntry, scopeOf, scopeSignature, sourceBadge } from './scope'

export { isInheritedEntry, scopeOf, scopeSignature, sourceBadge }

interface McpServerGroup {
  key: 'local' | 'inherited'
  label: string
  items: McpServerEntry[]
}

function matchesQuery(entry: McpServerEntry, needle: string): boolean {
  if (!needle) return true
  return (
    entry.name.toLowerCase().includes(needle) ||
    (entry.label || '').toLowerCase().includes(needle) ||
    entry.serverKey.toLowerCase().includes(needle) ||
    serverAddress(entry).toLowerCase().includes(needle)
  )
}

/**
 * 列表分组：本层定义在前，继承的全局记录在后。
 * 同名 global/workspace 记录各自一条，因为身份是 serverKey 而不是 name。
 */
export function selectMcpGroups(
  entries: McpServerEntry[],
  scope: Scope,
  query: string,
): McpServerGroup[] {
  const needle = query.trim().toLowerCase()
  const local = entries.filter(
    (entry) =>
      entry.scope === scope.kind &&
      (scope.kind !== 'workspace' || entry.wsId === scope.id) &&
      matchesQuery(entry, needle),
  )
  const groups: McpServerGroup[] = [
    { key: 'local', label: scope.kind === 'global' ? '全局定义' : '本层定义', items: local },
  ]
  if (scope.kind === 'workspace') {
    groups.push({
      key: 'inherited',
      label: '继承全局',
      items: entries.filter((entry) => entry.scope === 'global' && matchesQuery(entry, needle)),
    })
  }
  return groups
}

export function selectMcpServer(
  entries: McpServerEntry[],
  key: string | null,
): McpServerEntry | undefined {
  if (!key) return undefined
  return entries.find((entry) => entry.serverKey === key)
}

export function selectEffectiveTools(mcp: McpState, entry: McpServerEntry): ToolRecord[] {
  return mcp.toolDrafts[entry.serverKey] ?? entry.tools
}

export function selectProbe(mcp: McpState, key: string | null) {
  return key ? mcp.probes[key] : undefined
}

export function isTesting(mcp: McpState, key: string): boolean {
  return (mcp.testing[key] ?? 0) > 0
}

/** 配置管理视角下的五种健康态：停用/未探测/探测中/可用/失败。 */
interface HealthBadge {
  label: string
  tone: StatusTone
  health: McpHealth
}

const HEALTH_TEXT: Record<McpHealth, string> = {
  disabled: '已停用',
  unknown: '未探测',
  probing: '探测中',
  ready: '可用',
  error: '失败',
}

const HEALTH_TONE: Record<McpHealth, StatusTone> = {
  disabled: 'default',
  unknown: 'default',
  probing: 'processing',
  ready: 'success',
  error: 'error',
}

export function healthBadge(state: Pick<McpHealthState, 'health'>): HealthBadge {
  return {
    label: HEALTH_TEXT[state.health],
    tone: HEALTH_TONE[state.health],
    health: state.health,
  }
}

/**
 * 展示用健康视图：最近一次真实探测结果优先于 bootstrap 快照，
 * 探测进行中显示 probing；停用服务器的探测结果不参与展示。
 */
export function healthState(
  entry: McpServerEntry,
  probe?: ProbeEntry,
  testing = false,
): McpHealthState {
  if (entry.enabled === false) {
    return {
      health: 'disabled',
      lastProbeAt: entry.lastProbeAt,
      lastError: entry.lastError,
      toolCount: entry.toolCount,
    }
  }
  if (testing) {
    return {
      health: 'probing',
      lastProbeAt: entry.lastProbeAt,
      lastError: entry.lastError,
      toolCount: entry.toolCount,
    }
  }
  const outcome = probe?.outcome
  if (outcome) {
    return {
      health: outcome.status === 'connected' ? 'ready' : 'error',
      lastProbeAt: probe.at,
      lastError:
        outcome.status === 'connected'
          ? undefined
          : {
              code: outcome.code ?? 'E_MCP_INTERNAL',
              message: outcome.message,
              at: probe.at,
            },
      toolCount: outcome.toolCount,
    }
  }
  return {
    health: entry.health,
    lastProbeAt: entry.lastProbeAt,
    lastError: entry.lastError,
    toolCount: entry.toolCount,
  }
}

export function selectServerAddress(entry: McpServerEntry): string {
  return serverAddress(entry)
}
