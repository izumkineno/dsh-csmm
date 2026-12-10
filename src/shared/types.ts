/** host、RPC 与 UI 共享的领域类型。 */

import type { IssueCode, IssueSeverity } from './issues'

export type ScopeKind = 'global' | 'workspace'

export interface Scope {
  kind: ScopeKind
  id?: string | null
}

export interface WorkspaceRecord {
  id: string
  title: string
  path: string
  trusted: boolean
  current?: boolean
}

export type SectionKind = 'section' | 'mcp-section' | 'context'

export interface SectionRecord {
  name: string
  source: string
  tokens: number
  kind: SectionKind
  text: string
  server?: string
}

export type SkillPolicyState = 'on' | 'off'
export type SkillPolicyInput = SkillPolicyState | 'inherit'

/** 某个 DSH 注册技能在单个作用域内的停用记录，以 source + name 为键。 */
export interface SkillPolicyRecord {
  name: string
  source: string
  scope: Scope
  cwd?: string
  state: SkillPolicyState
}

/** 复制 DSH 技能时记录的上游快照；只用于溯源，不代表副本会跟随上游更新。 */
export interface CopiedSkillOrigin {
  from: 'global' | 'workspace'
  name: string
  source?: string
  sha256?: string
  at: string
}

export interface SkillRecord {
  name: string
  label: string
  scope: 'global' | 'workspace'
  wsId?: string
  bytes: number
  model: boolean
  user: boolean
  desc: string
  /** 何时使用该技能的提示；供 materialize 透传给 DSH 注册表。 */
  whenToUse?: string
  text: string
  enabled?: boolean
  bundled?: boolean
  /** 由 DSH 技能复制而来时的来源快照；普通技能没有。 */
  copiedFrom?: CopiedSkillOrigin
}

/** 快照里的技能元数据；正文按需通过 skillTexts 读取。 */
export interface SkillSummary extends Omit<SkillRecord, 'text'> {
  /** 正文 token 估算；正文本身不随快照下发。 */
  tokens: number
}

export interface SkillTextsResult {
  texts: Record<string, string>
  missing: string[]
}

/** DSH 技能注册表中的一个技能。 */
export interface DshSkill {
  name: string
  description: string
  whenToUse?: string
  source: string
  provider: string
  path?: string
  /** 模型是否可以调用该技能。 */
  model: boolean
  /** 用户是否可以调用该技能。 */
  user: boolean
  /** 全局注册表层，或请求工作区的项目层。 */
  origin: 'global' | 'workspace'
  /** 1-6 的根优先级：项目 .dsh、项目 .agents、自定义、用户 .dsh、用户 .agents、内置。 */
  rootPriority: number
  rootLabel: string
  /** 项目技能与插件自有技能不能在运行时停用。 */
  canDisable: boolean
  /** 请求作用域内的生效策略。 */
  policy: SkillPolicyState
  /** 生效策略的来源。 */
  policyFrom: 'workspace' | 'global' | 'default'
  /** 该技能被生效策略遮蔽时为 true。 */
  disabled: boolean
}

/** 一个 DSH 技能；指令正文按需加载。 */
export interface DshSkillDetail extends DshSkill {
  /** 注册表提供的 Markdown 正文（已去掉 frontmatter）。 */
  content: string
  /** 文件原文；散装注册或不可读文件时为 undefined。 */
  raw?: string
  /** 源文件字节的 SHA-256 十六进制；没有 raw 时为 undefined。 */
  sha256?: string
}

/** 工作区源技能的原文件保存请求。 */
export interface SkillSourceSaveInput {
  skillName: string
  scope: Scope
  /** 用户编辑后的完整 SKILL.md 原文（含 frontmatter）。 */
  text: string
  /** 读取时拿到的源文件 SHA-256；用于检测并发修改。 */
  expectedSha256: string
}

export interface SkillSourceSaveResult {
  path: string
  sha256: string
}

/** 一个可恢复的 SKILL.md 历史备份（正文按需读取）。 */
export interface SkillSourceBackup {
  /** 备份目录内的文件名（不含路径）。 */
  file: string
  bytes: number
  /** ISO 时间戳。 */
  modifiedAt: string
  /** 备份正文 SHA-256 的前 8 位十六进制。 */
  contentSha256Prefix: string
}

