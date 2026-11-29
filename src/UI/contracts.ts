// 唯一的跨层耦合面：模型 / 视图模型 / 视图之间共享的全部类型与接口。
// 任何一层新增对外能力，先在这里定义契约，再到各自实现里落地。

import type {
  CopiedSkillOrigin,
  DshSkill,
  DshSkillDetail,
  DshSkillDetailResult,
  PromptSectionView,
  SkillCatalogResult,
  SkillPolicyState,
  SkillSourceBackup,
  SkillSourceBackupsResult,
  SkillSourceRestoreResult,
  SkillSourceSaveResult,
  StoreLockClearResult,
  StoreLockInspection,
} from '../shared/types'

export type {
  CopiedSkillOrigin,
  DshSkill,
  DshSkillDetail,
  DshSkillDetailResult,
  PromptSectionView,
  SkillCatalogResult,
  SkillPolicyState,
  SkillSourceBackup,
  SkillSourceBackupsResult,
  SkillSourceRestoreResult,
  StoreLockClearResult,
  StoreLockInspection,
}

// ---------- 作用域与标签 ----------
export type ScopeKind = 'global' | 'workspace'

export interface Scope {
  kind: ScopeKind
  id?: string | null
}

export const SCOPE_LABEL: Record<ScopeKind, string> = {
  global: '全局',
  workspace: '工作区',
}

export const DSH_SOURCE_LABEL: Record<string, string> = {
  'user-dsh': '用户级 .dsh',
  'user-agents': '用户级 .agents',
  'project-dsh': '项目 .dsh',
  'project-agents': '项目 .agents',
  bundled: 'DSH 内置',
  runtime: '运行时注册',
  custom: '插件注册',
}

/** 不可停用来源的准确说明：project-dsh 可受控编辑，project-agents 才是 Git 只读。 */
export function dshSkillLockedLabel(source: string): string {
  if (source === 'project-dsh') return '项目 .dsh · 可受控编辑源文件 · 运行时不可停用'
  if (source === 'project-agents') return '项目 .agents · Git 管理只读 · 不可停用'
  if (source === 'runtime' || source.startsWith('dsh-csmm')) return '插件运行时 · 不可停用'
  return source
}

export type PageTab = 'prompt' | 'skill' | 'mcp' | 'manage'

export const PAGE_TABS: ReadonlyArray<{ id: PageTab; label: string }> = [
  { id: 'prompt', label: '提示词' },
  { id: 'skill', label: '技能' },
  { id: 'mcp', label: 'MCP' },
  { id: 'manage', label: '配置集与生效' },
]

export const KIND_LABEL: Record<GroupItemKind, string> = {
  section: '提示词段',
  mcp: 'MCP 服务器',
  skill: '技能',
  tool: '工具定义',
}

// ---------- 领域模型 ----------
export interface Workspace {
  id: string
  title: string
  path: string
  /** 陌生工作区在用户确认前处于受限状态；与 VS Code 的工作区信任提示对应。 */
  trusted: boolean
  /** 是否对应当前打开的工作区（用于左栏定位）。 */
  current?: boolean
}

export type SectionKind = 'section' | 'mcp-section' | 'context'

export interface Section {
  name: string
  source: string
  tokens: number
  kind: SectionKind
  text: string
  server?: string
}

/** 技能正文按需加载状态；快照只带元数据与 token 估算。 */
export type SkillTextStatus = 'idle' | 'loading' | 'error'

export interface SkillTextState {
  status: SkillTextStatus
  error?: string | null
}

export interface SkillTextLoadResult {
  ok: boolean
  texts: Record<string, string>
  missing: string[]
}

export interface Skill {
  name: string
  label: string
  scope: 'global' | 'workspace'
  wsId?: string
  bytes: number
  model: boolean
  user: boolean
  desc: string
  /** 正文；bootstrap 快照里没有，按需通过 ensureSkillText 加载。 */
  text?: string
  /** 快照里的正文 token 估算，供预算在正文未加载时使用。 */
  tokens?: number
  enabled?: boolean
  bundled?: boolean
  /** 复制自 DSH 技能时记录的上游快照；普通技能没有。 */
  copiedFrom?: CopiedSkillOrigin
}

