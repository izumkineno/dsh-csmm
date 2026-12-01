import type { Scope, Snapshot } from '../../../shared/types'
import { isSameScope } from '../../shared/lib/scope'
import { createInitialGroupsState } from '../../features/groups/state'
import { createInitialMcpState } from '../../features/mcp/state'
import { createInitialPreviewState } from '../../features/preview/state'
import { createInitialPromptsState } from '../../features/prompts/state'
import { createInitialSkillsState } from '../../features/skills/state'
import type { AppAction, AppState, CatalogState, SessionState, UiState, WriteState } from './types'

export function createInitialSessionState(scope: Scope): SessionState {
  return {
    scope,
    workspaces: [],
    activeGroup: {},
    overrides: { skill: {}, mcp: {}, tool: {} },
    storeLocks: { status: 'idle', locks: [], error: null, clearingKey: null },
    livePrompts: { status: 'idle', prompts: [], error: null },
    bootstrap: { status: 'idle', revision: 0, error: null, diagnostics: [] },
    copy: null,
  }
}

export function createInitialCatalogState(): CatalogState {
  return {
    sections: [],
    tools: [],
    customs: [],
    skills: [],
    dshSkills: [],
    dshCatalog: { status: 'idle', error: null },
    servers: [],
    groups: [],
  }
}

export function createInitialUiState(): UiState {
  return { tab: 'prompt', detail: null, mainFocusRequest: 0, navDrawerOpen: false, lastError: null }
}

export function createInitialWriteState(): WriteState {
  return { pending: 0, lastResult: null, lastError: null }
}

export function createInitialAppState(scope: Scope = { kind: 'global' }): AppState {
  return {
    session: createInitialSessionState(scope),
    catalog: createInitialCatalogState(),
    prompts: createInitialPromptsState(),
    skills: createInitialSkillsState(),
    mcp: createInitialMcpState(),
    groups: createInitialGroupsState(),
    preview: createInitialPreviewState(),
    ui: createInitialUiState(),
    write: createInitialWriteState(),
  }
}

/** 入口拿到首个快照后直接构造已就绪的根状态；不经过组件 Effect。 */
export function createAppStateFromSnapshot(
  snapshot: Snapshot,
  scope: Scope = { kind: 'global' },
): AppState {
  return appReducer(createInitialAppState(scope), { type: 'bootstrap/loaded', snapshot, scope })
}

function resetPageState(state: AppState, scope: Scope): AppState {
  return {
    ...state,
    session: {
      ...createInitialSessionState(scope),
      bootstrap: { ...state.session.bootstrap, status: 'loading' },
    },
    catalog: createInitialCatalogState(),
    prompts: createInitialPromptsState(),
    skills: createInitialSkillsState(),
    mcp: createInitialMcpState(),
    groups: createInitialGroupsState(),
    preview: createInitialPreviewState(),
    ui: {
      ...state.ui,
      detail: null,
      lastError: null,
      mainFocusRequest: state.ui.mainFocusRequest + 1,
    },
  }
}

export function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'bootstrap/loading':
      return {
        ...state,
        session: {
          ...state.session,
          bootstrap: { ...state.session.bootstrap, status: 'loading', error: null },
        },
      }

    case 'bootstrap/loaded': {
      const scopeChanged = !isSameScope(state.session.scope, action.scope)
      const bootstrap = action.snapshot.bootstrap
      const session: SessionState = {
        ...state.session,
        scope: action.scope,
        workspaces: bootstrap.workspaces,
        activeGroup: bootstrap.activeGroup,
        contextWindow: bootstrap.contextWindow,
        copy: bootstrap.copy,
        bootstrap: {
          status: 'ready',
          revision: action.snapshot.revision,
          error: null,
          diagnostics: action.snapshot.diagnostics,
        },
      }
      const catalog: CatalogState = {
        sections: bootstrap.sections,
        tools: [],
        customs: bootstrap.customs,
        skills: bootstrap.skills,
        dshSkills: [],
        dshCatalog: { status: 'idle', error: null },
        servers: bootstrap.servers,
        groups: bootstrap.groups,
      }
      return {
        ...state,
        session,
        catalog,
        prompts: {
          ...(scopeChanged ? createInitialPromptsState() : state.prompts),
          disabled: bootstrap.disabledPrompts,
        },
        skills: scopeChanged ? createInitialSkillsState() : state.skills,
        mcp: scopeChanged ? createInitialMcpState() : state.mcp,
        groups: scopeChanged ? createInitialGroupsState() : state.groups,
        preview: scopeChanged ? createInitialPreviewState() : state.preview,
        ui: scopeChanged
          ? { ...state.ui, detail: null, mainFocusRequest: state.ui.mainFocusRequest + 1 }
          : state.ui,
      }
    }

    case 'bootstrap/failed':
      return {
        ...state,
        session: {
          ...state.session,
          bootstrap: { ...state.session.bootstrap, status: 'error', error: action.error },
        },
        ui: { ...state.ui, lastError: action.error },
      }

    case 'scope/changed':
      if (isSameScope(state.session.scope, action.scope)) return state
      return resetPageState(state, action.scope)

    case 'ui/tabChanged':
      if (state.ui.tab === action.tab) return state
      return {
        ...state,
        ui: { ...state.ui, tab: action.tab, mainFocusRequest: state.ui.mainFocusRequest + 1 },
      }

    case 'ui/detailChanged':
      return { ...state, ui: { ...state.ui, detail: action.detail } }

    case 'ui/focusRequested':
      return { ...state, ui: { ...state.ui, mainFocusRequest: state.ui.mainFocusRequest + 1 } }

    case 'ui/drawerChanged':
      if (state.ui.navDrawerOpen === action.open) return state
      return { ...state, ui: { ...state.ui, navDrawerOpen: action.open } }

    case 'ui/errorRaised':
      return { ...state, ui: { ...state.ui, lastError: action.error } }

    case 'write/started':
      return { ...state, write: { ...state.write, pending: state.write.pending + 1 } }

    case 'write/succeeded':
      return {
        ...state,
        write: {
          pending: Math.max(0, state.write.pending - 1),
          lastResult: action.result,
          lastError: null,
        },
      }

    case 'write/failed':
      return {
        ...state,
        write: {
          ...state.write,
          pending: Math.max(0, state.write.pending - 1),
          lastError: action.error,
        },
        ui: { ...state.ui, lastError: action.error },
      }
  }
}
