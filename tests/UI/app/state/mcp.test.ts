import { describe, expect, it } from 'vitest'
import type {
  McpProbeOutcome,
  McpServerEntry,
  McpServerRecord,
  Snapshot,
} from '../../../../src/shared/types'
import { createSnapshot } from '../../fixtures/snapshot'
import { createAppStateFromSnapshot, appReducer } from '../../../../src/UI/app/state/reducer'
import { selectCatalogCounts } from '../../../../src/UI/app/state/selectors'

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

function entryOf(record: McpServerRecord, patch: Partial<McpServerEntry> = {}): McpServerEntry {
  return {
    ...record,
    serverKey:
      record.scope === 'workspace'
        ? 'workspace:' + (record.wsId ?? '') + ':' + record.name
        : 'global:' + record.name,
    inherited: false,
    health: 'unknown',
    toolCount: 0,
    ...patch,
  }
}

const outcome: McpProbeOutcome = {
  status: 'connected',
  tools: [{ name: 'read', on: true }],
  message: 'ok',
  toast: 'ok',
  toolCount: 1,
  latencyMs: 3,
}

function snapshotOf(
  servers: McpServerRecord[],
  entries = servers.map((item) => entryOf(item)),
): Snapshot {
  return createSnapshot({
    revision: 7,
    bootstrap: { servers, mcpServers: entries },
  })
}

describe('MCP reducer identity and late responses', () => {
  it('builds keyed entries from the bootstrap server list', () => {
    const snapshot = snapshotOf([record(), record({ name: 'other' })])
    const state = createAppStateFromSnapshot(snapshot)
    expect(state.catalog.mcpServers.map((entry) => entry.serverKey)).toEqual([
      'global:demo',
      'global:other',
    ])
    expect(state.catalog.mcpServers[0].inherited).toBe(false)
    expect(state.catalog.mcpServers[0].health).toBe('unknown')
  })

  it('keeps both rows when global and workspace share one name', () => {
    const globalOne = record({ name: 'shared' })
    const workspaceOne = record({ name: 'shared', scope: 'workspace', wsId: 'w1' })
    const snapshot = createSnapshot({
      bootstrap: {
        servers: [globalOne, workspaceOne],
        mcpServers: [entryOf(globalOne), entryOf(workspaceOne)],
      },
    })
    const state = createAppStateFromSnapshot(snapshot, { kind: 'workspace', id: 'w1' })
    expect(state.catalog.mcpServers.map((entry) => entry.serverKey)).toEqual([
      'global:shared',
      'workspace:w1:shared',
    ])
  })

  it('drops a probe result whose request id is no longer the active test', () => {
    const state = createAppStateFromSnapshot(snapshotOf([record()]))
    const started = appReducer(state, {
      type: 'mcp/testingStarted',
      key: 'global:demo',
      requestId: 3,
    })
    const late = appReducer(started, {
      type: 'mcp/tested',
      key: 'global:demo',
      requestId: 2,
      outcome,
    })
    expect(late.mcp.probes['global:demo']).toBeUndefined()
    expect(late.mcp.testing['global:demo']).toBe(3)

    const applied = appReducer(started, {
      type: 'mcp/tested',
      key: 'global:demo',
      requestId: 3,
      outcome,
    })
    expect(applied.mcp.testing['global:demo']).toBeUndefined()
    expect(applied.mcp.probes['global:demo'].requestId).toBe(3)
    expect(applied.mcp.probes['global:demo'].outcome.status).toBe('connected')
    expect(applied.catalog.mcpServers[0].health).toBe('unknown')
  })

  it('clears keyed MCP state when the scope changes', () => {
    const state = appReducer(createAppStateFromSnapshot(snapshotOf([record()])), {
      type: 'mcp/selected',
      key: 'global:demo',
    })
    const switched = appReducer(state, {
      type: 'scope/changed',
      scope: { kind: 'workspace', id: 'w1' },
    })
    expect(switched.catalog.mcpServers).toEqual([])
    expect(switched.mcp.selectedKey).toBeNull()
    expect(switched.mcp.testing).toEqual({})
    expect(switched.session.scope).toEqual({ kind: 'workspace', id: 'w1' })
  })

  it('keys tool drafts by serverKey and counts healthy servers only', () => {
    const healthy = entryOf(record({ tools: [{ name: 'read', on: true }] }), {
      health: 'ready',
      toolCount: 1,
    })
    const state = createAppStateFromSnapshot(snapshotOf([record()], [healthy]))
    const toggled = appReducer(state, {
      type: 'mcp/toolToggled',
      key: 'global:demo',
      tool: 'read',
      on: false,
    })
    expect(toggled.mcp.toolDrafts['global:demo']).toEqual([{ name: 'read', on: false }])
    expect(toggled.mcp.filterDirty['global:demo']).toBe(true)
    expect(toggled.catalog.mcpServers[0].tools).toEqual([{ name: 'read', on: true }])
    const missing = appReducer(state, {
      type: 'mcp/toolToggled',
      key: 'global:missing',
      tool: 'read',
      on: true,
    })
    expect(missing.mcp.toolDrafts['global:missing']).toBeUndefined()

    expect(selectCatalogCounts(toggled.catalog).connectedServers).toBe(1)
    const disabled = appReducer(state, {
      type: 'bootstrap/loaded',
      scope: { kind: 'global' },
      snapshot: snapshotOf(
        [record({ enabled: false })],
        [entryOf(record({ enabled: false }), { health: 'disabled' })],
      ),
    })
    expect(selectCatalogCounts(disabled.catalog).connectedServers).toBe(0)
  })
})
