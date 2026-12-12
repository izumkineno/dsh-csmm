/** 根状态、动作与切片类型。 */

import type {
  CommandInput,
  CopyStrings,
  Diagnostic,
  DshSkill,
  DshSkillDetail,
  GroupItemKind,
  GroupItemRecord,
  GroupRecord,
  HostMcpServer,
  McpProbeOutcome,
  McpServerEntry,
  McpServerRecord,
  PromptSectionView,
  ToolRecord,
  Scope,
  SectionRecord,
  SkillCatalogResult,
  SkillSummary,
  Snapshot,
  StoreLockInspection,
  WorkspaceRecord,
  CustomPromptRecord,
} from '../../../shared/types'
import type { GroupItemFilter, GroupLane, GroupsState } from '../../features/groups/state'
import type { McpState } from '../../features/mcp/state'
import type { PreviewState } from '../../features/preview/state'
import type {
  CustomDraft,
  PromptDetailKind,
  PromptFilter,
  PromptSelection,
  PromptsState,
} from '../../features/prompts/state'
import type {
  SkillDraft,
  SkillFilter,
  SkillPolicyEntry,
  SkillSelection,
  SkillsState,
} from '../../features/skills/state'

export type PageTab = 'prompt' | 'skill' | 'mcp' | 'manage'

export interface DshCatalogState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  error: string | null
  scannedAt?: string
  shadows?: { name: string; source: string }[]
  restricted?: boolean
}

export interface CatalogState {
  /** 宿主快照里的全部 section/context；按 kind 在 selector 里拆分。 */
  sections: SectionRecord[]
  /** 运行时装配出的工具定义；旧 UI 的 listPrompts 结果。 */
  tools: PromptSectionView[]
  customs: CustomPromptRecord[]
  skills: SkillSummary[]
  dshSkills: DshSkill[]
  dshCatalog: DshCatalogState
  /** 配置集/技能页仍按记录使用；MCP 页的身份来源是 mcpServers。 */
  servers: McpServerRecord[]
  /** Bootstrap.mcpServers：同名 global/workspace 各一条，带 serverKey。 */
  mcpServers: McpServerEntry[]
  /** Bootstrap.dshMcpServers：宿主已配置/注册的服务器只读视图。 */
  dshMcpServers: HostMcpServer[]
  groups: GroupRecord[]
}

export interface ToolOverride {
  [tool: string]: boolean
}

export interface Overrides {
  skill: Record<string, Record<string, boolean>>
  mcp: Record<string, Record<string, boolean>>
  tool: Record<string, Record<string, ToolOverride>>
}

export interface SessionBootstrapState {
  request?: symbol
  status: 'idle' | 'loading' | 'ready' | 'error'
  revision: number
  error: string | null
  diagnostics: Diagnostic[]
}

export interface StoreLocksState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  locks: StoreLockInspection[]
  error: string | null
  clearingKey: string | null
}

export interface LivePromptsState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  prompts: PromptSectionView[]
  error: string | null
}

export interface SessionState {
  scope: Scope
  workspaces: WorkspaceRecord[]
  activeGroup: Record<string, string>
  overrides: Overrides
  storeLocks: StoreLocksState
  livePrompts: LivePromptsState
  contextWindow?: number
  bootstrap: SessionBootstrapState
  copy: CopyStrings | null
}

export type DetailRef =
  | { kind: 'prompt'; name: string; promptKind: PromptDetailKind }
  | { kind: 'skill' | 'mcp'; name: string }

export interface UiState {
  tab: PageTab
  detail: DetailRef | null
  /** 每次导航完成自增，供主区容器把焦点移回标题。 */
  mainFocusRequest: number
  navDrawerOpen: boolean
  lastError: string | null
}

export interface CommandFailure {
  index: number
  command: CommandInput
  error: string
}

export interface CommandResult {
  applied: number
  failed: CommandFailure[]
  scopeChanged: boolean
}

export interface WriteState {
  pending: number
  lastResult: CommandResult | null
  lastError: string | null
}