export interface Tool {
  name: string
  on: boolean
}

export type Transport = 'stdio' | 'http'
export type AuthMode = 'none' | 'bearer' | 'oauth'
export type ServerStatus = 'connected' | 'disconnected' | 'error'

export interface ReconnectOptions {
  enabled: boolean
  initialDelayMs: number
  maxDelayMs: number
  maxAttempts: number
}

export interface McpServer {
  name: string
  label: string
  /** MCP 服务器按作用域定义：工作区同名定义覆盖全局定义。 */
  scope: 'global' | 'workspace'
  wsId?: string
  status: ServerStatus
  transport: Transport
  tokens: number
  auth: AuthMode
  oauth?: boolean
  enabled?: boolean
  tools: Tool[]
  instructions: string
  command?: string
  args?: string[]
  cwd?: string
  url?: string
  env?: Record<string, string>
  envKeys?: string[]
  headers?: Record<string, string>
  headerKeys?: string[]
  toolCallTimeoutMs?: number
  failOnStartupError?: boolean
  reconnect?: ReconnectOptions
  toolQ?: string
  filterDirty?: boolean
  testMsg?: string
  testing?: boolean
}

/** 添加 / 编辑 MCP 服务器窗口提交给视图模型的结构化表单。 */
export interface ServerFormInput {
  serverName: string
  transport: Transport
  command?: string
  args: string[]
  cwd?: string
  url?: string
  env: Record<string, string | null>
  headers: Record<string, string | null>
  authMode: AuthMode
  toolCallTimeoutMs: number
  failOnStartupError: boolean
  reconnect: ReconnectOptions
}

export type GroupItemKind = 'section' | 'mcp' | 'skill' | 'tool'

export interface GroupItem {
  kind: GroupItemKind
  name: string
}

export interface Group {
  id: string
  name: string
  scope: Scope
  enabled: boolean
  items: GroupItem[]
}

export interface CustomPrompt {
  id: string
  title: string
  scope: Scope
  text: string
  /** 默认启用；false 时不进入生效内容与预算。 */
  enabled?: boolean
}

export interface Meta {
  workspaces: Workspace[]
  sections: Section[]
}

// ---------- 视图状态 ----------
export interface Active {
  kind: 'group'
  id: string | null
}

/** 资源页各自保存一份选中项：切 tab 再回来仍停在原处。 */
export type PromptResourceKind = 'section' | 'context' | 'tool'

/** skill 引用可带 dsh 标记：同名插件技能与 DSH 注册表技能是两条独立记录。 */
export type ResourceRef =
  | { kind: PromptResourceKind; name: string }
  | { kind: 'skill'; name: string; dsh?: boolean; policyScope?: Scope }
  | { kind: 'mcp'; name: string }
  | { kind: 'custom'; id: string }

export type ResourceTab = 'prompt' | 'skill' | 'mcp'

export interface ResourceSelections {
  prompt: ResourceRef | null
  skill: ResourceRef | null
  mcp: ResourceRef | null
}

export type PromptDetailKind = 'section' | 'context' | 'tool'

/** 只读预览的解析结果；文本直接来自宿主装配结果，不再重新请求。 */
export interface PromptDetailView {
  name: string
  kind: PromptDetailKind
  source: string
  tokens: number
  text: string
}

export interface PromptCatalogEntry {
  name: string
  source: string
  tokens: number
}

/** 提示词页的只读目录：段 / 运行上下文 / 工具定义。 */
export interface PromptCatalog {
  sections: PromptCatalogEntry[]
  contexts: PromptCatalogEntry[]
  tools: PromptCatalogEntry[]
}

