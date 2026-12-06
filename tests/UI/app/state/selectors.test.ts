import { describe, expect, it } from 'vitest'
import type { Snapshot } from '../../../../src/shared/types'
import { createSnapshot } from '../../fixtures/snapshot'
import {
  appReducer,
  createAppStateFromSnapshot,
  createInitialAppState,
} from '../../../../src/UI/app/state/reducer'
import {
  selectActiveGroupLabel,
  selectCatalogCounts,
  selectContexts,
  selectPromptSections,
  selectRevision,
} from '../../../../src/UI/app/state/selectors'

const snapshot: Snapshot = createSnapshot({
  revision: 12,
  bootstrap: {
    activeGroup: { 'global:': 'g1' },
    sections: [
      { name: 's1', source: 'src', tokens: 2, kind: 'section', text: 'a' },
      { name: 'c1', source: 'ctx', tokens: 3, kind: 'context', text: 'b' },
    ],
    servers: [
      {
        name: 'm1',
        label: 'M1',
        scope: 'global',
        transport: 'stdio',
        tokens: 1,
        auth: 'none',
        tools: [],
        instructions: '',
      },
    ],
    mcpServers: [
      {
        name: 'm1',
        label: 'M1',
        scope: 'global',
        transport: 'stdio',
        tokens: 1,
        auth: 'none',
        tools: [],
        instructions: '',
        serverKey: 'global:m1',
        inherited: false,
        health: 'ready',
        toolCount: 1,
      },
    ],
    groups: [{ id: 'g1', name: '默认组', scope: { kind: 'global' }, enabled: true, items: [] }],
  },
})

describe('state selectors', () => {
  it('splits prompt sections from contexts and counts servers', () => {
    const state = createAppStateFromSnapshot(snapshot)
    expect(selectRevision(state.session)).toBe(12)
    expect(selectPromptSections(state.catalog).map((section) => section.name)).toEqual(['s1'])
    expect(selectContexts(state.catalog).map((section) => section.name)).toEqual(['c1'])
    const counts = selectCatalogCounts(state.catalog)
    expect(counts.servers).toBe(1)
    expect(counts.connectedServers).toBe(1)
    expect(selectActiveGroupLabel(state.session, state.catalog)).toBe('默认组')
  })

  it('keeps the selected tab when switching scope but resets catalog data', () => {
    let state = createAppStateFromSnapshot(snapshot)
    state = appReducer(state, { type: 'ui/tabChanged', tab: 'mcp' })
    state = appReducer(state, { type: 'scope/changed', scope: { kind: 'workspace', id: 'w1' } })
    expect(state.ui.tab).toBe('mcp')
    expect(state.session.scope.kind).toBe('workspace')
    expect(state.session.bootstrap.status).toBe('loading')
    expect(state.catalog.servers).toHaveLength(0)
  })

  it('returns the same state for no-op actions', () => {
    const state = createInitialAppState()
    expect(appReducer(state, { type: 'ui/tabChanged', tab: 'prompt' })).toBe(state)
    expect(appReducer(state, { type: 'scope/changed', scope: { kind: 'global' } })).toBe(state)
  })
})