export interface SkillSourceBackupsResult {
  backups: SkillSourceBackup[]
  /** 无法读取的条目；不影响其余备份。 */
  errors: string[]
}

export interface SkillSourceRestoreResult {
  path: string
  sha256: string
  text: string
}

export interface DshSkillDetailResult {
  skill?: DshSkillDetail
  errors: string[]
  /** 请求的工作区未受信任，因此只读取了全局层。 */
  restricted?: boolean
}

/** 本插件为遮蔽已停用技能而创建的 DSH 注册表条目。 */
export interface SkillCatalogShadow {
  name: string
  source: string
}

/** DSH 自身为某个作用域注册的技能的只读视图。 */
export interface SkillCatalogResult {
  scannedAt: string
  skills: DshSkill[]
  errors: string[]
  /** 插件停用策略生成的影子条目；只用于诊断，仍从 skills 中过滤。 */
  shadows?: SkillCatalogShadow[]
  /** 请求的工作区未受信任，因此只读取了全局层。 */
  restricted?: boolean
}

/** 按需探测发现的一个工具。 */
export interface McpProbeTool {
  name: string
  description?: string
  on: boolean
}

/** 一次按需健康探测的结果；结果返回前连接已关闭。 */
export interface McpProbeOutcome {
  status: McpProbeStatus
  code?: McpErrorCode
  message: string
  toast: string
  serverInfo?: McpServerInfo
  protocolVersion?: string
  toolCount: number
  tools: McpProbeTool[]
  latencyMs: number
}

export interface ToolRecord {
  name: string
  on: boolean
}

export type Transport = 'stdio' | 'http'
export type AuthMode = 'none' | 'bearer'

export interface McpServerRecord {
  name: string
  label: string
  scope: 'global' | 'workspace'
  wsId?: string
  transport: Transport
  tokens: number
  auth: AuthMode
  enabled?: boolean
  tools: ToolRecord[]
  instructions: string
  command?: string
  args?: string[]
  cwd?: string
  url?: string
  envKeys?: string[]
  headerKeys?: string[]
}

export type GroupItemKind = 'section' | 'mcp' | 'skill' | 'tool'

export interface GroupItemRecord {
  kind: GroupItemKind
  name: string
}

export interface GroupRecord {
  id: string
  name: string
  scope: Scope
  enabled: boolean
  items: GroupItemRecord[]
}

export interface CustomPromptRecord {
  id: string
  title: string
  scope: Scope
  text: string
  enabled?: boolean
}

export interface StoredWorkspace {
  id: string
  trusted: boolean
}

export interface StoreDocument {
  schemaVersion: 1
  revision: number
  workspaces: StoredWorkspace[]
  activeGroup: Record<string, string>
  groups: GroupRecord[]
  customs: CustomPromptRecord[]
  skills: SkillRecord[]
  servers: McpServerRecord[]
  skillPolicy: SkillPolicyRecord[]
  disabledPrompts?: string[]
}

export interface ServerSecrets {
  env: Record<string, string>
  headers: Record<string, string>
}

export interface SecretsDocument {
  schemaVersion: 1
  servers: Record<string, ServerSecrets>
}

export interface CopyStrings {
  skillDir: string
  refreshServers: string
  newSkillText: string
  newSkillDesc: string
  serverSaved: string
  rawSaved: string
  formTesting: string
  restart: string
  configEdit: string
  toolSaved: string
  appTag: string
  scopeHint: string
}

export interface Bootstrap {
  workspaces: WorkspaceRecord[]
  sections: SectionRecord[]
  skills: SkillSummary[]
  servers: McpServerRecord[]
  /** MCP 页列表与身份的唯一来源（不去重），并携带按需探测的健康状态。 */
  mcpServers: McpServerEntry[]
  /** 宿主 DSH 已配置或由插件注册的 MCP 服务器；只读发现结果，不来自插件 store。 */
  dshMcpServers: HostMcpServer[]
  groups: GroupRecord[]
  customs: CustomPromptRecord[]
  activeGroup: Record<string, string>
  disabledPrompts: string[]
  /** 最近一次对话的模型上下文窗口（已知时）。 */
  contextWindow?: number
  copy: CopyStrings
}