export type Detail =
  | { kind: 'skill' | 'mcp'; name: string }
  | { kind: 'prompt'; name: string; promptKind: PromptDetailKind }

export interface CustomDraft {
  name: string
  text: string
}

/** 插件技能的编辑草稿；name 只读，不在草稿里。 */
export interface SkillDraft {
  label: string
  desc: string
  text: string
  model: boolean
  user: boolean
}

/** DSH 工作区源文件的编辑状态；raw 是源编辑器的唯一文本来源。 */
export interface SkillSourceState {
  status: 'idle' | 'loading' | 'ready' | 'saving' | 'saved' | 'error' | 'conflict'
  name?: string
  raw?: string
  sha256?: string
  error?: string | null
  conflictSha?: string
}

export interface ToolOverride {
  [tool: string]: boolean
}

export interface Overrides {
  skill: Record<string, Record<string, boolean>>
  mcp: Record<string, Record<string, boolean>>
  tool: Record<string, Record<string, ToolOverride>>
}

export interface ToastItem {
  id: number
  msg: string
  undoLabel?: string
  /** 撤销要真正落盘：返回 Promise 时只有 resolve 才移除 toast。 */
  undo?: () => void | Promise<void>
}

export interface SkillAddModal {
  type: 'skillAdd'
}

export interface MigrateModal {
  type: 'migrate'
  target: string
  checked: string[]
}

export interface ServerFormModal {
  type: 'serverForm'
  /** 正在编辑的服务器名；空串 = 新建。 */
  editing: string
  error?: string | null
}

export interface RawModal {
  type: 'raw'
  serverName: string
  text: string
}

/** 打开陌生工作区时的一次性信任提示。 */
export interface WorkspaceTrustModal {
  type: 'workspaceTrust'
  wsId: string
}

/** 一次要写入当前作用域的 DSH 技能开关策略。 */
export interface SkillPolicyEntry {
  name: string
  source: string
  state: SkillPolicyState
}

/** 批量保存策略的结果：已确认落盘的条目 + 首个失败原因。 */
export interface PolicySaveResult {
  saved: SkillPolicyEntry[]
  error: string | null
}

/** 从编辑器直接设为生效时携带的未保存名称。 */
export interface GroupActivationInput {
  name?: string
}

/** 写入 DSH 技能策略前的确认；next='inherit' 表示删除本层覆盖。 */
export interface DshPolicyConfirmModal {
  type: 'dshPolicyConfirm'
  name: string
  source: string
  next: 'on' | 'off' | 'inherit'
}

/** 写入 DSH 工作区源文件前的确认；before/after 是打开确认层时的快照。 */
export interface DshSourceSaveModal {
  type: 'dshSourceSave'
  name: string
  /** DSH 注册表给出的真实路径；缺失时确认层必须明确说明。 */
  path?: string
  before: string
  after: string
}

/** 把工作区里的继承技能改为写入全局定义前的确认。 */
export interface SkillGlobalSaveModal {
  type: 'skillGlobalSave'
  name: string
}

export interface GroupActivateModal {
  type: 'groupActivate'
  groupId: string
  name?: string
  /** 与生效一起提交的技能开关草稿；全部写成功后才切换生效指针。 */
  policies?: SkillPolicyEntry[]
}

export type ModalState =
  | SkillAddModal
  | MigrateModal
  | ServerFormModal
  | RawModal
  | WorkspaceTrustModal
  | GroupActivateModal
  | DshPolicyConfirmModal
  | DshSourceSaveModal
  | SkillGlobalSaveModal
  | { type: 'storeLocks' }

/** 存储锁诊断面板；absent 也作为一行返回，便于说明全局/工作区两个位置。 */
export interface StoreLocksState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  locks: StoreLockInspection[]
  error?: string | null
  clearingKey?: string | null
}

/** 宿主技能注册表的只读目录。 */
export interface SkillCatalogState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  result?: SkillCatalogResult
  error?: string | null
}

