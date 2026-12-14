/** 浏览器侧 RPC 传输：命令、超时与结构化错误。 */

import type {
  Bootstrap,
  Command,
  CommandInput,
  DshSkillDetailResult,
  McpProbeOutcome,
  McpServerRecord,
  PromptSectionView,
  RpcError,
  RpcRequest,
  Scope,
  SkillCatalogResult,
  SkillSourceBackupsResult,
  SkillSourceRestoreResult,
  SkillSourceSaveResult,
  SkillTextsResult,
  Snapshot,
  StoreLockClearResult,
  StoreLockInspection,
} from '../shared/types'
import { isIssueCode, type IssueCode } from '../shared/issues'
import { issueMessage } from '../shared/lib/errors'

const ROUTE = '/dsh-csmm/rpc'

/** 默认请求超时：30 秒。挂起的请求必须失败，否则单例写队列会永久停在 pending。 */
export const RPC_TIMEOUT_MS = 30_000

/** 失败的宿主 RPC，保留宿主错误码与 HTTP 状态。 */
export class HostError extends Error {
  readonly code: IssueCode
  readonly status: number | undefined

  constructor(code: IssueCode, status: number | undefined, message: string) {
    super(message)
    this.name = 'HostError'
    this.code = code
    this.status = status
  }
}

/**
 * RPC 超时：保留已登记的 E_HTTP 码与 HTTP 语义，附带实际超时毫秒数；
 * 调用方可用 instanceof RpcTimeoutError 区分钟摆与网络错误。
 */
export class RpcTimeoutError extends HostError {
  readonly timeoutMs: number

  constructor(timeoutMs: number) {
    super('E_HTTP', undefined, issueMessage('E_HTTP', `宿主请求超时（${timeoutMs}ms）`))
    this.name = 'RpcTimeoutError'
    this.timeoutMs = timeoutMs
  }
}

export interface RpcRequestOptions {
  /** 可注入的请求超时（毫秒）；默认 RPC_TIMEOUT_MS（30s）。 */
  timeoutMs?: number
}

/** 宿主 RPC 端点返回的 JSON envelope。 */
export interface RpcResponse {
  ok?: boolean
  snapshot?: Snapshot
  outcome?: McpProbeOutcome
  prompts?: PromptSectionView[]
  catalog?: SkillCatalogResult
  texts?: Record<string, string>
  missing?: string[]
  detail?: DshSkillDetailResult
  saved?: SkillSourceSaveResult
  backups?: SkillSourceBackupsResult
  restored?: SkillSourceRestoreResult
  locks?: StoreLockInspection[]
  cleared?: boolean
  error?: RpcError
}

export async function requestRpc(
  body: RpcRequest & { workspaceRoot?: string },
  options: RpcRequestOptions = {},
): Promise<RpcResponse> {
  const timeoutMs = options.timeoutMs ?? RPC_TIMEOUT_MS
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    let response: Response
    let raw: string
    try {
      response = await fetch(ROUTE, {
        method: 'POST',
        // 自定义头与 host 侧 RPC_CLIENT_HEADER 对齐；两侧测试各自断言，漂移会被测试抓到。
        headers: { 'content-type': 'application/json', 'x-dsh-csmm-rpc': '1' },
        body: JSON.stringify(body),
        signal: controller.signal,
      })
      raw = await response.text()
    } catch (error) {
      // 只有本次超时触发的 abort 才改写成超时错误；其它网络错误原样抛出。
      if (controller.signal.aborted) throw new RpcTimeoutError(timeoutMs)
      throw error
    }
    let payload: RpcResponse = {}
    try {
      payload = raw ? (JSON.parse(raw) as RpcResponse) : {}
    } catch {
      payload = {}
    }
    if (!response.ok || payload.ok === false) {
      const code: IssueCode = isIssueCode(payload.error?.code) ? payload.error.code : 'E_HTTP'
      const message =
        payload.error?.message ?? (raw || issueMessage('E_HTTP', `HTTP ${response.status}`))
      throw new HostError(code, response.status, message)
    }
    return payload
  } finally {
    clearTimeout(timer)
  }
}

export function commandScope(command: CommandInput): Scope | undefined {
  if (command.type === 'skill.copy') return command.to
  return 'scope' in command ? command.scope : undefined
}

