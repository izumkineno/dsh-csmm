import type { AuthMode, ReconnectOptions, Transport } from '../../../shared/types'

export interface ServerFormDraft {
  serverName: string
  transport: Transport
  command?: string
  args: string[]
  cwd?: string
  url?: string
  env: Record<string, string | null>
  headers: Record<string, string | null>
  authMode: AuthMode
  toolCallTimeoutMs: number
  failOnStartupError: boolean
  reconnect: ReconnectOptions
}

export interface McpState {
  selectedName: string | null
  query: string
  /** 服务器名 -> 工具名 -> 草稿开关；未提交前不修改 catalog。 */
  toolDrafts: Record<string, Record<string, boolean>>
  toolQueries: Record<string, string>
  filterDirty: Record<string, boolean>
  testing: Record<string, boolean>
  testMessages: Record<string, string>
  draft: ServerFormDraft | null
}

export function createInitialMcpState(): McpState {
  return {
    selectedName: null,
    query: '',
    toolDrafts: {},
    toolQueries: {},
    filterDirty: {},
    testing: {},
    testMessages: {},
    draft: null,
  }
}
