/** MCP 页局部状态与动作。 */

import type { McpProbeOutcome, ToolRecord } from '../../../shared/types'

/** 一次真实探测的结果；requestId 用于丢弃迟到的 RPC 响应。 */
export interface ProbeEntry {
  requestId: number
  at: number
  outcome: McpProbeOutcome
}

export interface McpState {
  /** 唯一身份是 serverKey，不再是 name。 */
  selectedKey: string | null
  query: string
  toolDrafts: Record<string, ToolRecord[]>
  toolQueries: Record<string, string>
  filterDirty: Record<string, boolean>
  /** requestId > 0 表示该 serverKey 正在测试；为 0/缺席表示空闲。 */
  testing: Record<string, number>
  probes: Record<string, ProbeEntry>
  form: { mode: 'create' | 'edit'; key: string | null } | null
}

export function createInitialMcpState(): McpState {
  return {
    selectedKey: null,
    query: '',
    toolDrafts: {},
    toolQueries: {},
    filterDirty: {},
    testing: {},
    probes: {},
    form: null,
  }
}