/** 按来源（具体 source 优先；通用 source 回退 provider）分组的 DSH 技能。 */
export interface DshSkillGroup {
  key: string
  label: string
  skills: DshSkill[]
}

/** 选中 DSH 技能后按需加载的正文。 */
export interface SkillDocState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  name?: string
  detail?: DshSkillDetail
  error?: string | null
}

export type ModalPatch = Partial<
  Omit<MigrateModal, 'type'> & Omit<ServerFormModal, 'type'> & Omit<RawModal, 'type'>
>

export interface CopyStrings {
  skillDir: string
  refreshServers: string
  newSkillText: string
  newSkillDesc: string
  oauthOn: string
  oauthOff: string
  serverSaved: string
  rawSaved: string
  formTesting: string
  restart: string
  configEdit: string
  toolSaved: string
  appTag: string
  scopeHint: string
}

export type SkillFilter = 'all' | 'disabled' | 'override'

export interface AppState {
  scope: Scope
  active: Active
  detail: Detail | null
  tab: PageTab
  selected: ResourceSelections
  /** 从资源页跳转到配置集编辑器后，一次性定位到某个成员。 */
  groupFocus: { kind: GroupItemKind; name: string; nonce: number } | null
  saved: Record<string, string>
  activeGroup: Record<string, string>
  overrides: Overrides
  groups: Group[]
  customs: CustomPrompt[]
  skills: Skill[]
  servers: McpServer[]
  catalog: SkillCatalogState
  dshDoc: SkillDocState
  skillSel: string[]
  /** 技能页筛选：全部 / 已停用 / 本层覆盖。 */
  skillFilter: SkillFilter
  /** DSH 技能来源筛选：all 或 dshSourceOptions 返回的来源标签。 */
  dshSourceFilter: string
  /** DSH 批量复制勾选。 */
  dshSel: string[]
  /** 顶部「存储锁」诊断面板。 */
  storeLocks: StoreLocksState
  q: { skill?: string; mcp?: string }
  showPlugin: boolean
  skDelConfirm: string | null
  mcpDelConfirm: string | null
  drafts: Record<string, GroupItem[] | CustomDraft>
  /** 分组名称草稿，按 selectors.draftId 索引；保存/生效成功后才清除。 */
  groupNameDrafts: Record<string, string>
  /** DSH 技能策略草稿，按 selectors.draftId 索引；内层键同 policyDraftKey。 */
  groupPolicyDrafts: Record<string, Record<string, SkillPolicyEntry>>
  /** 插件技能编辑草稿，按技能名索引；与组/自定义提示词草稿分开。 */
  skillDrafts: Record<string, SkillDraft>
  /** 插件技能正文按技能名记录的加载状态。 */
  skillText: Record<string, SkillTextState>
  /** 当前 DSH 源文件编辑状态。 */
  sourceState: SkillSourceState
  modal: ModalState | null
  toasts: ToastItem[]
  /** DSH 宿主实际组装出的提示词段（只读，来自 systemPrompt.assemble）。 */
  disabledPrompts: string[]
  contextWindow: number
  dshPrompts: PromptSectionView[]
  dshPromptsState: 'idle' | 'loading' | 'ready' | 'error'
  dshPromptsError: string | null
  meta: Meta
  copy: CopyStrings
}

// ---------- 数据来源（Mock / 真实宿主）----------
export interface Bootstrap {
  workspaces: Workspace[]
  sections: Section[]
  skills: Skill[]
  servers: McpServer[]
  groups: Group[]
  customs: CustomPrompt[]
  activeGroup: Record<string, string>
  disabledPrompts: string[]
  /** Model context window of the last conversation, when known. */
  contextWindow?: number
  copy: CopyStrings
}

export interface ConnectionOutcome {
  status: ServerStatus
  tools: Tool[]
  message: string
  toast: string
}

