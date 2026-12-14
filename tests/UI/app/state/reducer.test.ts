import { describe, expect, it } from 'vitest'
import { createSnapshot } from '../../fixtures/snapshot'
import {
  appReducer,
  createAppStateFromSnapshot,
  createInitialAppState,
} from '../../../../src/UI/app/state/reducer'
import { selectRevision } from '../../../../src/UI/app/state/selectors'
import type { DshSkill } from '../../../../src/shared/types'

it('ignores obsolete page loads and failures across refreshes and scope changes', () => {
  const scope = { kind: 'global' } as const
  const request = Symbol()
  const loading = appReducer(createInitialAppState(scope), { type: 'bootstrap/loading', request })
  const newer = appReducer(loading, { type: 'bootstrap/loading', request: Symbol() })
  const switched = appReducer(loading, {
    type: 'scope/changed',
    scope: { kind: 'workspace', id: 'w1' },
  })
  const snapshot = createSnapshot({ revision: 8 })
  for (const state of [newer, switched]) {
    expect(appReducer(state, { type: 'bootstrap/loaded', snapshot, scope, request })).toBe(state)
    expect(appReducer(state, { type: 'bootstrap/failed', error: 'late', request })).toBe(state)
  }
  const ready = appReducer(loading, { type: 'bootstrap/loaded', snapshot, scope, request })
  expect(ready.session.bootstrap.revision).toBe(8)
})

function dshSkill(): DshSkill {
  return {
    name: 'dsh-one',
    description: '技能说明',
    source: 'bundled',
    provider: 'DSH',
    model: true,
    user: true,
    origin: 'global',
    rootPriority: 10,
    rootLabel: '内置根',
    canDisable: true,
    policy: 'on',
    policyFrom: 'default',
    disabled: false,
  }
}