export interface RpcSession {
  bootstrap(): Bootstrap
  load(scope: Scope, workspaceRoot?: string): Promise<Bootstrap>
  send(command: CommandInput, workspaceRoot?: string): Promise<void>
  snapshot(scope?: Scope): Promise<Snapshot>
  dispatch(command: CommandInput): Promise<Snapshot>
  revision(): number
  testConnection(server: McpServerRecord): Promise<McpProbeOutcome>
  listPrompts(sessionId?: string, presetId?: string): Promise<PromptSectionView[]>
  listDshSkills(scope?: Scope): Promise<SkillCatalogResult>
  getSkillTexts(names: string[], scope?: Scope): Promise<SkillTextsResult>
  getDshSkill(name: string, scope?: Scope): Promise<DshSkillDetailResult>
  saveDshSkillSource(
    name: string,
    text: string,
    expectedSha256: string,
    scope: Scope,
  ): Promise<SkillSourceSaveResult>
  listDshSkillBackups(name: string, scope: Scope): Promise<SkillSourceBackupsResult>
  restoreDshSkillBackup(
    name: string,
    file: string,
    expectedSha256: string,
    scope: Scope,
  ): Promise<SkillSourceRestoreResult>
  listStoreLocks(scope?: Scope): Promise<StoreLockInspection[]>
  clearStoreLock(
    kind: 'global' | 'workspace',
    id: string | undefined,
    expectedFingerprint: string,
  ): Promise<StoreLockClearResult>
}

/**
 * 一个客户端 RPC 会话：保留最新快照、请求的工作区根，并给每次写入盖上
 * 当前 revision。
 */
