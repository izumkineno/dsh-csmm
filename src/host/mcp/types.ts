/** MCP 运行时内部类型。 */

import type {
  McpServerRecord,
  McpToolInfo,
  Scope,
  ServerSecrets,
  StoreDocument,
} from '../../shared/types'

export interface ProbeOptions {
  signal?: AbortSignal
  now?: () => number
}

type ProbeStatus = 'connected' | 'error' | 'timeout' | 'auth'

/** 一次探测运行的结果；传输在返回前始终已关闭。 */
export interface ProbeReport {
  status: ProbeStatus
  code?: import('../../shared/types').McpErrorCode
  message?: string
  protocolVersion?: string
  serverInfo?: import('../../shared/types').McpServerInfo
  tools: McpToolInfo[]
  latencyMs: number
}

/** 传输后端：sdk.ts 是唯一生产实现；测试注入假实现。 */
export interface McpBackend {
  probe(server: McpServerRecord, secrets: ServerSecrets, options?: ProbeOptions): Promise<ProbeReport>
}

/** 运行时加载的一份 store 文档（先全局，再每个已知工作区）。 */
export interface McpRuntimeDoc {
  scope: Scope
  workspaceRoot?: string
  doc: StoreDocument
}

export interface McpRuntimeDeps {
  loadDocs(): Promise<McpRuntimeDoc[]>
  loadSecrets(server: McpServerRecord): Promise<ServerSecrets>
}
