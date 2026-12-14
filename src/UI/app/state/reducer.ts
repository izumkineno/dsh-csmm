/** 根 reducer：快照替换与九切片局部更新。 */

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
    mcpServers: [],
    dshMcpServers: [],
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
      bootstrap: { ...state.session.bootstrap, status: 'loading', request: undefined },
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
          bootstrap: {
            ...state.session.bootstrap,
            status: 'loading',
            error: null,
            request: action.request,
          },
        },
      }

    case 'bootstrap/loaded': {
      if (action.request && action.request !== state.session.bootstrap.request) return state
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
        // 宿主技能目录由页面按作用域拉取：同作用域快照刷新不得把它清空，
        // 否则页面 effect 因 status 已是 ready 而不再重取，目录永久为空。
        dshSkills: scopeChanged ? [] : state.catalog.dshSkills,
        dshCatalog: scopeChanged ? { status: 'idle', error: null } : state.catalog.dshCatalog,
        servers: bootstrap.servers,
        // 宿主进程可能仍加载旧构建（快照缺 mcpServers）；按空列表降级，避免页签与作用域栏整体崩溃。
        mcpServers: Array.isArray(bootstrap.mcpServers) ? bootstrap.mcpServers : [],
        dshMcpServers: Array.isArray(bootstrap.dshMcpServers) ? bootstrap.dshMcpServers : [],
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
      if (action.request && action.request !== state.session.bootstrap.request) return state
      return {
        ...state,
        session: {
          ...state.session,
          bootstrap: {
            ...state.session.bootstrap,
            status: 'error',
            error: action.error,
            request: undefined,
          },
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

    case 'prompts/queryChanged':
      if (state.prompts.query === action.query) return state
      return { ...state, prompts: { ...state.prompts, query: action.query } }

    case 'prompts/filterChanged':
      if (state.prompts.filter === action.filter) return state
      return { ...state, prompts: { ...state.prompts, filter: action.filter } }

    case 'prompts/selected': {
      const same =
        state.prompts.selected === action.selection ||
        (state.prompts.selected !== null &&
          action.selection !== null &&
          state.prompts.selected.kind === action.selection.kind &&
          ('id' in state.prompts.selected
            ? 'id' in action.selection && state.prompts.selected.id === action.selection.id
            : 'name' in action.selection && state.prompts.selected.name === action.selection.name))
      if (same) return state
      return { ...state, prompts: { ...state.prompts, selected: action.selection, draft: null } }
    }

    case 'prompts/draftChanged':
      return { ...state, prompts: { ...state.prompts, draft: action.draft } }

    case 'prompts/draftCleared':
      if (!state.prompts.draft) return state
      return { ...state, prompts: { ...state.prompts, draft: null } }

    case 'prompts/liveLoading':
      return {
        ...state,
        session: {
          ...state.session,
          livePrompts: {
            status: 'loading',
            prompts: state.session.livePrompts.prompts,
            error: null,
          },
        },
      }

    case 'prompts/liveLoaded':
      return {
        ...state,
        session: {
          ...state.session,
          livePrompts: { status: 'ready', prompts: action.prompts, error: null },
        },
        catalog: {
          ...state.catalog,
          tools: action.prompts.filter((entry) => entry.kind === 'tool'),
        },
      }

    case 'prompts/liveFailed':
      return {
        ...state,
        session: {
          ...state.session,
          livePrompts: { status: 'error', prompts: [], error: action.error },
        },
      }

    case 'groups/focusItem':
      return { ...state, groups: { ...state.groups, focusItem: action.item } }

    case 'groups/queryChanged':
      if (state.groups.query === action.query) return state
      return { ...state, groups: { ...state.groups, query: action.query } }

    case 'groups/itemFilterChanged':
      if (state.groups.itemFilter === action.filter) return state
      return { ...state, groups: { ...state.groups, itemFilter: action.filter } }

    case 'groups/laneChanged':
      if (state.groups.lane === action.lane) return state
      return { ...state, groups: { ...state.groups, lane: action.lane } }

    case 'groups/selected':
      if (state.groups.selectedId === action.id) return state
      return { ...state, groups: { ...state.groups, selectedId: action.id } }

    case 'groups/nameChanged':
      return {
        ...state,
        groups: {
          ...state.groups,
          nameDrafts: { ...state.groups.nameDrafts, [action.id]: action.name },
        },
      }

    case 'groups/draftChanged':
      return {
        ...state,
        groups: {
          ...state.groups,
          drafts: { ...state.groups.drafts, [action.id]: action.items },
        },
      }

    case 'groups/draftCleared': {
      const drafts = { ...state.groups.drafts }
      const nameDrafts = { ...state.groups.nameDrafts }
      const policyDrafts = { ...state.groups.policyDrafts }
      delete drafts[action.id]
      delete nameDrafts[action.id]
      delete policyDrafts[action.id]
      return { ...state, groups: { ...state.groups, drafts, nameDrafts, policyDrafts } }
    }

    case 'groups/policyChanged':
      return {
        ...state,
        groups: {
          ...state.groups,
          policyDrafts: { ...state.groups.policyDrafts, [action.id]: action.entries },
        },
      }

    case 'groups/policyPruned': {
      const current = { ...(state.groups.policyDrafts[action.id] ?? {}) }
      for (const key of action.keys) delete current[key]
      return {
        ...state,
        groups: {
          ...state.groups,
          policyDrafts: { ...state.groups.policyDrafts, [action.id]: current },
        },
      }
    }

    case 'groups/saved': {
      const drafts = { ...state.groups.drafts }
      const nameDrafts = { ...state.groups.nameDrafts }
      const policyDrafts = { ...state.groups.policyDrafts }
      delete drafts[action.id]
      delete nameDrafts[action.id]
      delete policyDrafts[action.id]
      return { ...state, groups: { ...state.groups, drafts, nameDrafts, policyDrafts } }
    }

    case 'skills/queryChanged':
      if (state.skills.query === action.query) return state
      return { ...state, skills: { ...state.skills, query: action.query } }

    case 'skills/filterChanged':
      if (state.skills.filter === action.filter) return state
      return { ...state, skills: { ...state.skills, filter: action.filter } }

    case 'skills/dshSourceChanged':
      if (state.skills.dshSourceFilter === action.source) return state
      return { ...state, skills: { ...state.skills, dshSourceFilter: action.source } }

    case 'skills/selected': {
      const current = state.skills.selected
      const same =
        current === action.selection ||
        (current !== null &&
          action.selection !== null &&
          current.kind === action.selection.kind &&
          current.name === action.selection.name)
      if (same) return state
      return { ...state, skills: { ...state.skills, selected: action.selection } }
    }

    case 'skills/dshLoading':
      return {
        ...state,
        catalog: {
          ...state.catalog,
          dshCatalog: {
            ...state.catalog.dshCatalog,
            status: 'loading',
            error: null,
          },
        },
      }

    case 'skills/dshLoaded': {
      // 宿主返回 errors 时是“读不到”，不是“目录为空”：保留错误并进入可重试的
      // 错误态，已读到的技能照常保留（部分失败不应丢掉已有数据）。
      const errors = action.result.errors
      const failed = errors.length > 0
      return {
        ...state,
        catalog: {
          ...state.catalog,
          dshSkills: action.result.skills,
          dshCatalog: {
            status: failed ? 'error' : 'ready',
            error: failed ? errors.join('；') : null,
            scannedAt: action.result.scannedAt,
            shadows: action.result.shadows,
            restricted: action.result.restricted,
          },
        },
      }
    }

    case 'skills/dshFailed':
      return {
        ...state,
        catalog: {
          ...state.catalog,
          dshCatalog: {
            ...state.catalog.dshCatalog,
            status: 'error',
            error: action.error,
          },
        },
      }

    case 'skills/textLoading':
      return {
        ...state,
        skills: {
          ...state.skills,
          texts: {
            ...state.skills.texts,
            [action.name]: { status: 'loading' },
          },
        },
      }

    case 'skills/textLoaded':
      return {
        ...state,
        skills: {
          ...state.skills,
          texts: {
            ...state.skills.texts,
            [action.name]: { status: 'ready', text: action.text, error: null },
          },
        },
      }

    case 'skills/textFailed':
      return {
        ...state,
        skills: {
          ...state.skills,
          texts: {
            ...state.skills.texts,
            [action.name]: { status: 'error', error: action.error },
          },
        },
      }

    case 'skills/docLoading':
      return {
        ...state,
        skills: {
          ...state.skills,
          dshDoc: { status: 'loading', name: action.name },
        },
      }

    case 'skills/docLoaded':
      return {
        ...state,
        skills: {
          ...state.skills,
          dshDoc: { status: 'ready', name: action.detail.name, detail: action.detail },
        },
      }

    case 'skills/docFailed':
      return {
        ...state,
        skills: {
          ...state.skills,
          dshDoc: { status: 'error', name: action.name, error: action.error },
        },
      }

    case 'skills/draftChanged':
      return {
        ...state,
        skills: {
          ...state.skills,
          drafts: { ...state.skills.drafts, [action.name]: action.draft },
        },
      }

    case 'skills/draftCleared': {
      if (!(action.name in state.skills.drafts)) return state
      const drafts = { ...state.skills.drafts }
      delete drafts[action.name]
      return { ...state, skills: { ...state.skills, drafts } }
    }

    case 'mcp/queryChanged':
      if (state.mcp.query === action.query) return state
      return { ...state, mcp: { ...state.mcp, query: action.query } }

    case 'mcp/selected':
      if (state.mcp.selectedKey === action.key) return state
      return { ...state, mcp: { ...state.mcp, selectedKey: action.key } }

    case 'mcp/formOpened':
      return {
        ...state,
        mcp: {
          ...state.mcp,
          selectedKey: action.mode === 'edit' ? action.key : state.mcp.selectedKey,
          form: { mode: action.mode, key: action.key },
        },
      }

    case 'mcp/formClosed':
      if (!state.mcp.form) return state
      return { ...state, mcp: { ...state.mcp, form: null } }

    case 'mcp/toolQueryChanged':
      return {
        ...state,
        mcp: {
          ...state.mcp,
          toolQueries: { ...state.mcp.toolQueries, [action.key]: action.query },
        },
      }

    case 'mcp/toolToggled': {
      const entry = state.catalog.mcpServers.find((item) => item.serverKey === action.key)
      if (!entry) return state
      const current = state.mcp.toolDrafts[action.key] ?? entry.tools
      const tools = current.map((tool) =>
        tool.name === action.tool ? { ...tool, on: action.on } : tool,
      )
      return {
        ...state,
        mcp: {
          ...state.mcp,
          toolDrafts: { ...state.mcp.toolDrafts, [action.key]: tools },
          filterDirty: { ...state.mcp.filterDirty, [action.key]: true },
        },
      }
    }

    case 'mcp/toolDraftLoaded':
      return {
        ...state,
        mcp: {
          ...state.mcp,
          toolDrafts: { ...state.mcp.toolDrafts, [action.key]: action.tools },
          filterDirty: { ...state.mcp.filterDirty, [action.key]: false },
        },
      }

    case 'mcp/toolDraftChanged':
      return {
        ...state,
        mcp: {
          ...state.mcp,
          toolDrafts: { ...state.mcp.toolDrafts, [action.key]: action.tools },
          filterDirty: { ...state.mcp.filterDirty, [action.key]: true },
        },
      }

    case 'mcp/toolsSaved': {
      const toolDrafts = { ...state.mcp.toolDrafts }
      delete toolDrafts[action.key]
      return {
        ...state,
        mcp: {
          ...state.mcp,
          toolDrafts,
          filterDirty: { ...state.mcp.filterDirty, [action.key]: false },
        },
      }
    }

    case 'mcp/testingStarted':
      return {
        ...state,
        mcp: {
          ...state.mcp,
          testing: { ...state.mcp.testing, [action.key]: action.requestId },
        },
      }

    case 'mcp/testDropped': {
      if (state.mcp.testing[action.key] !== action.requestId) return state
      const testing = { ...state.mcp.testing }
      delete testing[action.key]
      return { ...state, mcp: { ...state.mcp, testing } }
    }

    case 'mcp/tested': {
      // 迟到响应：该 serverKey 的测试已被新请求或作用域切换接管时丢弃。
      if (state.mcp.testing[action.key] !== action.requestId) return state
      const testing = { ...state.mcp.testing }
      delete testing[action.key]
      return {
        ...state,
        mcp: {
          ...state.mcp,
          testing,
          probes: {
            ...state.mcp.probes,
            [action.key]: { requestId: action.requestId, at: Date.now(), outcome: action.outcome },
          },
        },
      }
    }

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