export function createRpcSession(
  initial?: Snapshot,
  workspaceRoot?: string,
  options: RpcRequestOptions = {},
): RpcSession {
  let current = initial
  let root = workspaceRoot
  let readId = 0

  /** 会话内所有请求共用同一份超时配置（默认 30s，测试可注入更短的值）。 */
  const post = (body: Parameters<typeof requestRpc>[0]): Promise<RpcResponse> =>
    requestRpc(body, options)

  const syncRoot = (nextRoot?: string): void => {
    if (nextRoot !== undefined) root = nextRoot || undefined
  }

  const requireCurrent = (): Snapshot => {
    if (!current) throw new HostError('E_STATE', undefined, issueMessage('E_STATE', '宿主快照尚未加载'))
    return current
  }

  const applySnapshot = (result: RpcResponse, id: number): Snapshot => {
    if (!result.snapshot) {
      throw new HostError('E_PROTOCOL', undefined, issueMessage('E_PROTOCOL', 'snapshot missing from response'))
    }
    if (id === readId) current = result.snapshot
    return result.snapshot
  }

  const dispatchCommand = async (command: CommandInput): Promise<Snapshot> => {
    const typed = { ...command, expectedRevision: requireCurrent().revision } as Command
    const id = ++readId
    const result = await post({
      method: 'dispatch',
      command: typed,
      scope: commandScope(typed),
      workspaceRoot: root,
    })
    return applySnapshot(result, id)
  }

  return {
    bootstrap(): Bootstrap {
      return requireCurrent().bootstrap
    },
    async load(scope: Scope, nextRoot?: string): Promise<Bootstrap> {
      syncRoot(nextRoot)
      const id = ++readId
      const result = await post({ method: 'snapshot', scope, workspaceRoot: root })
      return applySnapshot(result, id).bootstrap
    },
    async send(command: CommandInput, nextRoot?: string): Promise<void> {
      syncRoot(nextRoot)
      await dispatchCommand(command)
    },
    async snapshot(scope?: Scope): Promise<Snapshot> {
      if (!scope) return requireCurrent()
      const id = ++readId
      const result = await post({ method: 'snapshot', scope, workspaceRoot: root })
      return applySnapshot(result, id)
    },
    async dispatch(command: CommandInput): Promise<Snapshot> {
      return dispatchCommand(command)
    },
    revision(): number {
      return requireCurrent().revision
    },
    async testConnection(server: McpServerRecord): Promise<McpProbeOutcome> {
      const result = await post({ method: 'testConnection', server, workspaceRoot: root })
      if (!result.outcome) {
        throw new HostError('E_PROTOCOL', undefined, issueMessage('E_PROTOCOL', 'outcome missing from response'))
      }
      return result.outcome
    },
    async listPrompts(sessionId?: string, presetId?: string): Promise<PromptSectionView[]> {
      const result = await post({
        method: 'promptList',
        sessionId,
        presetId,
        workspaceRoot: root,
      })
      const prompts = result.prompts
      if (!Array.isArray(prompts)) {
        throw new HostError('E_PROTOCOL', undefined, issueMessage('E_PROTOCOL', 'prompts missing from response'))
      }
      return prompts
    },
    async listDshSkills(scope?: Scope): Promise<SkillCatalogResult> {
      const result = await post({ method: 'skillCatalog', scope, workspaceRoot: root })
      if (!result.catalog) {
        throw new HostError('E_PROTOCOL', undefined, issueMessage('E_PROTOCOL', 'catalog missing from response'))
      }
      return result.catalog
    },
    async getSkillTexts(names: string[], scope?: Scope): Promise<SkillTextsResult> {
      const result = await post({ method: 'skillTexts', names, scope, workspaceRoot: root })
      if (!result.texts || !result.missing) {
        throw new HostError('E_PROTOCOL', undefined, issueMessage('E_PROTOCOL', 'texts missing from response'))
      }
      return { texts: result.texts, missing: result.missing }
    },
    async getDshSkill(name: string, scope?: Scope): Promise<DshSkillDetailResult> {
      const result = await post({
        method: 'skillDetail',
        skillName: name,
        scope,
        workspaceRoot: root,
      })
      if (!result.detail) {
        throw new HostError('E_PROTOCOL', undefined, issueMessage('E_PROTOCOL', 'detail missing from response'))
      }
      return result.detail
    },
    async saveDshSkillSource(
      name: string,
      text: string,
      expectedSha256: string,
      scope: Scope,
    ): Promise<SkillSourceSaveResult> {
      if (!scope || scope.kind !== 'workspace' || !scope.id) {
        throw new HostError('E_PAYLOAD', undefined, '工作区技能源保存必须带 scope.id')
      }
      const result = await post({
        method: 'skillSourceSave',
        skillName: name,
        scope,
        workspaceRoot: root,
        text,
        expectedSha256,
      })
      if (!result.saved) {
        throw new HostError('E_PROTOCOL', undefined, issueMessage('E_PROTOCOL', 'saved missing from response'))
      }
      return result.saved
    },
    async listDshSkillBackups(name: string, scope: Scope): Promise<SkillSourceBackupsResult> {
      if (!scope || scope.kind !== 'workspace' || !scope.id) {
        throw new HostError('E_PAYLOAD', undefined, '工作区技能历史版本必须带 scope.id')
      }
      const result = await post({
        method: 'skillSourceBackups',
        skillName: name,
        scope,
        workspaceRoot: root,
      })
      if (!result.backups) {
        throw new HostError('E_PROTOCOL', undefined, issueMessage('E_PROTOCOL', 'backups missing from response'))
      }
      return result.backups
    },
    async restoreDshSkillBackup(
      name: string,
      file: string,
      expectedSha256: string,
      scope: Scope,
    ): Promise<SkillSourceRestoreResult> {
      if (!scope || scope.kind !== 'workspace' || !scope.id) {
        throw new HostError('E_PAYLOAD', undefined, '工作区技能历史版本恢复必须带 scope.id')
      }
      const result = await post({
        method: 'skillSourceRestore',
        skillName: name,
        scope,
        workspaceRoot: root,
        file,
        expectedSha256,
      })
      if (!result.restored) {
        throw new HostError('E_PROTOCOL', undefined, issueMessage('E_PROTOCOL', 'restored missing from response'))
      }
      return result.restored
    },
    async listStoreLocks(scope?: Scope): Promise<StoreLockInspection[]> {
      const result = await post({ method: 'storeLocks', scope, workspaceRoot: root })
      if (!result.locks) {
        throw new HostError('E_PROTOCOL', undefined, issueMessage('E_PROTOCOL', 'locks missing from response'))
      }
      return result.locks
    },
    async clearStoreLock(
      kind: 'global' | 'workspace',
      id: string | undefined,
      expectedFingerprint: string,
    ): Promise<StoreLockClearResult> {
      const result = await post({
        method: 'storeLockClear',
        kind,
        id,
        expectedFingerprint,
        workspaceRoot: root,
      })
      if (result.cleared === undefined) {
        throw new HostError('E_PROTOCOL', undefined, issueMessage('E_PROTOCOL', 'cleared missing from response'))
      }
      return { cleared: result.cleared }
    },
  }
}