/** 视图模型只依赖此端口；真实宿主或测试替身都实现它。 */
export interface HostPort {
  bootstrap(): Bootstrap
  testConnection(server: McpServer): Promise<ConnectionOutcome>
  /** 读取指定作用域的读模型；工作区需要提供落盘根目录。 */
  load?(scope: Scope, workspaceRoot?: string): Promise<Bootstrap>
  /** 提交一条写命令；完成后视图模型会重新拉取读模型。 */
  send?(command: Record<string, unknown>, workspaceRoot?: string): Promise<void>
  /** 读取宿主当前注册并组装出的提示词段/运行上下文（只读）。 */
  listPrompts?(sessionId?: string, presetId?: string): Promise<PromptSectionView[]>
  /** 只读读取 DSH 技能注册表；不导入、不写文件。 */
  listDshSkills?(scope?: Scope): Promise<SkillCatalogResult>
  /** 只读读取插件技能正文；未加载的正文不随 bootstrap 下发。 */
  getSkillTexts?(names: string[], scope?: Scope): Promise<{ texts: Record<string, string>; missing: string[] }>
  /** 按需读取一个 DSH 技能的正文；只读。 */
  getDshSkill?(name: string, scope?: Scope): Promise<DshSkillDetailResult>
  /** 保存工作区源技能；scope 必须是带 id 的 workspace。 */
  saveDshSkillSource?(name: string, text: string, expectedSha256: string, scope: Scope): Promise<SkillSourceSaveResult>
  /** 列出某个工作区源技能自己的历史备份。 */
  listDshSkillBackups?(name: string, scope: Scope): Promise<SkillSourceBackupsResult>
  /** 恢复一个历史备份；expectedSha256 是当前正文的 SHA-256，用于 CAS。 */
  restoreDshSkillBackup?(name: string, file: string, expectedSha256: string, scope: Scope): Promise<SkillSourceRestoreResult>
  /** 只读诊断全局与当前工作区的 store 锁。 */
  listStoreLocks?(scope?: Scope): Promise<StoreLockInspection[]>
  /** 清除残留锁；expectedFingerprint 由上一次 listStoreLocks 返回。 */
  clearStoreLock?(kind: 'global' | 'workspace', id: string | undefined, expectedFingerprint: string): Promise<StoreLockClearResult>
}

// ---------- 派生数据 ----------
export interface WinningLayer {
  sc: Scope
  group: Group | null
  customs: CustomPrompt[]
  inherited: boolean
  depth: number
}

export interface CoveredLayers {
  winner: WinningLayer
  covered: Array<{ sc: Scope; group: Group }>
}

export interface EffectiveItems {
  section: Set<string>
  mcp: Set<string>
  skill: Set<string>
  tool: Set<string>
}

export interface BudgetBreakdown {
  context: number
  section: number
  skill: number
  mcp: number
  tool: number
  custom: number
  total: number
  counts: Record<GroupItemKind, number>
}

export interface DshCatalogSummary {
  total: number
  enabled: number
  /** 仅名称/描述/何时使用的 token 估算，不含正文。 */
  tokens: number
}

