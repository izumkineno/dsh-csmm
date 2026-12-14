/** host 业务服务：快照、命令与资源 CRUD。 */

import { createHash } from 'node:crypto'
import { existsSync, promises as fs, readFileSync, unlinkSync } from 'node:fs'
import path from 'node:path'
import type {
  Bootstrap,
  Command,
  CustomPromptRecord,
  Diagnostic,
  DshSkill,
  DshSkillDetailResult,
  GroupRecord,
  HostMcpServer,
  McpHealthSnapshot,
  McpHealthState,
  McpServerRecord,
  Scope,
  SectionRecord,
  ServerSecretsPatch,
  SkillCatalogResult,
  SkillPolicyRecord,
  SkillPolicyState,
  SkillRecord,
  SkillSourceBackup,
  SkillSourceBackupsResult,
  SkillSourceRestoreResult,
  SkillTextsResult,
  Snapshot,
  StoreDocument,
  StoreLockClearResult,
  StoreLockInspection,
  WorkspaceRecord,
} from '../shared/types'
import { AppError } from '../shared/lib/errors'
import { issueMessage, type IssueCode } from '../shared/issues'
import {
  DEFAULT_COPY,
  chainFor,
  denyCount,
  isTrustedWorkspace,
  sameScope,
  scopeKey,
  serverEntries,
  shadowCount,
  skillSummary,
  visibleServers,
  visibleSkills,
} from '../shared/resolve'
import { MAX_SKILL_TEXT_BYTES, byteLengthUtf8, normalizeSkillName } from '../shared/skillMarkdown'
import { canDisableSkillSource, resolveSkillPolicy, skillRootLabel, skillRootPriority } from '../shared/skillPolicy'
import { workspacePaths, type ScopePaths } from './paths'
import {
  atomicWrite,
  clearStoreLock as clearStoreLockFile,
  inspectStoreLock,
  loadSecrets,
  loadStore,
  saveStore,
  withFileLock,
  withLock,
} from './store'
import { applyServerSecretsPatch } from './mcp/tokens'
import { secretsWriter } from './secretsWriter'

export class ServiceError extends AppError {
  constructor(code: IssueCode, message: string) {
    super(code, message)
    this.name = 'ServiceError'
  }
}

export interface WorkspaceBinding {
  id: string
  paths: ScopePaths
}

/** 目录所需的 DSH 技能注册表切片。 */
export interface DshSkillSummary {
  name: string
  description: string
  whenToUse?: string
  source: string
  provider: string
  path?: string
  invocation: { modelInvocable: boolean; userInvocable: boolean }
}

export interface DshSkillDefinition extends DshSkillSummary {
  /** 去掉 frontmatter 后的 Markdown 正文。 */
  content: string
}

export interface SkillRegistryLike {
  list(options: { cwd?: string; scope?: unknown }): Promise<DshSkillSummary[]>
  get(name: string, options: { cwd?: string; scope?: unknown }): Promise<DshSkillDefinition | undefined>
}

/** 一次可编辑 SKILL.md 的读取；buffer/text/sha256 都来自同一份字节。 */
export interface SkillFileRead {
  raw: string
  text: string
  buffer: Buffer
  sha256: string
  mode: number
  bytes: number
}

/** 受信任工作区内通过可编辑性检查的源文件。 */
export interface SkillSourceTarget extends SkillFileRead {
  path: string
}

function sha256Hex(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex')
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function sanitizeSkillName(name: string): string {
  const cleaned = name.replace(/[^A-Za-z0-9._-]/g, '-').replace(/^-+|-+$/g, '').slice(0, 80)
  return cleaned || 'skill'
}

function skillNameHash(name: string): string {
  return sha256Hex(Buffer.from(name, 'utf8')).slice(0, 8)
}

function skillBackupPrefix(name: string): string {
  return sanitizeSkillName(name) + '-' + skillNameHash(name) + '-'
}

function skillBackupStamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-')
}

function skillBackupFileName(name: string, contentSha256: string, stamp: string): string {
  return skillBackupPrefix(name) + contentSha256.slice(0, 8) + '-' + stamp + '.md'
}

async function pruneSkillBackups(dir: string, name: string, keep: number): Promise<void> {
  const prefix = skillBackupPrefix(name)
  let names: string[]
  try {
    names = await fs.readdir(dir)
  } catch {
    return
  }
  const files: Array<{ name: string; time: number }> = []
  for (const entry of names) {
    if (!entry.startsWith(prefix)) continue
    try {
      const stat = await fs.stat(path.join(dir, entry))
      files.push({ name: entry, time: stat.mtimeMs })
    } catch {
      /* 已被并发移除 */
    }
  }
  files.sort((a, b) => b.time - a.time)
  await Promise.all(
    files.slice(Math.max(0, keep)).map((file) => fs.unlink(path.join(dir, file.name)).catch(() => undefined)),
  )
}


function toDshSkill(
  summary: DshSkillSummary,
  policy?: { state: SkillPolicyState; from: 'workspace' | 'global' | 'default' },
): DshSkill {
  const effective = policy ?? { state: 'on' as SkillPolicyState, from: 'default' as const }
  const canDisable = canDisableSkillSource(summary.source) && summary.provider !== 'dsh-csmm'
  const skill: DshSkill = {
    name: summary.name,
    description: summary.description,
    source: summary.source,
    provider: summary.provider,
    model: summary.invocation.modelInvocable,
    user: summary.invocation.userInvocable,
    origin: summary.source.startsWith('project-') ? 'workspace' : 'global',
    rootPriority: skillRootPriority(summary.source),
    rootLabel: skillRootLabel(summary.source),
    canDisable,
    policy: effective.state,
    policyFrom: effective.from,
    disabled: canDisable && effective.state === 'off',
  }
  if (summary.whenToUse) skill.whenToUse = summary.whenToUse
  if (summary.path) skill.path = summary.path
  return skill
}

/** 请求作用域内解析策略为 off 的每个 name+source 一条记录。 */
function effectiveOffPolicies(
  records: readonly SkillPolicyRecord[],
  scope: Scope,
  cwd: string | undefined,
): SkillPolicyRecord[] {
  const seen = new Set<string>()
  const off: SkillPolicyRecord[] = []
  for (const record of records) {
    const key = record.name + '\u0000' + record.source
    if (seen.has(key)) continue
    seen.add(key)
    const resolution = resolveSkillPolicy(records, scope, cwd, record.name, record.source)
    if (resolution.state === 'off' && canDisableSkillSource(record.source) && record.source !== 'dsh-csmm') {
      off.push(record)
    }
  }
  return off
}