export type DiagnosticCode = IssueCode

export interface Diagnostic {
  code: DiagnosticCode
  severity: IssueSeverity
  message: string
  scope?: Scope
  entity?: string
}

export interface Snapshot {
  revision: number
  bootstrap: Bootstrap
  diagnostics: Diagnostic[]
}

/** 一个 store 锁文件的可诊断状态；只读检查，不修改文件。 */
export type StoreLockStatus = 'absent' | 'held' | 'stale' | 'corrupt'

export interface StoreLockFileStatus {
  status: StoreLockStatus
  path: string
  pid?: number
  createdAt?: string
  mtimeMs: number
  size: number
  /** mtimeMs:size:ino；清理前用它做 CAS。 */
  fingerprint: string
  removable: boolean
  reason: string
}

export interface StoreLockInspection extends StoreLockFileStatus {
  kind: 'global' | 'workspace'
  id?: string
}

export interface StoreLockClearResult {
  cleared: boolean
}

export interface ServerSecretsPatch {
  env?: Record<string, string | null>
  headers?: Record<string, string | null>
}

interface WriteBase {
  expectedRevision: number
}

type WithoutRevision<T> = T extends unknown ? Omit<T, 'expectedRevision'> : never

/** 调用方提交的写命令：revision 只由传输层注入，调用点不填。 */
export type CommandInput = WithoutRevision<Command>

export type Command =
  | (WriteBase & { type: 'group.save'; scope: Scope; group: GroupRecord; name: string })
  | (WriteBase & { type: 'group.activate'; scope: Scope; group: GroupRecord; name: string })
  | (WriteBase & { type: 'group.effective'; scope: Scope; groupId: string })
  | (WriteBase & { type: 'group.inherit'; scope: Scope })
  | (WriteBase & { type: 'group.none'; scope: Scope })
  | (WriteBase & { type: 'group.delete'; scope: Scope; id: string })
  | (WriteBase & { type: 'custom.save'; scope: Scope; custom: CustomPromptRecord })
  | (WriteBase & { type: 'custom.toggle'; scope: Scope; id: string })
  | (WriteBase & { type: 'custom.delete'; scope: Scope; id: string })
  | (WriteBase & { type: 'skill.save'; scope: Scope; skill: SkillRecord })
  | (WriteBase & { type: 'skill.toggle'; scope: Scope; name: string })
  | (WriteBase & { type: 'skill.delete'; scope: Scope; name: string })
  | (WriteBase & { type: 'skill.copy'; from: Scope; to: Scope; names: string[] })
  | (WriteBase & {
      type: 'skill.policy'
      scope: Scope
      name: string
      source: string
      state: SkillPolicyInput
      cwd?: string
    })
  | (WriteBase & {
      type: 'mcp.save'
      scope: Scope
      server: McpServerRecord
      secrets?: ServerSecretsPatch
    })
  | (WriteBase & { type: 'mcp.toggle'; scope: Scope; name: string })
  | (WriteBase & { type: 'mcp.delete'; scope: Scope; name: string })
  | (WriteBase & { type: 'mcp.tools'; scope: Scope; name: string; tools: ToolRecord[] })
  | (WriteBase & { type: 'prompt.toggle'; scope: Scope; name: string; disabled: boolean })
  | { type: 'trust.set'; workspaceId: string; trusted: boolean; expectedRevision?: number }

/** 宿主实时 `systemPrompt.assemble()` 返回的一个提示词段/上下文。 */
/** 工具定义的来源分类；插件/内置部分按名称推断，MCP 由命名契约确定。 */
export interface PromptToolSource {
  kind: 'builtin' | 'plugin' | 'mcp' | 'unknown'
  id: string
  label: string
  /** true 表示按命名/内置清单推断，不是宿主注册元数据。 */
  inferred: boolean
  /** 暴露该工具的预设 id；仅配置集目录的并集填充。 */
  presets?: string[]
}