export interface Selectors {
  scopeKey(scope: Scope): string
  sameScope(a: Scope, b: Scope): boolean
  draftId(group: Group): string
  formatKB(bytes: number): number
  tokenEstimate(text: string): number
  currentWsId(scope: Scope, meta: Meta): string | null
  skillVisible(skill: Skill, scope: Scope, meta: Meta): boolean
  isRestricted(state: AppState): boolean
  chainFor(scope: Scope, meta: Meta): Scope[]
  groupsOf(groups: Group[], scope: Scope, meta: Meta): Group[]
  customsOf(customs: CustomPrompt[], scope: Scope, meta: Meta): CustomPrompt[]
  hasItem(list: GroupItem[], kind: GroupItemKind, name: string): boolean
  scopeTitle(scope: Scope | null | undefined, meta: Meta): string
  scopeCrumb(scope: Scope, meta: Meta): string
  groupCounts(group: Group): Record<GroupItemKind, number>
  groupTokens(group: Pick<Group, 'items'>, state: AppState): number
  winningLayer(state: AppState): WinningLayer
  coveredLayers(state: AppState): CoveredLayers
  effectiveItems(state: AppState): EffectiveItems | null
  denyCountFor(state: AppState): number
  shadowCountFor(state: AppState): number
  filteredSkills(state: AppState): Skill[]
  /** 宿主注册的 DSH 技能；同名插件技能也保留（页面标注遮蔽关系），并遵守插件开关。 */
  visibleDshSkills(state: AppState): DshSkill[]
  /** 该 DSH 技能是否被同名插件技能遮蔽（注册表条目仍存在）。 */
  isDshShadowed(state: AppState, name: string): boolean
  /** 在 visibleDshSkills 基础上按搜索词过滤。 */
  filteredDshSkills(state: AppState): DshSkill[]
  groupDshSkills(skills: DshSkill[]): DshSkillGroup[]
  /** 技能页可见的 DSH 技能，按来源分组。 */
  dshSkillGroups(state: AppState): DshSkillGroup[]
  /** 当前可见 DSH 目录的计数与元数据 token 估算；不受筛选/搜索影响。 */
  dshCatalogSummary(state: AppState): DshCatalogSummary
  /** 当前可见 DSH 技能的来源标签，去重并排序；不含 all。 */
  dshSourceOptions(state: AppState): string[]
  filteredServers(state: AppState): McpServer[]
  /** 按名字读取一条 DSH 技能，不受搜索与插件开关影响。 */
  dshSkill(state: AppState, name: string): DshSkill | undefined
  /** 当前作用域链里可用的技能 / MCP 定义；工作区同名定义覆盖全局。 */
  resolvedSkill(state: AppState, name: string | null | undefined): Skill | undefined
  resolvedServer(state: AppState, name: string | null | undefined): McpServer | undefined
  /** 提示词段 / 运行上下文 / 工具定义的只读全文；宿主未返回时 undefined。 */
  resolvePromptDetail(state: AppState, name: string, kind: PromptDetailKind): PromptDetailView | undefined
  /** 提示词页的只读目录；自有段优先于同名 DSH 注册段。 */
  promptCatalog(state: AppState): PromptCatalog
  /** 当前 tab 对应的资源选中项；分组与生效页为 null。 */
  currentResource(state: AppState): ResourceRef | null
  visibleSkills(state: AppState): Skill[]
  visibleServers(state: AppState): McpServer[]
  isTrustedWorkspace(meta: Meta, wsId: string | null | undefined): boolean
  groupSources(meta: Meta): string[]
  currentGroup(state: AppState): Group | null
  /** 只返回当前作用域本层的生效组；继承自全局时返回 null。 */
  localCurrentGroup(state: AppState): Group | null
  skillDraft(state: AppState, name: string): SkillDraft | null
  skillDirty(state: AppState, name: string): boolean
  /** 是否有真正偏离已落盘记录的插件技能草稿。 */
  hasUnsavedSkillEdits(state: AppState): boolean
  /** 源编辑器是否有未落盘文本（与已加载详情不同，或只有 raw 没有详情）。 */
  hasUnsavedSourceEdit(state: AppState): boolean
  effSkillEnabled(state: AppState, name: string, skipKey?: string): boolean
  effServerEnabled(state: AppState, name: string, skipKey?: string): boolean
  effToolOn(state: AppState, server: string, tool: string, skipKey?: string): boolean
  itemsTokens(items: GroupItem[], state: AppState): number
  budgetBreakdown(state: AppState, groupOverride?: Group | null): BudgetBreakdown
  mergedTotal(state: AppState): number
}

