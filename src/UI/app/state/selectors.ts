/** 根状态的切片选择器。 */

import type { SectionRecord } from '../../../shared/types'
import type { McpState } from '../../features/mcp/state'
import type { PromptsState } from '../../features/prompts/state'
import type { SkillsState } from '../../features/skills/state'
import { scopeKey } from '../../shared/lib/scope'
import type { CatalogState, SessionState, UiState, WriteState } from './types'

export const selectScope = (state: SessionState) => state.scope
export const selectRevision = (state: SessionState) => state.bootstrap.revision
export const selectBootstrapStatus = (state: SessionState) => state.bootstrap.status
export const selectWorkspaces = (state: SessionState) => state.workspaces
export const selectCopy = (state: SessionState) => state.copy
export const selectContextWindow = (state: SessionState) => state.contextWindow
export const selectDiagnostics = (state: SessionState) => state.bootstrap.diagnostics

export const selectSections = (state: CatalogState) => state.sections
export const selectContexts = (state: CatalogState) =>
  state.sections.filter((section) => section.kind === 'context')
export const selectPromptSections = (state: CatalogState) =>
  state.sections.filter((section) => section.kind !== 'context')
export const selectMcpSections = (state: CatalogState) =>
  state.sections.filter((section) => section.kind === 'mcp-section')
export const selectTools = (state: CatalogState) => state.tools
export const selectCustoms = (state: CatalogState) => state.customs
export const selectSkills = (state: CatalogState) => state.skills
export const selectDshSkills = (state: CatalogState) => state.dshSkills
export const selectServers = (state: CatalogState) => state.servers
export const selectMcpServers = (state: CatalogState) => state.mcpServers
export const selectDshMcpServers = (state: CatalogState) => state.dshMcpServers
export const selectGroups = (state: CatalogState) => state.groups
export const selectDshCatalog = (state: CatalogState) => state.dshCatalog

export const selectDisabledPrompts = (state: PromptsState) => state.disabled
export const selectPromptQuery = (state: PromptsState) => state.query
export const selectMcpQuery = (state: McpState) => state.query
export const selectMcpSelectedKey = (state: McpState) => state.selectedKey
export const selectSkillFilter = (state: SkillsState) => state.filter
export const selectSkillSelected = (state: SkillsState) => state.selected
export const selectShowDsh = (state: SkillsState) => state.showDsh
export const selectDshSelection = (state: SkillsState) => state.dshSelection
export const selectUiTab = (state: UiState) => state.tab
export const selectUiDetail = (state: UiState) => state.detail
export const selectMainFocusRequest = (state: UiState) => state.mainFocusRequest
export const selectLastError = (state: UiState) => state.lastError
export const selectWritePending = (state: WriteState) => state.pending

export const selectActiveGroupId = (state: SessionState): string | undefined =>
  state.activeGroup[scopeKey(state.scope)]

export function selectActiveGroup(session: SessionState, catalog: CatalogState) {
  const id = selectActiveGroupId(session)
  if (!id) return null
  return catalog.groups.find((group) => group.id === id) ?? null
}

export function selectActiveGroupLabel(session: SessionState, catalog: CatalogState): string {
  const id = selectActiveGroupId(session)
  if (id === undefined) return '继承上层'
  if (id === '') return '不使用分组'
  return selectActiveGroup(session, catalog)?.name ?? id
}

export function selectCurrentWorkspace(state: SessionState) {
  if (state.scope.kind !== 'workspace') return null
  return state.workspaces.find((workspace) => workspace.id === state.scope.id) ?? null
}

export function selectPromptSectionsMatching(
  catalog: CatalogState,
  query: string,
): SectionRecord[] {
  const needle = query.trim().toLowerCase()
  const sections = selectPromptSections(catalog)
  if (!needle) return sections
  return sections.filter(
    (section) =>
      section.name.toLowerCase().includes(needle) ||
      section.source.toLowerCase().includes(needle) ||
      section.text.toLowerCase().includes(needle),
  )
}

export function selectServerNamesMatching(catalog: CatalogState, query: string): string[] {
  const needle = query.trim().toLowerCase()
  return selectServers(catalog)
    .filter(
      (server) =>
        !needle ||
        server.name.toLowerCase().includes(needle) ||
        server.label.toLowerCase().includes(needle) ||
        (server.url ?? '').toLowerCase().includes(needle) ||
        (server.command ?? '').toLowerCase().includes(needle),
    )
    .map((server) => server.name)
}

export interface CatalogCounts {
  promptSections: number
  contexts: number
  tools: number
  customs: number
  pluginSkills: number
  dshSkills: number
  servers: number
  connectedServers: number
  groups: number
}

export function selectCatalogCounts(catalog: CatalogState): CatalogCounts {
  return {
    promptSections: selectPromptSections(catalog).length,
    contexts: selectContexts(catalog).length,
    tools: catalog.tools.length,
    customs: catalog.customs.length,
    pluginSkills: catalog.skills.length,
    dshSkills: catalog.dshSkills.length,
    servers: catalog.mcpServers.length,
    connectedServers: catalog.mcpServers.filter((server) => server.health === 'ready').length,
    groups: catalog.groups.length,
  }
}
