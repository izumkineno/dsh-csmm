/**
 * Host-side domain types for dsh-csmm.
 *
 * These are the shared contract for the host, RPC client and UI. The host may
 * not import React/UI code, so the shared fields are declared here; keep them in sync.
 */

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

/** Per-scope opt-out for one DSH registry skill, keyed by source + name. */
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

/** One skill registered in the DSH skill registry. */
export interface DshSkill {
  name: string
  description: string
  whenToUse?: string
  source: string
  provider: string
  path?: string
  /** Whether the model may invoke the skill. */
  model: boolean
  /** Whether the user may invoke the skill. */
  user: boolean
  /** Global registry layer, or a project layer of the requested workspace. */
  origin: 'global' | 'workspace'
  /** 1-6 root priority: project .dsh, project .agents, custom, user .dsh, user .agents, bundled. */
  rootPriority: number
  rootLabel: string
  /** Project and plugin-owned skills cannot be disabled at runtime. */
  canDisable: boolean
  /** Effective policy for the requested scope. */
  policy: SkillPolicyState
  /** Where the effective policy came from. */
  policyFrom: 'workspace' | 'global' | 'default'
  /** True when this skill is hidden by the effective policy. */
  disabled: boolean
}

/** One DSH skill with its instruction body loaded on demand. */
export interface DshSkillDetail extends DshSkill {
  /** Markdown body after frontmatter removal, as supplied by the registry. */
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
  /** The requested workspace is untrusted, so only the global layer was read. */
  restricted?: boolean
}

/** A DSH registry entry created by this plugin to shadow a disabled skill. */
export interface SkillCatalogShadow {
  name: string
  source: string
}

/** Read-only view of the skills DSH itself has registered for a scope. */
export interface SkillCatalogResult {
  scannedAt: string
  skills: DshSkill[]
  errors: string[]
  /** 插件停用策略生成的影子条目；只用于诊断，仍从 skills 中过滤。 */
  shadows?: SkillCatalogShadow[]
  /** The requested workspace is untrusted, so only the global layer was read. */
  restricted?: boolean
}

/** One tool discovered by an on-demand probe. */
export interface McpProbeTool {
  name: string
  description?: string
  on: boolean
}

/** Result of one on-demand health probe; the connection is closed before it resolves. */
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
  groups: GroupRecord[]
  customs: CustomPromptRecord[]
  activeGroup: Record<string, string>
  disabledPrompts: string[]
  /** Model context window of the last conversation, when known. */
  contextWindow?: number
  copy: CopyStrings
}

export type DiagnosticCode =
  | 'E_SCHEMA'
  | 'E_PARSE'
  | 'E_DUP'
  | 'E_KIND'
  | 'E_PAYLOAD'
  | 'E_LOCKED'
  | 'E_APPLY'
  | 'E_PROFILE'
  | 'W_TRUST'
  | 'W_TOOL'

export interface Diagnostic {
  code: DiagnosticCode
  severity: 'error' | 'warning' | 'info'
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

/** One prompt section/context returned by the host's live `systemPrompt.assemble()` read. */
export interface PromptSectionView {
  name: string
  text: string
  tokens: number
  kind: 'section' | 'context' | 'tool'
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
  /** Skill names for skillTexts (1..500 non-empty strings). */
  names?: string[]
  /** Skill name for skillDetail / skillSourceSave. */
  skillName?: string
  /** Full SKILL.md text for skillSourceSave. */
  text?: string
  /** Source file SHA-256 observed before editing. */
  expectedSha256?: string
  /** Known absolute source path for skillSourceSave. */
  path?: string
  /** Backup file name for skillSourceRestore. */
  file?: string
  /** Store-lock scope kind for storeLockClear. */
  kind?: 'global' | 'workspace'
  /** Workspace id for storeLockClear. */
  id?: string
  /** Fingerprint observed before clearing a store lock. */
  expectedFingerprint?: string
  sessionId?: string
  presetId?: string
}

export interface RpcError {
  code: string
  message: string
  details?: unknown
}

/* ---------------------------------------------------------------------------
 * MCP manager contract: stored configuration plus on-demand health snapshots.
 * ------------------------------------------------------------------------- */

/** MCP 运行时统一错误码；HTTP 映射在 src/host/mcp/errors.ts。 */
export type McpErrorCode =
  | 'E_MCP_TRANSPORT'
  | 'E_MCP_TIMEOUT'
  | 'E_MCP_AUTH'
  | 'E_MCP_SECRET'
  | 'E_MCP_NOT_FOUND'
  | 'E_MCP_WORKSPACE_UNTRUSTED'
  | 'E_MCP_LIMIT'
  | 'E_MCP_CANCELLED'
  | 'E_MCP_INTERNAL'

export interface McpServerInfo {
  name: string
  version: string
}

/** A tool reported by tools/list during a probe. */
export interface McpToolInfo {
  name: string
  description?: string
}

/** Probe status; `timeout` and `auth` are also outcome statuses. */
export type McpProbeStatus = 'connected' | 'timeout' | 'auth' | 'error'

export type McpHealth = 'disabled' | 'unknown' | 'probing' | 'ready' | 'error'

/** Runtime-only health for one stored server; never persisted to the store. */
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

/** serverKey 是 MCP 服务器在 UI/runtime/日志中的唯一身份；name 单独不唯一。 */
export function serverKey(server: Pick<McpServerRecord, 'scope' | 'wsId'>, name: string): string {
  return server.scope === 'global'
    ? 'global:' + name
    : 'workspace:' + (server.wsId ?? '') + ':' + name
}
