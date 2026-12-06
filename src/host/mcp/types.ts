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

export type ProbeStatus = 'connected' | 'error' | 'timeout' | 'auth'

/** Result of one probe run; the transport is always closed before it resolves. */
export interface ProbeReport {
  status: ProbeStatus
  code?: import('../../shared/types').McpErrorCode
  message?: string
  protocolVersion?: string
  serverInfo?: import('../../shared/types').McpServerInfo
  tools: McpToolInfo[]
  latencyMs: number
}

/** Transport backend: sdk.ts is the only production implementation; tests inject fakes. */
export interface McpBackend {
  probe(server: McpServerRecord, secrets: ServerSecrets, options?: ProbeOptions): Promise<ProbeReport>
}

/** One store document loaded for the runtime (global first, then each known workspace). */
export interface McpRuntimeDoc {
  scope: Scope
  workspaceRoot?: string
  doc: StoreDocument
}

export interface McpRuntimeDeps {
  loadDocs(): Promise<McpRuntimeDoc[]>
  loadSecrets(server: McpServerRecord): Promise<ServerSecrets>
}