export interface AppState {
  session: SessionState
  catalog: CatalogState
  prompts: PromptsState
  skills: SkillsState
  mcp: McpState
  groups: GroupsState
  preview: PreviewState
  ui: UiState
  write: WriteState
}

export type AppAction =
  | { type: 'bootstrap/loading'; request?: symbol }
  | { type: 'bootstrap/loaded'; snapshot: Snapshot; scope: Scope; request?: symbol }
  | { type: 'bootstrap/failed'; error: string; request?: symbol }
  | { type: 'scope/changed'; scope: Scope }
  | { type: 'ui/tabChanged'; tab: PageTab }
  | { type: 'ui/detailChanged'; detail: DetailRef | null }
  | { type: 'ui/focusRequested' }
  | { type: 'ui/drawerChanged'; open: boolean }
  | { type: 'ui/errorRaised'; error: string }
  | { type: 'prompts/queryChanged'; query: string }
  | { type: 'prompts/filterChanged'; filter: PromptFilter }
  | { type: 'prompts/selected'; selection: PromptSelection | null }
  | { type: 'prompts/draftChanged'; draft: CustomDraft }
  | { type: 'prompts/draftCleared' }
  | { type: 'prompts/liveLoading' }
  | { type: 'prompts/liveLoaded'; prompts: PromptSectionView[] }
  | { type: 'prompts/liveFailed'; error: string }
  | { type: 'groups/focusItem'; item: { kind: GroupItemKind; name: string } | null }
  | { type: 'groups/queryChanged'; query: string }
  | { type: 'groups/itemFilterChanged'; filter: GroupItemFilter }
  | { type: 'groups/laneChanged'; lane: GroupLane }
  | { type: 'groups/selected'; id: string | null }
  | { type: 'groups/nameChanged'; id: string; name: string }
  | { type: 'groups/draftChanged'; id: string; items: GroupItemRecord[] }
  | { type: 'groups/draftCleared'; id: string }
  | { type: 'groups/policyChanged'; id: string; entries: Record<string, SkillPolicyEntry> }
  | { type: 'groups/policyPruned'; id: string; keys: string[] }
  | { type: 'groups/saved'; id: string }
  | { type: 'skills/queryChanged'; query: string }
  | { type: 'skills/filterChanged'; filter: SkillFilter }
  | { type: 'skills/dshSourceChanged'; source: string }
  | { type: 'skills/selected'; selection: SkillSelection | null }
  | { type: 'skills/dshLoading' }
  | { type: 'skills/dshLoaded'; result: SkillCatalogResult }
  | { type: 'skills/dshFailed'; error: string }
  | { type: 'skills/textLoading'; name: string }
  | { type: 'skills/textLoaded'; name: string; text: string }
  | { type: 'skills/textFailed'; name: string; error: string }
  | { type: 'skills/docLoading'; name: string }
  | { type: 'skills/docLoaded'; detail: DshSkillDetail }
  | { type: 'skills/docFailed'; name: string; error: string }
  | { type: 'skills/draftChanged'; name: string; draft: SkillDraft }
  | { type: 'skills/draftCleared'; name: string }
  | { type: 'mcp/queryChanged'; query: string }
  | { type: 'mcp/selected'; key: string | null }
  | { type: 'mcp/formOpened'; mode: 'create' | 'edit'; key: string | null }
  | { type: 'mcp/formClosed' }
  | { type: 'mcp/toolQueryChanged'; key: string; query: string }
  | { type: 'mcp/toolToggled'; key: string; tool: string; on: boolean }
  | { type: 'mcp/toolDraftLoaded'; key: string; tools: ToolRecord[] }
  | { type: 'mcp/toolDraftChanged'; key: string; tools: ToolRecord[] }
  | { type: 'mcp/toolsSaved'; key: string }
  | { type: 'mcp/testingStarted'; key: string; requestId: number }
  | { type: 'mcp/tested'; key: string; requestId: number; outcome: McpProbeOutcome }
  | { type: 'mcp/testDropped'; key: string; requestId: number }
  | { type: 'write/started' }
  | { type: 'write/succeeded'; result: CommandResult }
  | { type: 'write/failed'; error: string }
