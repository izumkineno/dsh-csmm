import { describe, expect, it } from 'vitest'
import type {
  McpProbeOutcome,
  McpServerEntry,
  McpServerRecord,
  Scope,
} from '../../../../src/shared/types'
import { serverKey } from '../../../../src/shared/types'
import {
  healthBadge,
  healthState,
  isTesting,
  selectEffectiveTools,
  selectMcpGroups,
  selectMcpServer,
  selectProbe,
  selectServerAddress,
  sourceBadge,
} from '../../../../src/UI/features/mcp/selectors'
import { createInitialMcpState } from '../../../../src/UI/features/mcp/state'
import type { ProbeEntry } from '../../../../src/UI/features/mcp/state'

function record(patch: Partial<McpServerRecord> = {}): McpServerRecord {
  return {
    name: 'demo',
    label: 'Demo',
    scope: 'global',
    transport: 'stdio',
    tokens: 0,
    auth: 'none',
    tools: [],
    instructions: '',
    ...patch,
  }
}

function entry(patch: Partial<McpServerEntry> = {}): McpServerEntry {
  const merged: McpServerEntry = {
    ...record(),
    serverKey: 'global:demo',
    inherited: false,
    health: 'unknown',
    toolCount: 0,
    ...patch,
  }
  return { ...merged, serverKey: patch.serverKey ?? serverKey(merged, merged.name) }
}

const outcome: McpProbeOutcome = {
  status: 'error',
  code: 'E_MCP_TIMEOUT',
  tools: [],
  message: 'E_MCP_TIMEOUT 握手超时',
  toast: '连接失败',
  toolCount: 0,
  latencyMs: 0,
}

const workspaceScope: Scope = { kind: 'workspace', id: 'w1' }

describe('MCP selectors', () => {
  it('separates local workspace definitions from inherited global ones', () => {
    const local = entry({ name: 'local', label: 'Local', scope: 'workspace', wsId: 'w1' })
    const inherited = entry({ name: 'shared', label: 'Shared' })
    const other = entry({ name: 'other', scope: 'workspace', wsId: 'w2' })
    const groups = selectMcpGroups([local, inherited, other], workspaceScope, '')
    expect(groups.map((group) => group.key)).toEqual(['local', 'inherited'])
    expect(groups[0].label).toBe('本层定义')
    expect(groups[1].label).toBe('继承全局')
    expect(groups[0].items.map((item) => item.serverKey)).toEqual(['workspace:w1:local'])
    expect(groups[1].items.map((item) => item.serverKey)).toEqual(['global:shared'])
  })

  it('omits the inherited group at global scope and filters by address or label', () => {
    const shared = entry({
      name: 'shared',
      label: 'Shared',
      url: 'https://docs.example/mcp',
      transport: 'http',
    })
    expect(selectMcpGroups([shared], { kind: 'global' }, '').map((group) => group.key)).toEqual([
      'local',
    ])
    expect(selectMcpGroups([shared], { kind: 'global' }, '')[0].label).toBe('全局定义')
    expect(selectMcpGroups([shared], workspaceScope, 'docs.example')[1].items).toHaveLength(1)
    expect(selectMcpGroups([shared], workspaceScope, 'nothing')[1].items).toHaveLength(0)
  })

  it('keys the selection by serverKey so same-name scopes stay distinct', () => {
    const globalOne = entry({ name: 'shared' })
    const workspaceOne = entry({ name: 'shared', scope: 'workspace', wsId: 'w1' })
    const entries = [globalOne, workspaceOne]
    expect(selectMcpServer(entries, 'global:shared')).toBe(globalOne)
    expect(selectMcpServer(entries, 'workspace:w1:shared')).toBe(workspaceOne)
    expect(selectMcpServer(entries, 'shared')).toBeUndefined()
    expect(selectMcpServer(entries, null)).toBeUndefined()
  })

  it('resolves tool drafts, testing and probes per key', () => {
    const tools = [
      { name: 'read_file', on: true },
      { name: 'write_file', on: false },
      { name: 'read_dir', on: true },
    ]
    const demo = entry({ tools })
    const mcp = {
      ...createInitialMcpState(),
      toolDrafts: { 'global:demo': [{ name: 'read_file', on: false }] },
      testing: { 'global:demo': 4 },
      probes: { 'global:demo': { requestId: 4, at: 1, outcome } },
    }
    expect(selectEffectiveTools(mcp, demo)).toEqual([{ name: 'read_file', on: false }])
    expect(isTesting(mcp, 'global:demo')).toBe(true)
    expect(isTesting(mcp, 'global:other')).toBe(false)
    expect(selectProbe(mcp, 'global:demo')?.requestId).toBe(4)
    expect(selectProbe(mcp, 'global:other')).toBeUndefined()
  })

  it('maps the five health states to readable badges', () => {
    expect(healthBadge({ health: 'disabled' })).toMatchObject({ label: '已停用', tone: 'default' })
    expect(healthBadge({ health: 'unknown' })).toMatchObject({ label: '未探测', tone: 'default' })
    expect(healthBadge({ health: 'probing' })).toMatchObject({
      label: '探测中',
      tone: 'processing',
    })
    expect(healthBadge({ health: 'ready' })).toMatchObject({ label: '可用', tone: 'success' })
    expect(healthBadge({ health: 'error' })).toMatchObject({ label: '失败', tone: 'error' })
  })

  it('overlays the latest probe result on the health view', () => {
    const success: ProbeEntry = {
      requestId: 1,
      at: 1000,
      outcome: {
        status: 'connected',
        tools: [{ name: 'read_file', on: true }],
        message: '探测成功',
        toast: '连接成功',
        toolCount: 1,
        latencyMs: 5,
      },
    }
    expect(healthState(entry(), success, false)).toMatchObject({
      health: 'ready',
      lastProbeAt: 1000,
      toolCount: 1,
      lastError: undefined,
    })
    expect(healthState(entry(), { ...success, outcome }, false)).toMatchObject({
      health: 'error',
      lastProbeAt: 1000,
      lastError: { code: 'E_MCP_TIMEOUT' },
    })
    expect(healthState(entry(), undefined, true).health).toBe('probing')
    expect(healthState(entry({ enabled: false }), success, true).health).toBe('disabled')
    expect(healthState(entry({ health: 'unknown' }))).toMatchObject({
      health: 'unknown',
      toolCount: 0,
    })
  })

  it('derives the source badge from the record scope, not the view scope', () => {
    expect(sourceBadge(entry())).toBe('全局')
    expect(sourceBadge(entry({ scope: 'workspace', wsId: 'w1' }))).toBe('工作区')
  })

  it('formats stdio and http addresses with fallbacks', () => {
    expect(selectServerAddress(entry({ command: 'npx', args: ['server'] }))).toBe('npx server')
    expect(selectServerAddress(entry())).toBe('未填写命令')
    expect(selectServerAddress(entry({ transport: 'http', url: 'https://x' }))).toBe('https://x')
    expect(selectServerAddress(entry({ transport: 'http' }))).toBe('未填写地址')
  })
})