export interface PromptSectionView {
  name: string
  text: string
  tokens: number
  kind: 'section' | 'context' | 'tool'
  /** 仅 kind === 'tool' 的来源分类。 */
  source?: PromptToolSource
}

export interface RpcRequest {
  method:
    | 'snapshot'
    | 'dispatch'
    | 'testConnection'
    | 'promptList'
    | 'skillCatalog'
    | 'skillDetail'
    | 'skillSourceSave'
    | 'skillSourceBackups'
    | 'skillSourceRestore'
    | 'storeLocks'
    | 'storeLockClear'
    | 'skillTexts'
  scope?: Scope
  command?: Command
  server?: McpServerRecord
  /** skillTexts 的技能名列表（1..500 个非空字符串）。 */
  names?: string[]
  /** skillDetail / skillSourceSave 的技能名。 */
  skillName?: string
  /** skillSourceSave 使用的完整 SKILL.md 文本。 */
  text?: string
  /** 编辑前观察到的源文件 SHA-256。 */
  expectedSha256?: string
  /** skillSourceSave 的已知源文件绝对路径。 */
  path?: string
  /** skillSourceRestore 的备份文件名。 */
  file?: string
  /** storeLockClear 的存储锁作用域类型。 */
  kind?: 'global' | 'workspace'
  /** storeLockClear 的工作区 id。 */
  id?: string
  /** 清理存储锁前观察到的指纹。 */
  expectedFingerprint?: string
  sessionId?: string
  presetId?: string
}

export interface RpcError {
  /** 已登记的 IssueCode；传输层保证不会把未知码泄漏给 UI。 */
  code: IssueCode
  message: string
  details?: unknown
}

/* ---------------------------------------------------------------------------
 * MCP 管理器契约：存储配置与按需健康快照。
 * ------------------------------------------------------------------------- */

/** MCP 运行时错误码；级别、HTTP 状态与文案统一来自 src/shared/issues.ts。 */
export type McpErrorCode = Extract<IssueCode, `E_MCP_${string}`>

export interface McpServerInfo {
  name: string
  version: string
}

/** 探测期间由 tools/list 报告的工具。 */
export interface McpToolInfo {
  name: string
  description?: string
}

/** 探测状态；`timeout` 与 `auth` 同时也是结果状态。 */
export type McpProbeStatus = 'connected' | 'timeout' | 'auth' | 'error'

export type McpHealth = 'disabled' | 'unknown' | 'probing' | 'ready' | 'error'

/** 单个已存服务器的运行时健康信息；绝不持久化到 store。 */
export interface McpHealthState {
  health: McpHealth
  lastProbeAt?: number
  lastError?: { code: McpErrorCode; message: string; at: number }
  toolCount: number
}

export interface McpHealthSnapshot {
  health: Record<string, McpHealthState>
  revision: number
}

export interface McpServerEntry extends McpServerRecord, McpHealthState {
  serverKey: string
  /** true = 该条为全局记录、当前视图未在本层保存同名副本。 */
  inherited: boolean
}

/** 宿主 mcpManager 报告的只读服务器视图；状态名原样保留，UI 负责本地化。 */
export interface HostMcpServer {
  /** 配置键或注册名，也是工具命名空间。 */
  name: string
  /** 条目仍存在于配置或注册表；false 表示已移除但运行时记录还在。 */
  configured: boolean
  /** DSH 状态名，如 connected / connecting / disabled / failed。 */
  state: string
  /** 失败原因（宿主提供的 lastError）。 */
  error?: string
  /** 发现来源：mcpManager 的配置/注册项，或 Loader 中的 MCP 客户端插件条目。 */
  source?: 'manager' | 'plugin'
}

/** serverKey 是 MCP 服务器在 UI/runtime/日志中的唯一身份；name 单独不唯一。 */
export function serverKey(server: Pick<McpServerRecord, 'scope' | 'wsId'>, name: string): string {
  return server.scope === 'global'
    ? 'global:' + name
    : 'workspace:' + (server.wsId ?? '') + ':' + name
}