interface DshTarget {
  registry?: SkillRegistryLike
  cwd?: string
  /** 承载用户/项目技能提供者的 agent 预设作用域。 */
  scope?: unknown
  restricted: boolean
  errors: string[]
}

function registryOptions(target: DshTarget): { cwd?: string; scope?: unknown } {
  const options: { cwd?: string; scope?: unknown } = {}
  if (target.cwd) options.cwd = target.cwd
  if (target.scope !== undefined) options.scope = target.scope
  return options
}

export interface ServiceOptions {
  global: ScopePaths
  workspace?: WorkspaceBinding
  workspaces?: WorkspaceRecord[]
  sections?: SectionRecord[]
  /** DSH 的实时技能注册表；目录读取它而不是遍历目录。 */
  registry?: SkillRegistryLike
  /** 查看作用域（默认 agent 预设）；省略时只读取全局层。 */
  skillScope?: unknown
  /** 当前工作区根；当请求的工作区没有注册表路径时使用。 */
  workspaceRoot?: string
  /** 该作用域内最近一次对话所用模型的上下文窗口。 */
  contextWindow?: () => number | undefined
  /** 已提交写入后调用，让活动 agent 能重新注册技能。 */
  onStoreChanged?: () => void
  /** 实时 MCP 健康投影；缺失时所有服务器都读作 unknown。 */
  runtime?: () => McpHealthSnapshot
  /** 宿主 DSH 已配置或注册的 MCP 服务器；缺失时快照给空列表。 */
  dshMcpServers?: () => HostMcpServer[]
}

export class CsmmService {
  private readonly options: ServiceOptions

  constructor(options: ServiceOptions) {
    this.options = options
  }

  snapshot(scope: Scope = { kind: 'global' }): Snapshot {
    const state = this.loadMerged()
    const requested = this.requestedScope(scope)
    const target = this.resolveScope(requested, state)
    const projected = this.options.runtime?.() ?? { health: {}, revision: 0 }
    const bootstrap = this.buildBootstrap(state.doc, target, projected.health)
    const contextWindow = this.options.contextWindow?.()
    if (contextWindow) bootstrap.contextWindow = contextWindow
    return {
      revision: state.doc.revision,
      bootstrap,
      diagnostics: this.diagnostics(state.doc, requested),
    }
  }

  /**
   * 诊断全局 store 锁；存在工作区绑定时也诊断当前工作区锁。只读；锁不存在
   * 时报告为 absent。
   */
  listStoreLocks(scope: Scope = { kind: 'global' }): StoreLockInspection[] {
    const workspace = this.options.workspace
    if (scope.kind === 'workspace') {
      if (!scope.id) {
        throw new ServiceError('E_PAYLOAD', 'workspace scope requires a workspace id')
      }
      if (workspace && scope.id !== workspace.id) {
        throw new ServiceError('E_PAYLOAD', 'workspace scope does not match the current workspace')
      }
    }
    const locks: StoreLockInspection[] = [
      { kind: 'global', ...inspectStoreLock(this.options.global) },
    ]
    if (workspace) {
      locks.push({
        kind: 'workspace',
        id: workspace.id,
        ...inspectStoreLock(workspace.paths),
      })
    }
    return locks
  }

  /** 清除残留的 store 锁；store 层会重新检查并校验指纹。 */
  clearStoreLock(
    kind: 'global' | 'workspace',
    id: string | undefined,
    expectedFingerprint: string,
  ): StoreLockClearResult {
    if (kind === 'global') {
      return clearStoreLockFile(this.options.global, expectedFingerprint)
    }
    if (!id) {
      throw new ServiceError('E_PAYLOAD', 'workspace id is required')
    }
    const workspace = this.options.workspace
    if (!workspace) throw new ServiceError('E_PAYLOAD', 'no workspace binding')
    if (id !== workspace.id) {
      throw new ServiceError('E_PAYLOAD', 'workspace scope does not match the current workspace')
    }
    return clearStoreLockFile(workspace.paths, expectedFingerprint)
  }

  /**
   * 请求作用域内 DSH 已注册技能的只读列表。未受信任的工作区回退到全局层，
   * 与 service 其余部分一致；不写 store 或 DSH 文件。
   */
  /**
   * 按需读取插件技能正文。使用与 snapshot() 相同的合并 store 和作用域解析，
   * 因此名称与遮蔽关系一致；只读。
   */
  getSkillTexts(names: string[], scope: Scope = { kind: 'global' }): SkillTextsResult {
    const state = this.loadMerged()
    const requested = this.requestedScope(scope)
    const target = this.resolveScope(requested, state)
    const bodies = new Map(visibleSkills(state.doc, target).map((skill) => [skill.name, skill.text]))
    const texts: Record<string, string> = {}
    const missing: string[] = []
    for (const name of names) {
      const text = bodies.get(name)
      if (text === undefined) missing.push(name)
      else texts[name] = text
    }
    return { texts, missing }
  }