describe('appReducer', () => {
  it('builds a ready state from the first snapshot', () => {
    const snapshot = createSnapshot({
      revision: 5,
      bootstrap: {
        sections: [{ name: 's1', source: 'src', tokens: 1, kind: 'section', text: 'x' }],
        disabledPrompts: ['s1'],
      },
    })
    const state = createAppStateFromSnapshot(snapshot)
    expect(state.session.bootstrap).toMatchObject({ status: 'ready', revision: 5, error: null })
    expect(state.session.copy).toEqual(snapshot.bootstrap.copy)
    expect(state.catalog.sections).toHaveLength(1)
    expect(state.prompts.disabled).toEqual(['s1'])
  })

  it('tolerates a host snapshot without mcpServers', () => {
    const snapshot = createSnapshot({ revision: 2 })
    const legacy = {
      ...snapshot,
      bootstrap: { ...snapshot.bootstrap, mcpServers: undefined },
    } as unknown as Parameters<typeof createAppStateFromSnapshot>[0]

    const state = createAppStateFromSnapshot(legacy)
    expect(state.catalog.mcpServers).toEqual([])
  })

  it('keeps page state when reloading the same scope', () => {
    let state = createAppStateFromSnapshot(createSnapshot({ revision: 5 }))
    state = appReducer(state, { type: 'ui/tabChanged', tab: 'mcp' })
    state = appReducer(state, { type: 'ui/detailChanged', detail: { kind: 'mcp', name: 'm1' } })
    state = appReducer(state, {
      type: 'bootstrap/loaded',
      scope: { kind: 'global' },
      snapshot: createSnapshot({ revision: 6 }),
    })
    expect(selectRevision(state.session)).toBe(6)
    expect(state.ui.tab).toBe('mcp')
    expect(state.ui.detail).toEqual({ kind: 'mcp', name: 'm1' })
  })

  it('keeps the loaded DSH skill catalog when reloading the same scope', () => {
    let state = createAppStateFromSnapshot(createSnapshot({ revision: 5 }))
    state = appReducer(state, {
      type: 'skills/dshLoaded',
      result: { skills: [dshSkill()], errors: [], scannedAt: '2026-01-01' },
    })
    state = appReducer(state, {
      type: 'bootstrap/loaded',
      scope: { kind: 'global' },
      snapshot: createSnapshot({ revision: 6 }),
    })
    expect(state.catalog.dshSkills.map((skill) => skill.name)).toEqual(['dsh-one'])
    expect(state.catalog.dshCatalog.status).toBe('ready')
  })

  it('keeps a failed DSH catalog as a retryable error instead of an empty ready catalog', () => {
    const state = appReducer(createInitialAppState({ kind: 'global' }), {
      type: 'skills/dshLoaded',
      result: {
        skills: [dshSkill()],
        errors: ['读取 DSH 技能失败：registry down'],
        scannedAt: '2026-01-01',
      },
    })
    expect(state.catalog.dshCatalog.status).toBe('error')
    expect(state.catalog.dshCatalog.error).toBe('读取 DSH 技能失败：registry down')
    // 部分成功仍保留读到的技能，但不能把“读不到”当成“没有”。
    expect(state.catalog.dshSkills.map((skill) => skill.name)).toEqual(['dsh-one'])
  })

  it('marks a clean DSH catalog ready', () => {
    const state = appReducer(createInitialAppState({ kind: 'global' }), {
      type: 'skills/dshLoaded',
      result: { skills: [], errors: [], scannedAt: '2026-01-01' },
    })
    expect(state.catalog.dshCatalog.status).toBe('ready')
    expect(state.catalog.dshCatalog.error).toBeNull()
  })

  it('clears the DSH skill catalog when the scope changes', () => {
    let state = createAppStateFromSnapshot(createSnapshot({ revision: 5 }))
    state = appReducer(state, {
      type: 'skills/dshLoaded',
      result: { skills: [dshSkill()], errors: [], scannedAt: '2026-01-01' },
    })
    const next = appReducer(state, {
      type: 'bootstrap/loaded',
      scope: { kind: 'workspace', id: 'w1' },
      snapshot: createSnapshot({ revision: 1 }),
    })
    expect(next.catalog.dshSkills).toEqual([])
    expect(next.catalog.dshCatalog.status).toBe('idle')
  })

  it('projects discovered host MCP servers from the snapshot', () => {
    const state = createAppStateFromSnapshot(
      createSnapshot({
        revision: 3,
        bootstrap: {
          dshMcpServers: [{ name: 'host-one', configured: true, state: 'connected' }],
        },
      }),
    )
    expect(state.catalog.dshMcpServers).toEqual([
      { name: 'host-one', configured: true, state: 'connected' },
    ])
  })

  it('resets page state and requests focus when the scope changes', () => {
    const state = createAppStateFromSnapshot(createSnapshot({ revision: 5 }))
    const next = appReducer(state, {
      type: 'bootstrap/loaded',
      scope: { kind: 'workspace', id: 'w1' },
      snapshot: createSnapshot({ revision: 1 }),
    })
    expect(next.ui.tab).toBe('prompt')
    expect(next.ui.detail).toBeNull()
    expect(next.ui.mainFocusRequest).toBe(state.ui.mainFocusRequest + 1)
    expect(next.catalog.sections).toHaveLength(0)
  })

  it('drops skill selection and loaded bodies when the scope changes', () => {
    let state = createAppStateFromSnapshot(createSnapshot({ revision: 5 }))
    state = appReducer(state, {
      type: 'skills/selected',
      selection: { kind: 'dsh', name: 'dsh-one' },
    })
    state = appReducer(state, { type: 'skills/docLoading', name: 'dsh-one' })
    expect(state.skills.selected).toEqual({ kind: 'dsh', name: 'dsh-one' })
    expect(state.skills.dshDoc.status).toBe('loading')

    const next = appReducer(state, {
      type: 'scope/changed',
      scope: { kind: 'workspace', id: 'w1' },
    })
    expect(next.skills.selected).toBeNull()
    expect(next.skills.dshDoc).toEqual({ status: 'idle' })
  })

  it('keeps group drafts by id and clears all three on revert or save', () => {
    let state = createAppStateFromSnapshot(createSnapshot({ revision: 5 }))
    state = appReducer(state, { type: 'groups/nameChanged', id: 'g1', name: '重命名' })
    state = appReducer(state, {
      type: 'groups/draftChanged',
      id: 'g1',
      items: [{ kind: 'tool', name: 'read' }],
    })
    state = appReducer(state, {
      type: 'groups/policyChanged',
      id: 'g1',
      entries: { 'bundled\u0000dsh-one': { name: 'dsh-one', source: 'bundled', state: 'off' } },
    })
    state = appReducer(state, {
      type: 'bootstrap/loaded',
      scope: { kind: 'global' },
      snapshot: createSnapshot({ revision: 6 }),
    })
    expect(state.groups.nameDrafts.g1).toBe('重命名')
    expect(state.groups.drafts.g1).toEqual([{ kind: 'tool', name: 'read' }])
    expect(state.groups.policyDrafts.g1).toBeDefined()

    const reverted = appReducer(state, { type: 'groups/draftCleared', id: 'g1' })
    expect(reverted.groups.nameDrafts.g1).toBeUndefined()
    expect(reverted.groups.drafts.g1).toBeUndefined()
    expect(reverted.groups.policyDrafts.g1).toBeUndefined()

    const saved = appReducer(state, { type: 'groups/saved', id: 'g1' })
    expect(saved.groups.nameDrafts.g1).toBeUndefined()
    expect(saved.groups.drafts.g1).toBeUndefined()
    expect(saved.groups.policyDrafts.g1).toBeUndefined()

    const other = appReducer(state, {
      type: 'scope/changed',
      scope: { kind: 'workspace', id: 'w1' },
    })
    expect(other.groups.drafts).toEqual({})
    expect(other.groups.nameDrafts).toEqual({})
    expect(other.groups.policyDrafts).toEqual({})
  })

  it('keeps skill drafts by name and clears them on save, revert or scope change', () => {
    const alpha = { label: 'Alpha', desc: '说明', text: '正文', model: true, user: true }
    const beta = { ...alpha, label: 'Beta' }
    let state = createAppStateFromSnapshot(createSnapshot({ revision: 5 }))
    state = appReducer(state, { type: 'skills/draftChanged', name: 'alpha', draft: alpha })
    state = appReducer(state, { type: 'skills/draftChanged', name: 'beta', draft: beta })
    state = appReducer(state, {
      type: 'bootstrap/loaded',
      scope: { kind: 'global' },
      snapshot: createSnapshot({ revision: 6 }),
    })
    expect(state.skills.drafts.alpha).toEqual(alpha)
    expect(state.skills.drafts.beta).toEqual(beta)

    const cleared = appReducer(state, { type: 'skills/draftCleared', name: 'alpha' })
    expect(cleared.skills.drafts.alpha).toBeUndefined()
    expect(cleared.skills.drafts.beta).toEqual(beta)

    const other = appReducer(state, {
      type: 'scope/changed',
      scope: { kind: 'workspace', id: 'w1' },
    })
    expect(other.skills.drafts).toEqual({})
  })

  it('records raised UI errors without touching write pending', () => {
    const state = appReducer(createInitialAppState(), {
      type: 'ui/errorRaised',
      error: '读刷新失败',
    })
    expect(state.ui.lastError).toBe('读刷新失败')
    expect(state.write.pending).toBe(0)
  })

  it('tracks pending writes and clamps at zero', () => {
    let state = createInitialAppState()
    state = appReducer(state, { type: 'write/started' })
    expect(state.write.pending).toBe(1)
    state = appReducer(state, {
      type: 'write/succeeded',
      result: { applied: 1, failed: [], scopeChanged: false },
    })
    expect(state.write.pending).toBe(0)
    state = appReducer(state, { type: 'write/failed', error: 'boom' })
    expect(state.write.pending).toBe(0)
    expect(state.write.lastError).toBe('boom')
  })
})
