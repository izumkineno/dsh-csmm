import type { McpServerRecord } from '../../../shared/types'

export interface McpFormTarget {
  mode: 'create' | 'edit'
  name: string | null
}

export interface McpState {
  selectedName: string | null
  query: string
  /** 服务器名 -> 当前工具草稿；测试连接或勾选后、保存前不修改 catalog。 */
  toolDrafts: Record<string, McpServerRecord['tools']>
  toolQueries: Record<string, string>
  filterDirty: Record<string, boolean>
  testing: Record<string, boolean>
  testStatuses: Record<string, McpServerRecord['status']>
  testMessages: Record<string, string>
  form: McpFormTarget | null
}

export function createInitialMcpState(): McpState {
  return {
    selectedName: null,
    query: '',
    toolDrafts: {},
    toolQueries: {},
    filterDirty: {},
    testing: {},
    testStatuses: {},
    testMessages: {},
    form: null,
  }
}