  async listDshSkills(scope: Scope = { kind: 'global' }): Promise<SkillCatalogResult> {
    const target = this.dshTarget(scope)
    const scannedAt = new Date().toISOString()
    if (!target.registry || target.errors.length) {
      return {
        scannedAt,
        skills: [],
        shadows: [],
        errors: target.errors,
        ...(target.restricted ? { restricted: true } : {}),
      }
    }

    try {
      const state = this.loadMerged()
      const policyScope = target.restricted ? { kind: 'global' as const } : this.requestedScope(scope)
      const records = state.doc.skillPolicy
      const decorate = (summary: DshSkillSummary): DshSkill =>
        toDshSkill(
          summary,
          resolveSkillPolicy(records, policyScope, target.cwd, summary.name, summary.source),
        )
      const listed = await target.registry.list(registryOptions(target))
      const shadows = listed
        .filter((summary) => summary.provider === 'dsh-csmm' && summary.source === 'dsh-csmm:off')
        .map((summary) => ({ name: summary.name, source: summary.source }))
      const summaries = listed
        .filter((summary) => !(summary.provider === 'dsh-csmm' && summary.source === 'dsh-csmm:off'))
      const skills = summaries.map(decorate)
      const names = new Set(skills.map((skill) => skill.name))
      for (const record of effectiveOffPolicies(records, policyScope, target.cwd)) {
        if (names.has(record.name) || record.source === 'dsh-csmm') continue
        names.add(record.name)
        skills.push(decorate({
          name: record.name,
          description: '在当前作用域已停用',
          source: record.source,
          provider: 'dsh-csmm:policy',
          invocation: { modelInvocable: false, userInvocable: false },
        }))
      }
      return {
        scannedAt,
        skills,
        shadows,
        errors: [],
        ...(target.restricted ? { restricted: true } : {}),
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      return {
        scannedAt,
        skills: [],
        shadows: [],
        errors: ['读取 DSH 技能失败：' + message],
        ...(target.restricted ? { restricted: true } : {}),
      }
    }
  }

  /**
   * 按需读取单个技能的指令正文。只加载选中的技能，因此目录保持精简；
   * 不写 store 或 DSH 文件。
   */
  async getDshSkill(
    name: string,
    scope: Scope = { kind: 'global' },
  ): Promise<DshSkillDetailResult> {
    const target = this.dshTarget(scope)
    const restricted = target.restricted ? { restricted: true } : {}
    if (!target.registry || target.errors.length) {
      return { errors: target.errors, ...restricted }
    }

    try {
      const state = this.loadMerged()
      const policyScope = target.restricted ? { kind: 'global' as const } : this.requestedScope(scope)
      const found = await target.registry.get(name, registryOptions(target))
      const shadowed = found?.provider === 'dsh-csmm' && found.source === 'dsh-csmm:off'
      if (!found || shadowed) {
        const off = effectiveOffPolicies(state.doc.skillPolicy, policyScope, target.cwd)
          .find((record) => record.name === name)
        if (!off) return { errors: ['技能不存在或当前作用域不可见'], ...restricted }
        const body = '已停用。重新启用后宿主即时重注册存活 agent，模型下一轮恢复；若仍看到此停用正文，请刷新技能目录。'
        return {
          skill: {
            ...toDshSkill(
              {
                name: off.name,
                description: '在当前作用域已停用',
                source: off.source,
                provider: 'dsh-csmm:policy',
                invocation: { modelInvocable: false, userInvocable: false },
              },
              resolveSkillPolicy(state.doc.skillPolicy, policyScope, target.cwd, off.name, off.source),
            ),
            content: body,
            sha256: sha256Hex(Buffer.from(body, 'utf8')),
          },
          errors: [],
          ...restricted,
        }
      }
      const policy = resolveSkillPolicy(
        state.doc.skillPolicy,
        policyScope,
        target.cwd,
        found.name,
        found.source,
      )
      if (canDisableSkillSource(found.source) && found.provider !== 'dsh-csmm' && policy.state === 'off') {
        const body = '已停用。重新启用后宿主即时重注册存活 agent，模型下一轮恢复；若仍看到此停用正文，请刷新技能目录。'
        return {
          skill: {
            ...toDshSkill(found, policy),
            content: body,
            sha256: sha256Hex(Buffer.from(body, 'utf8')),
          },
          errors: [],
          ...restricted,
        }
      }
      const errors: string[] = []
      let raw: string | undefined
      let sha256 = sha256Hex(Buffer.from(found.content, 'utf8'))
      if (!target.restricted && found.source !== 'project-agents' && typeof found.path === 'string' && found.path) {
        try {
          const read = await this.readSkillFile(found.path)
          raw = read.raw
          sha256 = read.sha256
        } catch (error) {
          errors.push('读取技能源文件失败：' + errorMessage(error))
        }
      }
      const skill = {
        ...toDshSkill(found, policy),
        content: found.content,
        ...(raw === undefined ? {} : { raw }),
        sha256,
      }
      return { skill, errors, ...restricted }
    } catch (error) {
      return { errors: ['读取 DSH 技能失败：' + errorMessage(error)], ...restricted }
    }
  }

  /** 以 800k 上限和严格 UTF-8 解码读取一个 SKILL.md。 */
  private async readSkillFile(file: string): Promise<SkillFileRead> {
    let stat
    try {
      stat = await fs.stat(file)
    } catch {
      throw new ServiceError('E_SOURCE_MISSING', '源文件不存在或不可读')
    }
    if (!stat.isFile()) throw new ServiceError('E_SOURCE_MISSING', '源路径不是文件')
    if (stat.size > MAX_SKILL_TEXT_BYTES) {
      throw new ServiceError(
        'E_SKILL_TOO_LARGE',
        `技能文件超过 ${MAX_SKILL_TEXT_BYTES} 字节`,
      )
    }
    const buffer = await fs.readFile(file)
    if (buffer.byteLength > MAX_SKILL_TEXT_BYTES) {
      throw new ServiceError(
        'E_SKILL_TOO_LARGE',
        `技能文件超过 ${MAX_SKILL_TEXT_BYTES} 字节`,
      )
    }
    let raw: string
    try {
      raw = new TextDecoder('utf-8', { fatal: true }).decode(buffer)
    } catch {
      throw new ServiceError('E_SKILL_ENCODING', '技能文件不是合法的 UTF-8')
    }
    return {
      raw,
      text: raw,
      buffer,
      sha256: sha256Hex(buffer),
      mode: stat.mode,
      bytes: buffer.byteLength,
    }
  }

  /**
   * 把工作区来源的 SKILL.md 解析为当前工作区根内可编辑的文件。
   * 全局/用户/内置来源只读。
   */
  private async resolveEditableSource(name: string, scope: Scope): Promise<SkillSourceTarget> {
    const requested = this.requestedScope(scope)
    if (requested.kind !== 'workspace' || !requested.id) {
      throw new ServiceError('E_WORKSPACE_UNTRUSTED', '只能编辑工作区技能源文件')
    }
    if (!this.options.workspace || this.options.workspace.id !== requested.id) {
      throw new ServiceError('E_WORKSPACE_UNTRUSTED', '技能不属于当前工作区绑定')
    }
    const target = this.dshTarget(scope)
    if (!target.registry) throw new ServiceError('E_SOURCE_MISSING', '宿主未提供技能注册表')
    if (target.restricted || !target.cwd) {
      throw new ServiceError('E_WORKSPACE_UNTRUSTED', '工作区未受信任，不能编辑源文件')
    }

    let workspaceReal: string
    try {
      workspaceReal = await fs.realpath(target.cwd)
    } catch {
      throw new ServiceError('E_WORKSPACE_UNTRUSTED', '工作区根路径不可用')
    }

    let found: DshSkillDefinition | undefined
    try {
      found = await target.registry.get(name, registryOptions(target))
    } catch (error) {
      throw new ServiceError('E_NOT_FOUND', '读取技能失败：' + errorMessage(error))
    }
    if (!found) throw new ServiceError('E_NOT_FOUND', `技能不存在：${name}`)
    if (toDshSkill(found).origin !== 'workspace') {
      throw new ServiceError('E_SOURCE_READONLY', '全局、用户或内置技能不能直接编辑')
    }

    const file = found.path
    if (!file || !path.isAbsolute(file) || path.basename(file).toLowerCase() !== 'skill.md') {
      throw new ServiceError('E_SOURCE_MISSING', '技能没有可编辑的 SKILL.md 源文件')
    }

    let stat
    try {
      stat = await fs.lstat(file)
    } catch {
      throw new ServiceError('E_SOURCE_MISSING', '源文件不存在或不可读')
    }
    if (stat.isSymbolicLink()) {
      throw new ServiceError('E_PATH_ESCAPE', '源文件是符号链接')
    }
    if (!stat.isFile()) throw new ServiceError('E_SOURCE_MISSING', '源路径不是文件')

    let fileReal: string
    try {
      fileReal = await fs.realpath(file)
    } catch {
      throw new ServiceError('E_SOURCE_MISSING', '源文件不存在或不可读')
    }
    const relative = path.relative(workspaceReal, fileReal)
    if (
      !relative ||
      relative === '..' ||
      relative.startsWith('..' + path.sep) ||
      path.isAbsolute(relative)
    ) {
      throw new ServiceError('E_PATH_ESCAPE', '源文件不在当前工作区内')
    }
    if (relative.split(path.sep)[0] !== '.dsh') {
      throw new ServiceError('E_SOURCE_READONLY', '只允许编辑工作区 .dsh 下的项目技能源文件')
    }

    return { path: fileReal, ...(await this.readSkillFile(fileReal)) }
  }


  /**
   * 在锁内 SHA-256 CAS 校验后替换工作区来源的 SKILL.md。旧字节备份写入
   * 插件工作区目录；store、revision 与 secrets 不动。
   */
  async saveDshSkillSource(
    name: string,
    scope: Scope,
    text: string,
    expectedSha256: string,
  ): Promise<{ path: string; sha256: string }> {
    if (scope.kind !== 'workspace' || !scope.id) {
      throw new ServiceError('E_WORKSPACE_UNTRUSTED', '只能编辑工作区技能源文件')
    }
    if (typeof text !== 'string' || text.trim().length === 0) {
      throw new ServiceError('E_PAYLOAD', 'text is required')
    }
    if (typeof expectedSha256 !== 'string' || !/^[0-9a-f]{64}$/i.test(expectedSha256)) {
      throw new ServiceError('E_PAYLOAD', 'expectedSha256 must be a 64-character hex string')
    }
    if (byteLengthUtf8(text) > MAX_SKILL_TEXT_BYTES) {
      throw new ServiceError('E_SKILL_TOO_LARGE', `技能文件超过 ${MAX_SKILL_TEXT_BYTES} 字节`)
    }
    const binding = this.workspace()
    if (!binding || binding.id !== scope.id) {
      throw new ServiceError('E_WORKSPACE_UNTRUSTED', '技能不属于当前工作区绑定')
    }

    // 锁外快速失败；权威 CAS 校验会在锁内重新读取。
    await this.resolveEditableSource(name, scope)
    const lockFile = path.join(binding.paths.root, 'skill-source.lock')
    const backupDir = path.join(binding.paths.root, 'skill-backups')
    const expected = expectedSha256.toLowerCase()

    try {
      return await withFileLock(lockFile, async () => {
        const fresh = await this.resolveEditableSource(name, scope)
        if (fresh.sha256 !== expected) {
          throw new ServiceError(
            'E_SKILL_CONFLICT',
            `源文件已变更（当前 ${fresh.sha256}），请重新载入后再保存`,
          )
        }
        if (text === fresh.text) return { path: fresh.path, sha256: fresh.sha256 }

        await fs.mkdir(backupDir, { recursive: true })
        const backup = path.join(
          backupDir,
          skillBackupFileName(name, fresh.sha256, skillBackupStamp()),
        )
        await fs.writeFile(backup, fresh.buffer, { mode: 0o600 })
        await pruneSkillBackups(backupDir, name, 20)
        atomicWrite(fresh.path, text, fresh.mode & 0o777)
        return { path: fresh.path, sha256: sha256Hex(Buffer.from(text, 'utf8')) }
      })
    } catch (error) {
      if ((error as { code?: string }).code === 'E_LOCKED') {
        throw new ServiceError('E_LOCKED', errorMessage(error))
      }
      throw error
    }
  }


  private backupContext(name: string, scope: Scope): { dir: string; prefix: string } {
    if (scope.kind !== 'workspace' || !scope.id) {
      throw new ServiceError('E_WORKSPACE_UNTRUSTED', '只能查看或恢复工作区技能的历史版本')
    }
    if (typeof name !== 'string' || !name.trim()) {
      throw new ServiceError('E_PAYLOAD', 'skillName is required')
    }
    const binding = this.workspace()
    if (!binding || binding.id !== scope.id) {
      throw new ServiceError('E_WORKSPACE_UNTRUSTED', '技能不属于当前工作区绑定')
    }
    if (!isTrustedWorkspace(this.loadMerged().global, binding.id)) {
      throw new ServiceError('E_WORKSPACE_UNTRUSTED', '工作区未受信任')
    }
    return {
      dir: path.join(binding.paths.root, 'skill-backups'),
      prefix: skillBackupPrefix(name),
    }
  }

  /** 列出该技能自己的备份；其他技能的备份永不匹配该前缀。 */
  async listDshSkillBackups(name: string, scope: Scope): Promise<SkillSourceBackupsResult> {
    const context = this.backupContext(name, scope)
    let entries: string[]
    try {
      entries = await fs.readdir(context.dir)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { backups: [], errors: [] }
      return { backups: [], errors: [errorMessage(error)] }
    }
    const backups: SkillSourceBackup[] = []
    const errors: string[] = []
    for (const entry of entries) {
      if (!entry.startsWith(context.prefix) || !entry.endsWith('.md')) continue
      const file = path.join(context.dir, entry)
      try {
        const stat = await fs.lstat(file)
        if (!stat.isFile() || stat.isSymbolicLink()) {
          errors.push(entry + ': 不是普通文件')
          continue
        }
        if (stat.size > MAX_SKILL_TEXT_BYTES) {
          errors.push(entry + ': 超过 ' + MAX_SKILL_TEXT_BYTES + ' 字节')
          continue
        }
        const buffer = await fs.readFile(file)
        backups.push({
          file: entry,
          bytes: buffer.byteLength,
          modifiedAt: stat.mtime.toISOString(),
          contentSha256Prefix: sha256Hex(buffer).slice(0, 8),
        })
      } catch (error) {
        errors.push(entry + ': ' + errorMessage(error))
      }
    }
    backups.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt))
    return { backups, errors }
  }

  /**
   * 在锁内 SHA CAS 校验后恢复一个备份。写入历史文本前，当前字节按同一命名
   * 规则保存。
   */
  async restoreDshSkillBackup(
    name: string,
    scope: Scope,
    file: string,
    expectedSha256: string,
  ): Promise<SkillSourceRestoreResult> {
    const context = this.backupContext(name, scope)
    if (
      typeof file !== 'string' ||
      !file ||
      file !== path.basename(file) ||
      path.isAbsolute(file) ||
      file.includes('..') ||
      !file.endsWith('.md') ||
      !file.startsWith(context.prefix)
    ) {
      throw new ServiceError('E_PAYLOAD', '非法备份文件名')
    }
    if (typeof expectedSha256 !== 'string' || !/^[0-9a-f]{64}$/i.test(expectedSha256)) {
      throw new ServiceError('E_PAYLOAD', 'expectedSha256 must be a 64-character hex string')
    }
    const backupPath = path.join(context.dir, file)
    const lockFile = path.join(path.dirname(context.dir), 'skill-source.lock')
    const expected = expectedSha256.toLowerCase()
    try {
      return await withFileLock(lockFile, async () => {
        const fresh = await this.resolveEditableSource(name, scope)
        if (fresh.sha256 !== expected) {
          throw new ServiceError(
            'E_SKILL_CONFLICT',
            '源文件已变更（当前 ' + fresh.sha256 + '），请重新载入后再恢复',
          )
        }
        let stat
        try {
          stat = await fs.lstat(backupPath)
        } catch {
          throw new ServiceError('E_NOT_FOUND', '备份不存在或不可读')
        }
        if (stat.isSymbolicLink() || !stat.isFile()) {
          throw new ServiceError('E_PATH_ESCAPE', '备份必须是普通文件')
        }
        if (stat.size > MAX_SKILL_TEXT_BYTES) {
          throw new ServiceError('E_SKILL_TOO_LARGE', '技能文件超过 ' + MAX_SKILL_TEXT_BYTES + ' 字节')
        }
        const buffer = await fs.readFile(backupPath)
        let text: string
        try {
          text = new TextDecoder('utf-8', { fatal: true }).decode(buffer)
        } catch {
          throw new ServiceError('E_SKILL_ENCODING', '备份不是合法的 UTF-8')
        }
        if (!text.trim()) throw new ServiceError('E_PAYLOAD', '备份正文为空')
        if (text === fresh.text) return { path: fresh.path, sha256: fresh.sha256, text }

        await fs.mkdir(context.dir, { recursive: true })
        const currentBackup = path.join(
          context.dir,
          skillBackupFileName(name, fresh.sha256, skillBackupStamp()),
        )
        await fs.writeFile(currentBackup, fresh.buffer, { mode: 0o600 })
        await pruneSkillBackups(context.dir, name, 20)
        atomicWrite(fresh.path, text, fresh.mode & 0o777)
        return { path: fresh.path, sha256: sha256Hex(Buffer.from(text, 'utf8')), text }
      })
    } catch (error) {
      if ((error as { code?: string }).code === 'E_LOCKED') {
        throw new ServiceError('E_LOCKED', errorMessage(error))
      }
      throw error
    }
  }

  private dshTarget(scope: Scope): DshTarget {
    const state = this.loadMerged()
    const requested = this.requestedScope(scope)
    const target = this.resolveScope(requested, state)
    const restricted = requested.kind === 'workspace' && target.kind === 'global'
    const registry = this.options.registry
    if (!registry) {
      return { restricted, errors: ['宿主未提供技能注册表'] }
    }
    const viewScope = this.options.skillScope
    if (target.kind === 'workspace') {
      const cwd = this.options.workspaces?.find((w) => w.id === target.id)?.path
        ?? this.options.workspaceRoot
      if (!cwd) {
        return { registry, scope: viewScope, restricted, errors: ['工作区根路径不可用，未读取项目技能'] }
      }
      return { registry, cwd, scope: viewScope, restricted, errors: [] }
    }
    return { registry, scope: viewScope, restricted, errors: [] }
  }

  /**
   * trust.set 只允许已注册的工作区：注册表缺失时 fail-closed。
   * 否则任意 id 都会在 store 里长出伪造的信任条目。
   */
  private requireRegisteredWorkspace(workspaceId: string): void {
    const workspaces = this.options.workspaces
    if (!workspaces || workspaces.length === 0) {
      throw new ServiceError('E_STATE', 'workspace registry unavailable: cannot verify workspace id')
    }
    if (!workspaces.some((entry) => entry.id === workspaceId)) {
      throw new ServiceError('E_NOT_FOUND', `unknown workspace: ${workspaceId}`)
    }
  }

  dispatch(command: Command): Snapshot {
    return withLock(this.options.global, () => {
      const next = this.loadMerged()
      if (command.expectedRevision !== next.doc.revision) {
        throw new ServiceError(
          'E_REVISION',
          `revision conflict: expected ${command.expectedRevision}, current ${next.doc.revision}`,
        )
      }
      const globalDoc = next.global
      const workspaceDoc = next.workspace
      const scope =
        command.type === 'skill.copy'
          ? command.to
          : 'scope' in command
            ? command.scope
            : undefined
      if (command.type === 'trust.set') {
        this.requireRegisteredWorkspace(command.workspaceId)
        upsertTrust(globalDoc, command.workspaceId, command.trusted)
        saveStore(this.options.global, globalDoc, next.doc.revision)
        const snapshot = this.snapshot(scope ?? { kind: 'global' })
        this.notifyChanged()
        return snapshot
      }
      const target = this.requireWriteScope(scope!)
      const targetId = target.kind === 'workspace' ? target.id : null
      if (command.type === 'skill.copy' && targetId && targetId !== this.workspace()?.id) {
        // 复制到另一个工作区：写目标工作区自己的 store，当前作用域的 revision 链保持不变。
        const paths = this.otherWorkspacePaths(targetId)
        if (!isTrustedWorkspace(globalDoc, targetId)) {
          throw new ServiceError('E_TRUST', 'workspace is not trusted')
        }
        withLock(paths, () => {
          const doc = loadStore(paths)
          this.apply(doc, target, command)
          saveStore(paths, doc)
        })
        const current = this.workspace()
        const snapshot = this.snapshot(current ? { kind: 'workspace', id: current.id } : { kind: 'global' })
        this.notifyChanged()
        return snapshot
      }
      if (target.kind === 'workspace') {
        const binding = this.workspace()
        if (!binding || !workspaceDoc) throw new ServiceError('E_APPLY', 'no workspace binding')
        if (target.id !== binding.id) {
          throw new ServiceError('E_PAYLOAD', 'workspace scope does not match the current workspace')
        }
        if (!isTrustedWorkspace(globalDoc, binding.id)) {
          throw new ServiceError('E_TRUST', 'workspace is not trusted')
        }
      }
      // 全局锁内逆序补偿已完成的写入；不把密钥放进 store 或备份目录。
      const undo: Array<() => void> = []
      const paths = this.scopePaths(target)
      try {
        const writesSecrets = command.type === 'mcp.save' || command.type === 'mcp.delete'
        const oldSecrets = writesSecrets && existsSync(paths.secrets) ? loadSecrets(paths) : null
        this.apply(target.kind === 'workspace' ? workspaceDoc! : globalDoc, target, command)
        if (writesSecrets) {
          undo.push(() => {
            if (oldSecrets) secretsWriter.updateSync(paths.secrets, () => oldSecrets)
            else unlinkSync(paths.secrets)
          })
        }
        if (target.kind === 'workspace' && workspaceDoc) {
          const previous = existsSync(paths.store) ? readFileSync(paths.store, 'utf8') : null
          saveStore(paths, workspaceDoc, workspaceDoc.revision)
          undo.push(() => {
            if (previous === null) unlinkSync(paths.store)
            else atomicWrite(paths.store, previous)
          })
        }
        saveStore(this.options.global, globalDoc, next.doc.revision)
      } catch (error) {
        let incomplete = false
        for (const restore of undo.reverse()) {
          try {
            restore()
          } catch {
            incomplete = true
          }
        }
        if (incomplete) throw new ServiceError('E_APPLY', '写入失败且回滚不完整，请检查配置与密钥')
        throw error
      }
      const snapshot = this.snapshot(target)
      this.notifyChanged()
      return snapshot
    })
  }

  private notifyChanged(): void {
    try {
      this.options.onStoreChanged?.()
    } catch {
      // 监听器失败不得让已提交写入失败
    }
  }

  private apply(doc: StoreDocument, scope: Scope, command: Command): void {
    switch (command.type) {
      case 'group.save':
      case 'group.activate': {
        const group: GroupRecord = { ...command.group, scope: cloneScope(scope), name: command.name }
        const index = doc.groups.findIndex((g) => g.id === group.id && sameScope(g.scope, scope))
        if (index >= 0) doc.groups[index] = group
        else doc.groups.push(group)
        if (command.type === 'group.activate') doc.activeGroup[scopeKey(scope)] = group.id
        return
      }
      case 'group.effective':
        doc.activeGroup[scopeKey(scope)] = command.groupId
        return
      case 'group.inherit':
        delete doc.activeGroup[scopeKey(scope)]
        return
      case 'group.none':
        doc.activeGroup[scopeKey(scope)] = ''
        return
      case 'group.delete': {
        doc.groups = doc.groups.filter((g) => !(g.id === command.id && sameScope(g.scope, scope)))
        const key = scopeKey(scope)
        if (doc.activeGroup[key] === command.id) delete doc.activeGroup[key]
        return
      }
      case 'custom.save': {
        const custom: CustomPromptRecord = { ...command.custom, scope: cloneScope(scope) }
        const index = doc.customs.findIndex((c) => c.id === custom.id && sameScope(c.scope, scope))
        if (index >= 0) doc.customs[index] = custom
        else doc.customs.push(custom)
        return
      }
      case 'custom.toggle': {
        const custom = this.localCustom(doc, scope, command.id)
        custom.enabled = custom.enabled === false
        return
      }
      case 'custom.delete':
        doc.customs = doc.customs.filter((c) => !(c.id === command.id && sameScope(c.scope, scope)))
        return
      case 'skill.save': {
        const skill = this.normalizeSkill(command.skill, scope)
        const index = doc.skills.findIndex((s) => s.name === skill.name && sameScope(skillScope(s), scope))
        if (index >= 0) doc.skills[index] = skill
        else doc.skills.push(skill)
        return
      }
      case 'skill.toggle': {
        const skill = this.localSkill(doc, scope, command.name)
        skill.enabled = skill.enabled === false
        return
      }
      case 'skill.delete':
        doc.skills = doc.skills.filter(
          (s) => !(s.name === command.name && sameScope(skillScope(s), scope)),
        )
        return
      case 'skill.copy': {
        const source = this.loadMerged().doc
        for (const name of command.names) {
          const skill = visibleSkills(source, command.from).find((s) => s.name === name)
          if (!skill) continue
          const copy = this.normalizeSkill({ ...skill, scope: scope.kind, wsId: scope.id ?? undefined }, scope)
          const index = doc.skills.findIndex((s) => s.name === copy.name && sameScope(skillScope(s), scope))
          if (index >= 0) doc.skills[index] = copy
          else doc.skills.push(copy)
        }
        return
      }
      case 'skill.policy': {
        const name = typeof command.name === 'string' ? command.name.trim() : ''
        const source = typeof command.source === 'string' ? command.source.trim() : ''
        if (!name || !source) throw new ServiceError('E_PAYLOAD', 'name and source are required')
        if (command.state !== 'on' && command.state !== 'off' && command.state !== 'inherit') {
          throw new ServiceError('E_PAYLOAD', 'state must be on, off, or inherit')
        }
        if (command.state !== 'inherit' && !canDisableSkillSource(source)) {
          throw new ServiceError('E_PAYLOAD', 'project and plugin skills cannot be toggled')
        }
        const cwd = scope.kind === 'workspace' ? command.cwd?.trim() || undefined : undefined
        doc.skillPolicy = (doc.skillPolicy ?? []).filter(
          (record) =>
            !(
              record.name === name &&
              record.source === source &&
              sameScope(record.scope, scope) &&
              (record.cwd ?? undefined) === cwd
            ),
        )
        if (command.state !== 'inherit') {
          doc.skillPolicy.push({
            name,
            source,
            scope: cloneScope(scope),
            ...(cwd ? { cwd } : {}),
            state: command.state,
          })
        }
        return
      }
      case 'mcp.save': {
        const incoming = command.server as McpServerRecord & {
          env?: Record<string, string>
          headers?: Record<string, string>
        }
        const { env, headers, ...record } = incoming
        const server = this.normalizeServer(
          {
            ...(record as McpServerRecord),
            envKeys: uniqueKeys(
              record.envKeys,
              Object.keys({ ...(command.secrets?.env ?? {}), ...(env ?? {}) }),
            ),
            headerKeys: uniqueKeys(
              record.headerKeys,
              Object.keys({ ...(command.secrets?.headers ?? {}), ...(headers ?? {}) }),
            ),
          },
          scope,
        )
        const index = doc.servers.findIndex(
          (s) => s.name === server.name && sameScope(serverScope(s), scope),
        )
        if (index >= 0) doc.servers[index] = server
        else doc.servers.push(server)
        this.writeSecrets(scope, server.name, {
          env: { ...(command.secrets?.env ?? {}), ...(env ?? {}) },
          headers: { ...(command.secrets?.headers ?? {}), ...(headers ?? {}) },
        })
        return
      }
      case 'mcp.toggle': {
        const server = this.localServer(doc, scope, command.name)
        server.enabled = server.enabled === false
        return
      }
      case 'mcp.delete':
        doc.servers = doc.servers.filter(
          (s) => !(s.name === command.name && sameScope(serverScope(s), scope)),
        )
        this.deleteSecrets(scope, command.name)
        return
      case 'mcp.tools': {
        const server = this.localServer(doc, scope, command.name)
        server.tools = command.tools
        return
      }
      case 'prompt.toggle': {
        const next = new Set(doc.disabledPrompts ?? [])
        if (command.disabled) next.add(command.name)
        else next.delete(command.name)
        doc.disabledPrompts = [...next].sort()
        return
      }
      case 'trust.set':
        return
      default:
        throw new ServiceError('E_KIND', `unsupported command ${(command as { type: string }).type}`)
    }
  }

  private writeSecrets(scope: Scope, serverName: string, patch?: ServerSecretsPatch): void {
    const { secrets } = this.scopePaths(scope)
    secretsWriter.updateSync(secrets, (document) => {
      const current = document.servers[serverName] ?? { env: {}, headers: {} }
      document.servers = {
        ...document.servers,
        [serverName]: applyServerSecretsPatch(current, patch ?? { env: {}, headers: {} }),
      }
      return document
    })
  }

  private deleteSecrets(scope: Scope, serverName: string): void {
    const { secrets } = this.scopePaths(scope)
    secretsWriter.updateSync(secrets, (document) => {
      if (!(serverName in document.servers)) return document
      const next = { ...document.servers }
      delete next[serverName]
      document.servers = next
      return document
    })
  }

  private scopePaths(scope: Scope): ScopePaths {
    if (scope.kind === 'workspace') {
      const binding = this.workspace()
      if (!binding) throw new ServiceError('E_APPLY', 'no workspace binding')
      return binding.paths
    }
    return this.options.global
  }

  private loadMerged(): {
    doc: StoreDocument
    global: StoreDocument
    workspace?: StoreDocument
  } {
    const global = loadStore(this.options.global)
    const workspace = this.options.workspace ? loadStore(this.options.workspace.paths) : undefined
    const doc: StoreDocument = {
      ...global,
      activeGroup: { ...(workspace?.activeGroup ?? {}), ...global.activeGroup },
      groups: [...global.groups, ...(workspace?.groups ?? [])],
      customs: [...global.customs, ...(workspace?.customs ?? [])],
      skills: [...global.skills, ...(workspace?.skills ?? [])],
      servers: [...global.servers, ...(workspace?.servers ?? [])],
      skillPolicy: [...(workspace?.skillPolicy ?? []), ...global.skillPolicy],
      disabledPrompts: [
        ...new Set([
          ...(global.disabledPrompts ?? []),
          ...(workspace?.disabledPrompts ?? []),
        ]),
      ].sort(),
    }
    return { doc, global, workspace }
  }

  private buildBootstrap(
    doc: StoreDocument,
    scope: Scope,
    health: Record<string, McpHealthState> = {},
  ): Bootstrap {
    const sectionList = this.options.sections ?? []
    const workspaces = this.workspaceViews(doc)
    return {
      workspaces,
      sections: sectionList,
      skills: visibleSkills(doc, scope).map(skillSummary),
      servers: visibleServers(doc, scope).map(redactServer),
      mcpServers: serverEntries(doc, scope, health),
      dshMcpServers: this.options.dshMcpServers?.() ?? [],
      groups: chainFor(doc, scope).flatMap((sc) => doc.groups.filter((g) => sameScope(g.scope, sc))),
      customs: chainFor(doc, scope).flatMap((sc) => doc.customs.filter((c) => sameScope(c.scope, sc))),
      activeGroup: { ...doc.activeGroup },
      disabledPrompts: [...(doc.disabledPrompts ?? [])].sort(),
      copy: DEFAULT_COPY,
    }
  }

  private diagnostics(doc: StoreDocument, scope: Scope): Diagnostic[] {
    const result: Diagnostic[] = []
    if (scope.kind === 'workspace' && scope.id && !isTrustedWorkspace(doc, scope.id)) {
      result.push({
        code: 'W_TRUST',
        severity: 'warning',
        message: issueMessage('W_TRUST'),
        scope: cloneScope(scope),
      })
    }
    const denied = denyCount(doc, scope)
    if (denied > 0) {
      result.push({
        code: 'W_TOOL',
        severity: 'info',
        message: issueMessage('W_TOOL', `${denied} 个工具被生效配置集禁用`),
        scope: cloneScope(scope),
      })
    }
    const shadowed = shadowCount(doc, scope)
    if (shadowed > 0) {
      result.push({
        code: 'W_TOOL',
        severity: 'info',
        message: issueMessage('W_TOOL', `${shadowed} 个技能被生效配置集遮蔽`),
        scope: cloneScope(scope),
      })
    }
    return result
  }

  private workspaceViews(doc: StoreDocument): WorkspaceRecord[] {
    const provided = this.options.workspaces ?? []
    if (provided.length) {
      return provided.map((w) => ({ ...w, trusted: isTrustedWorkspace(doc, w.id) }))
    }
    return doc.workspaces.map((w) => ({
      id: w.id,
      title: w.id,
      path: '',
      trusted: w.trusted === true,
    }))
  }

  private resolveScope(scope: Scope, state: { doc: StoreDocument }): Scope {
    if (scope.kind === 'global') return scope
    const id = scope.id ?? this.options.workspace?.id
    if (!id) return { kind: 'global' }
    const trusted = isTrustedWorkspace(state.doc, id)
    return trusted ? { kind: 'workspace', id } : { kind: 'global' }
  }

  private requestedScope(scope: Scope): Scope {
    if (scope.kind === 'global') return scope
    return { kind: 'workspace', id: scope.id ?? this.options.workspace?.id ?? null }
  }

  private requireWriteScope(scope: Scope | undefined): Scope {
    if (!scope) throw new ServiceError('E_PAYLOAD', 'command requires a scope')
    if (scope.kind === 'workspace') {
      const id = scope.id ?? this.options.workspace?.id
      if (!id) throw new ServiceError('E_PAYLOAD', 'workspace scope requires an id')
      return { kind: 'workspace', id }
    }
    return { kind: 'global' }
  }

  private workspace(): WorkspaceBinding | undefined {
    return this.options.workspace
  }

  /** 指向另一个已知工作区的 store；宿主没登记或没有路径时不做任何写入。 */
  private otherWorkspacePaths(id: string): ScopePaths {
    const record = this.options.workspaces?.find((w) => w.id === id)
    if (!record || !record.path) {
      throw new ServiceError('E_APPLY', 'workspace path unavailable: ' + id)
    }
    return workspacePaths(record.path, record.id)
  }

  private normalizeSkill(skill: SkillRecord, scope: Scope): SkillRecord {
    if (typeof skill.text !== 'string') {
      throw new ServiceError('E_PAYLOAD', 'skill text is required')
    }
    const text = skill.text
    if (byteLengthUtf8(text) > MAX_SKILL_TEXT_BYTES) {
      throw new ServiceError('E_SKILL_TOO_LARGE', '技能正文超过 ' + MAX_SKILL_TEXT_BYTES + ' 字节')
    }
    const next: SkillRecord = {
      ...skill,
      name: normalizeSkillName(skill.name) || skill.name,
      scope: scope.kind,
      wsId: scope.kind === 'workspace' ? scope.id ?? undefined : undefined,
      bytes: Buffer.byteLength(text, 'utf8'),
      model: Boolean(skill.model),
      user: Boolean(skill.user),
    }
    if (typeof skill.whenToUse === 'string' && skill.whenToUse.trim()) {
      next.whenToUse = skill.whenToUse.trim()
    } else {
      delete next.whenToUse
    }
    return next
  }

  private normalizeServer(server: McpServerRecord, scope: Scope): McpServerRecord {
    const { env, headers, ...record } = server as McpServerRecord & {
      env?: Record<string, string>
      headers?: Record<string, string>
    }
    const normalized = {
      ...(record as McpServerRecord),
      scope: scope.kind,
      wsId: scope.kind === 'workspace' ? scope.id ?? undefined : undefined,
      envKeys: uniqueKeys(record.envKeys, Object.keys(env ?? {})),
      headerKeys: uniqueKeys(record.headerKeys, Object.keys(headers ?? {})),
    } as unknown as Record<string, unknown>
    return normalized as unknown as McpServerRecord
  }

  private localCustom(doc: StoreDocument, scope: Scope, id: string): CustomPromptRecord {
    const found = doc.customs.find((c) => c.id === id && sameScope(c.scope, scope))
    if (!found) throw new ServiceError('E_PAYLOAD', `custom not found: ${id}`)
    return found
  }

  private localSkill(doc: StoreDocument, scope: Scope, name: string): SkillRecord {
    const found = doc.skills.find((s) => s.name === name && sameScope(skillScope(s), scope))
    if (found) return found
    const visible = visibleSkills(doc, scope).find((s) => s.name === name)
    if (!visible) throw new ServiceError('E_PAYLOAD', `skill not found: ${name}`)
    const copy: SkillRecord = {
      ...visible,
      scope: scope.kind,
      wsId: scope.kind === 'workspace' ? scope.id ?? undefined : undefined,
    }
    doc.skills.push(copy)
    return copy
  }

  private localServer(doc: StoreDocument, scope: Scope, name: string): McpServerRecord {
    const found = doc.servers.find((s) => s.name === name && sameScope(serverScope(s), scope))
    if (found) return found
    const visible = visibleServers(doc, scope).find((s) => s.name === name)
    if (!visible) throw new ServiceError('E_PAYLOAD', `server not found: ${name}`)
    const copy: McpServerRecord = {
      ...visible,
      scope: scope.kind,
      wsId: scope.kind === 'workspace' ? scope.id ?? undefined : undefined,
    }
    doc.servers.push(copy)
    return copy
  }
}

function cloneScope(scope: Scope): Scope {
  return { kind: scope.kind, id: scope.kind === 'workspace' ? scope.id ?? null : undefined }
}

function skillScope(skill: SkillRecord): Scope {
  return skill.scope === 'workspace'
    ? { kind: 'workspace', id: skill.wsId ?? null }
    : { kind: 'global' }
}

function serverScope(server: McpServerRecord): Scope {
  return server.scope === 'workspace'
    ? { kind: 'workspace', id: server.wsId ?? null }
    : { kind: 'global' }
}

function uniqueKeys(current: string[] | undefined, extra: string[]): string[] {
  return [...new Set([...(current ?? []), ...extra])]
}

function redactServer(server: McpServerRecord): McpServerRecord {
  const rest = { ...server } as unknown as Record<string, unknown>
  delete rest.env
  delete rest.headers
  return rest as unknown as McpServerRecord
}

function upsertTrust(doc: StoreDocument, workspaceId: string, trusted: boolean): void {
  const entry = doc.workspaces.find((w) => w.id === workspaceId)
  if (entry) entry.trusted = trusted
  else doc.workspaces.push({ id: workspaceId, trusted })
}
