import { describe, expect, it } from 'vitest'
import type { McpServerRecord, Scope } from '../../../../src/shared/types'
import {
  selectMcpGroups,
  selectMcpServer,
  selectServerAddress,
  selectServerStatus,
  selectTestMessage,
  selectToolCounts,
  selectToolRows,
} from '../../../../src/UI-next/features/mcp/selectors'
import { createInitialMcpState } from '../../../../src/UI-next/features/mcp/state'

function server(patch: Partial<McpServerRecord> = {}): McpServerRecord {
  return {
    name: 'demo',
    label: 'Demo',
    scope: 'global',
    status: 'disconnected',
    transport: 'stdio',
    tokens: 0,
    auth: 'none',
    tools: [],
    instructions: '',
    ...patch,
  }
}

const workspaceScope: Scope = { kind: 'workspace', id: 'w1' }

describe('MCP selectors', () => {
  it('separates local workspace definitions from inherited global ones', () => {
    const local = server({ name: 'local', scope: 'workspace', wsId: 'w1', label: 'Local' })
    const inherited = server({ name: 'shared', label: 'Shared' })
    const other = server({ name: 'other', scope: 'workspace', wsId: 'w2' })
    const groups = selectMcpGroups([local, inherited, other], workspaceScope, '')
    expect(groups.map((group) => group.key)).toEqual(['local', 'inherited'])
    expect(groups[0].items.map((item) => item.name)).toEqual(['local'])
    expect(groups[1].items.map((item) => item.name)).toEqual(['shared'])
  })

  it('omits the inherited group at global scope and filters by address or label', () => {
    const shared = server({
      name: 'shared',
      label: 'Shared',
      url: 'https://docs.example/mcp',
      transport: 'http',
    })
    expect(selectMcpGroups([shared], { kind: 'global' }, '').map((group) => group.key)).toEqual([
      'local',
    ])
    expect(selectMcpGroups([shared], workspaceScope, 'docs.example')[1].items).toHaveLength(1)
    expect(selectMcpGroups([shared], workspaceScope, 'nothing')[1].items).toHaveLength(0)
  })

  it('finds a selected server by name', () => {
    const shared = server({ name: 'shared' })
    expect(selectMcpServer([shared], 'shared')).toBe(shared)
    expect(selectMcpServer([shared], 'missing')).toBeNull()
    expect(selectMcpServer([shared], null)).toBeNull()
  })

  it('filters tools, counts enabled entries and resolves test overrides', () => {
    const tools = [
      { name: 'read_file', on: true },
      { name: 'write_file', on: false },
      { name: 'read_dir', on: true },
    ]
    expect(selectToolRows(tools, 'read')).toHaveLength(2)
    expect(selectToolRows(tools, '')).toHaveLength(3)
    expect(selectToolCounts(tools)).toEqual({ on: 2, total: 3 })

    const shared = server({ name: 'shared', status: 'disconnected' })
    const mcp = {
      ...createInitialMcpState(),
      testStatuses: { shared: 'connected' as const },
      testMessages: { shared: '握手成功' },
    }
    expect(selectServerStatus(mcp, shared)).toBe('connected')
    expect(selectTestMessage(mcp, shared)).toBe('握手成功')
  })

  it('formats stdio and http addresses with fallbacks', () => {
    expect(selectServerAddress(server({ command: 'npx', args: ['server'] }))).toBe('npx server')
    expect(selectServerAddress(server())).toBe('未填写命令')
    expect(selectServerAddress(server({ transport: 'http', url: 'https://x' }))).toBe('https://x')
    expect(selectServerAddress(server({ transport: 'http' }))).toBe('未填写地址')
  })
})