// ---------- 视图模型对视图暴露的命令 ----------
export interface Actions {
  /** 切换作用域；有未保存的技能/源文件编辑时先提示，discard=true 才真正放弃。 */
  setScope(scope: Scope, discard?: boolean): void
  setTab(tab: PageTab): void
  setActive(kind: 'group', id: string | null): void
  /**
   * 保存未落盘的名称 / 成员与技能开关，全部成功后才设为生效。
   * 任一步失败都不切换生效指针；返回是否真的切成了。
   */
  setEffectiveGroup(id: string, input?: GroupActivationInput, policies?: SkillPolicyEntry[]): Promise<boolean>
  /** 确认空配置集 / 空工具名单的启用；同样等写完再切换。 */
  confirmActivateGroup(id: string): Promise<boolean>
  /** 从资源页跳到配置集编辑器，定位到某个成员。 */
  editInGroup(kind: GroupItemKind, name: string): void
  clearGroupFocus(): void
  /** 删除本层映射，回到「继承上层」。 */
  inheritGroup(): void
  /** 显式声明本层不使用任何分组，阻断继承。 */
  setNone(): void
  openDetail(detail: Detail): void
  closeDetail(): void
  selectResource(ref: ResourceRef, discard?: boolean): void
  newGroup(): void
  newCustom(): void
  setQuery(field: 'skill' | 'mcp', value: string): void
  setSkillFilter(filter: SkillFilter): void
  setDshSourceFilter(source: string): void
  toggleDshCheck(name: string): void
  setDshCheck(names: string[]): void
  setToolQuery(name: string, value: string): void
  toggleSkillCheck(name: string): void
  setSkillSel(names: string[]): void
  setShowPlugin(value: boolean): void
  ensureDraft(group: Group): void
  toggleDraftCheck(group: Group, kind: GroupItemKind, name: string): void
  addDraftItem(group: Group, kind: GroupItemKind, name: string): void
  /** 保存配置集；返回 commit 是否成功（失败时草稿保留）。 */
  saveGroup(group: Group, name: string): Promise<boolean>
  revertGroup(group: Group): void
  /** 记录分组名称草稿；保存或生效全部成功后才由对应 action 清除。 */
  setGroupNameDraft(group: Group, name: string): void
  /** 记录 DSH 策略草稿；savePolicies 只清除确认落盘的条目。 */
  setGroupPolicyDraft(group: Group, drafts: Record<string, SkillPolicyEntry>): void
  setCustomDraft(id: string, name: string, text: string): void
  /** 保存自定义提示词；返回 commit 是否成功（失败时草稿保留）。 */
  saveCustom(custom: CustomPrompt, name: string, text: string): Promise<boolean>
  revertCustom(custom: CustomPrompt): void
  setSkillDraft(name: string, patch: Partial<SkillDraft>): void
  setDshSourceText(text: string): void
  revertSkill(name: string): void
  saveSkill(name: string, target?: 'global'): Promise<boolean>
  /** 确保一个插件技能正文已加载；失败时不改写成空正文。 */
  ensureSkillText(name: string): Promise<SkillTextLoadResult>
  /** 批量确保插件技能正文已加载；同作用域同技能的并发请求合并。 */
  ensureSkillTexts(names: string[]): Promise<SkillTextLoadResult>
  /** 复制一个 DSH 技能；quiet 时不发单条提示，返回是否成功。 */
  copyDshSkillToWorkspace(name: string, quiet?: boolean): Promise<boolean>
  /** 按去重后的顺序批量复制；单个失败不中断。 */
  copyDshSkillsToWorkspace(names: string[]): Promise<void>
  /** 提交源文件写入；返回是否真的落盘，调用方据此决定是否关闭确认层。 */
  saveDshSkillSource(name: string, text: string): Promise<boolean>
  reloadDshSkillSource(name: string): Promise<void>
  /** 读取当前工作区源技能的历史备份；失败抛出宿主错误。 */
  listDshSkillBackups(name: string): Promise<SkillSourceBackupsResult>
  /** 用当前详情 SHA 做 CAS，恢复一个历史备份；失败返回可展示原因。 */
  restoreDshSkillBackup(name: string, file: string): Promise<{ ok: boolean; error?: string }>
  retryGroupAppend(name: string): Promise<void>
  toggleCustom(id: string): void
  deleteItem(item: Group | CustomPrompt, kind: 'group' | 'custom'): Promise<void>
  toggleSkill(name: string): void
  setSkDelConfirm(name: string | null): void
  deleteSkill(name: string): Promise<void>
  moveSkill(name: string, target: 'global' | 'workspace'): void
  openSkillDir(): void
  addSkillsFromFiles(files: FileList | File[] | null, fromFolder: boolean): Promise<void>
  /** 读取 DSH 技能注册表；扫描结果在技能页内联显示。 */
  loadDshSkills(): void
  /** 写入一个 DSH 技能的当前作用域策略；inherit 表示删除本层覆盖。 */
  setDshSkillPolicy(name: string, source: string, state: 'on' | 'off' | 'inherit'): Promise<boolean>
  /** 批量写入 DSH 技能的当前作用域策略；inherit 表示删除本层覆盖。 */
  setDshSkillPolicies(entries: Array<{ name: string; source: string }>, state: 'on' | 'off' | 'inherit'): Promise<boolean>
  /** 按条目自带的状态批量写入策略；逐条报告哪些已经落盘。 */
  savePolicies(entries: SkillPolicyEntry[], groupKey?: string): Promise<PolicySaveResult>
  /** 打开 DSH 策略确认；详情绑定其他作用域时拒绝，避免把策略写错作用域。 */
  openDshPolicyConfirm(name: string, source: string, next: 'on' | 'off' | 'inherit'): void
  /** 打开「改为全局保存」确认；确认前不发送任何写命令。 */
  openSkillGlobalSave(name: string): void
  /** 打开顶部「存储锁」面板并加载当前全局/工作区锁状态。 */
  openStoreLocks(): void
  /** 重新读取锁状态；scope 已切换时不会覆盖新作用域。 */
  refreshStoreLocks(): Promise<void>
  /** 二次确认后清理一个可清理的残留锁；失败时保留面板内容。 */
  clearStoreLock(lock: StoreLockInspection): Promise<boolean>
  /** 按需读取一个 DSH 技能的正文。 */
  loadDshSkill(name: string, force?: boolean): void
  refreshServers(): void
  toggleTool(serverName: string, toolName: string, on: boolean): void
  setAllTools(serverName: string, on: boolean, names: string[]): void
  saveToolList(serverName: string): void
  testConnection(name: string): void
  toggleMcp(name: string): void
  oauthToggle(name: string): void
  deleteMcp(name: string): Promise<void>
  setMcpDelConfirm(name: string | null): void
  restartConnection(): void
  openModal(modal: ModalState): void
  closeModal(): void
  updateModal(patch: ModalPatch): void
  openSkillAdd(): void
  openMigrate(preselect: string[]): void
  /** 把选中的技能逐条复制到目标工作区；逐条统计成功与失败。 */
  runMigrate(): Promise<void>
  openServerForm(server: McpServer | null, isNew: boolean): void
  saveServer(input: ServerFormInput, editing: string): void
  openRaw(server: McpServer): void
  rawSave(): void
  /** 读取 DSH 宿主实际注册并组装的提示词段（只读）。 */
  loadDshPrompts(): void
  toggleDshPrompt(name: string, disabled: boolean): void
  trustWorkspace(wsId: string): Promise<boolean>
  /** 撤销已信任工作区；trust.set 落盘成功后才同步本地受限态。 */
  revokeWorkspaceTrust(wsId: string): Promise<boolean>
  declineTrust(wsId: string): void
  removeToast(id: number): void
  /** 执行撤销并落盘；失败时保留 toast 并提示原因。 */
  runToastUndo(toast: ToastItem): Promise<void>
  toast(message: string): void
}

export interface AppViewModel {
  state: AppState
  actions: Actions
  selectors: Selectors
}
