/** host HTTP RPC：路由、命令分发与错误映射。 */

import type { IncomingMessage, ServerResponse } from 'node:http'
import type {
  Command,
  McpHealthSnapshot,
  McpProbeOutcome,
  PromptSectionView,
  RpcRequest,
  Scope,
} from '../shared/types'
import { AppError, issueHttpStatus, issueMessage, toAppError } from '../shared/lib/errors'
import type { IssueCode } from '../shared/issues'
import { redactSecretsText } from './mcp/tokens'
import type { CsmmService } from './service'

/** RPC 层驱动的 MCP 运行时切片；宿主把 McpRuntime 适配到它。 */
export interface McpRuntimeApi {
  snapshot(): McpHealthSnapshot
  probe(name: string, scope?: Scope): Promise<McpProbeOutcome>
  handleCommand(command: Command): Promise<void>
}

export interface RpcDeps {
  service(workspaceRoot?: string, skillScope?: unknown): Promise<CsmmService>
  skillScope?(): Promise<{ key: unknown; dispose?: () => Promise<void> } | undefined>
  runtime?: McpRuntimeApi
  onChanged?(command?: Command): void
  promptList?(sessionId?: string, presetId?: string): Promise<PromptSectionView[]>
}

export interface RpcResult {
  status: number
  body: unknown
}

const LOOPBACK_HOSTNAMES = new Set(['127.0.0.1', 'localhost', '[::1]', '::1'])
/** 客户端必须带的自定义头：浏览器跨源请求带不上它，除非先过 CORS 预检。 */
const RPC_CLIENT_HEADER = 'x-dsh-csmm-rpc'

interface TransportRejection {
  status: number
  code: IssueCode
  detail: string
}

/**
 * RPC 传输边界：只接受本机回环 Host、与 Host 同 host:port 的 Origin、带自定义头的 JSON。
 *
 * 这里挡的是浏览器跨源调用与 DNS rebinding（恶意域名解析到 127.0.0.1）。它挡不住
 * 本机任意进程——curl 可以伪造 Host、Origin 与自定义头，因此这不是进程鉴权。
 * 真正的鉴权需要宿主提供 token/会话 API；当前宿主（app.asar 不可读）没有暴露，
 * 残余风险由调用方与用户自行承担。
 */
function checkTransport(req: IncomingMessage): TransportRejection | undefined {
  const hostHeader = req.headers.host
  if (!hostHeader) {
    return { status: 403, code: 'E_ORIGIN', detail: '缺少 Host 头' }
  }
  let hostname: string
  try {
    hostname = new URL(`http://${hostHeader}`).hostname.toLowerCase()
  } catch {
    return { status: 403, code: 'E_ORIGIN', detail: `Host 头不可解析：${hostHeader}` }
  }
  if (!LOOPBACK_HOSTNAMES.has(hostname)) {
    return { status: 403, code: 'E_ORIGIN', detail: `非本机 Host：${hostHeader}` }
  }
  const origin = req.headers.origin
  if (origin !== undefined) {
    if (typeof origin !== 'string') {
      return { status: 403, code: 'E_ORIGIN', detail: 'Origin 头不合法' }
    }
    let originHost: string
    try {
      originHost = new URL(origin).host
    } catch {
      return { status: 403, code: 'E_ORIGIN', detail: `Origin 不可解析：${origin}` }
    }
    if (originHost.toLowerCase() !== hostHeader.toLowerCase()) {
      return { status: 403, code: 'E_ORIGIN', detail: `Origin 与 Host 不同源：${origin}` }
    }
  }
  if (req.headers[RPC_CLIENT_HEADER] !== '1') {
    return { status: 403, code: 'E_ORIGIN', detail: '缺少 RPC 客户端标识头' }
  }
  const contentType = req.headers['content-type']
  if (
    typeof contentType !== 'string' ||
    contentType.split(';')[0]?.trim().toLowerCase() !== 'application/json'
  ) {
    return { status: 415, code: 'E_CONTENT_TYPE', detail: 'Content-Type 必须是 application/json' }
  }
  return undefined
}

const MAX_BODY_BYTES = 1_000_000

export async function handleRpc(
  deps: RpcDeps,
  request: RpcRequest & { workspaceRoot?: string },
): Promise<RpcResult> {
  try {
    if (request.method === 'snapshot') {
      const service = await deps.service(request.workspaceRoot)
      return { status: 200, body: { ok: true, snapshot: service.snapshot(request.scope) } }
    }
    if (request.method === 'dispatch') {
      if (!request.command) return fail(400, 'E_PAYLOAD', 'command is required')
      const service = await deps.service(request.workspaceRoot)
      const snapshot = service.dispatch(request.command)
      deps.onChanged?.(request.command)
      return { status: 200, body: { ok: true, snapshot } }
    }
    if (request.method === 'promptList') {
      // 目录读不到与“目录为空”是两件事：宿主没接入时必须可判别地失败，
      // 否则配置集编辑器会把“拿不到工具候选”当成“没有工具”。
      if (!deps.promptList) {
        return fail(issueHttpStatus('E_STATE'), 'E_STATE', '宿主未接入提示词目录')
      }
      const prompts = await deps.promptList(request.sessionId, request.presetId)
      return { status: 200, body: { ok: true, prompts } }
    }
    if (request.method === 'skillTexts') {
      const names = request.names
      if (
        !Array.isArray(names) ||
        names.length < 1 ||
        names.length > 500 ||
        names.some((name) => typeof name !== 'string' || !name)
      ) {
        return fail(400, 'E_PAYLOAD', 'names must be 1..500 non-empty strings')
      }
      const texts = await withSkillService(deps, request.workspaceRoot, async (service) =>
        service.getSkillTexts(names as string[], request.scope))
      return { status: 200, body: { ok: true, texts: texts.texts, missing: texts.missing } }
    }
    if (request.method === 'skillCatalog') {
      const catalog = await withSkillService(deps, request.workspaceRoot, (service) =>
        service.listDshSkills(request.scope))
      // 无注册表 / 注册表报错 / 工作区根缺失时 errors 非空：这是“读不到”，
      // 不能再用 200 + 空 skills 伪装成“没有技能”。
      if (catalog.errors.length > 0) {
        return fail(
          issueHttpStatus('E_STATE'),
          'E_STATE',
          'DSH 技能目录读取失败：' + catalog.errors.join('；'),
        )
      }
      return { status: 200, body: { ok: true, catalog } }
    }
    if (request.method === 'skillDetail') {
      if (!request.skillName) return fail(400, 'E_PAYLOAD', 'skillName is required')
      const detail = await withSkillService(deps, request.workspaceRoot, (service) =>
        service.getDshSkill(request.skillName as string, request.scope))
      return { status: 200, body: { ok: true, detail } }
    }
    if (request.method === 'skillSourceSave') {
      if (
        !request.skillName ||
        typeof request.text !== 'string' ||
        typeof request.expectedSha256 !== 'string' ||
        !request.scope ||
        request.scope.kind !== 'workspace' ||
        !request.scope.id
      ) {
        return fail(400, 'E_PAYLOAD', 'skillName, workspace scope, text and expectedSha256 are required')
      }
      const saved = await withSkillService(deps, request.workspaceRoot, (service) =>
        service.saveDshSkillSource(
          request.skillName as string,
          request.scope as { kind: 'workspace'; id: string },
          request.text as string,
          request.expectedSha256 as string,
        ))
      return { status: 200, body: { ok: true, saved } }
    }
    if (request.method === 'skillSourceBackups') {
      if (
        !request.skillName ||
        !request.scope ||
        request.scope.kind !== 'workspace' ||
        !request.scope.id
      ) {
        return fail(400, 'E_PAYLOAD', 'skillName and workspace scope are required')
      }
      const backups = await withSkillService(deps, request.workspaceRoot, (service) =>
        service.listDshSkillBackups(
          request.skillName as string,
          request.scope as { kind: 'workspace'; id: string },
        ))
      return { status: 200, body: { ok: true, backups } }
    }
    if (request.method === 'skillSourceRestore') {
      if (
        !request.skillName ||
        typeof request.file !== 'string' ||
        typeof request.expectedSha256 !== 'string' ||
        !request.scope ||
        request.scope.kind !== 'workspace' ||
        !request.scope.id
      ) {
        return fail(400, 'E_PAYLOAD', 'skillName, file, workspace scope and expectedSha256 are required')
      }
      const restored = await withSkillService(deps, request.workspaceRoot, (service) =>
        service.restoreDshSkillBackup(
          request.skillName as string,
          request.scope as { kind: 'workspace'; id: string },
          request.file as string,
          request.expectedSha256 as string,
        ))
      return { status: 200, body: { ok: true, restored } }
    }
    if (request.method === 'storeLocks') {
      const service = await deps.service(request.workspaceRoot)
      return { status: 200, body: { ok: true, locks: service.listStoreLocks(request.scope) } }
    }
    if (request.method === 'storeLockClear') {
      if (
        (request.kind !== 'global' && request.kind !== 'workspace') ||
        typeof request.expectedFingerprint !== 'string' ||
        !request.expectedFingerprint ||
        (request.kind === 'workspace' && !request.id)
      ) {
        return fail(400, 'E_PAYLOAD', 'kind, workspace id and expectedFingerprint are required')
      }
      const service = await deps.service(request.workspaceRoot)
      const result = service.clearStoreLock(
        request.kind,
        request.kind === 'workspace' ? request.id : undefined,
        request.expectedFingerprint,
      )
      return { status: 200, body: { ok: true, cleared: result.cleared } }
    }
    if (request.method === 'testConnection') {
      if (!request.server) return fail(400, 'E_PAYLOAD', 'server is required')
      const scope: Scope | undefined =
        request.scope ??
        (request.server.scope === 'workspace'
          ? { kind: 'workspace', id: request.server.wsId ?? null }
          : { kind: 'global' })
      if (!deps.runtime) {
        return fail(500, 'E_MCP_INTERNAL', '宿主未接入 MCP 运行时，无法测试连接')
      }
      try {
        const outcome = await deps.runtime.probe(request.server.name, scope)
        return { status: 200, body: { ok: true, outcome } }
      } catch (error) {
        return { status: 200, body: { ok: true, outcome: outcomeFromError(error) } }
      }
    }
    return fail(400, 'E_KIND', `unknown method: ${String(request.method)}`)
  } catch (error) {
    return mapServiceError(error)
  }
}

async function withSkillService<T>(
  deps: RpcDeps,
  workspaceRoot: string | undefined,
  run: (service: CsmmService) => Promise<T>,
): Promise<T> {
  const view = await deps.skillScope?.()
  try {
    return await run(await deps.service(workspaceRoot, view?.key))
  } finally {
    try {
      await view?.dispose?.()
    } catch {
      // 释放只读预设作用域不得让请求失败
    }
  }
}

/** testConnection 总是返回 200 和结构化结果，即使是抛出的失败。 */
function outcomeFromError(error: unknown): McpProbeOutcome {
  const normalized = toAppError(error, 'E_MCP_INTERNAL')
  const code = normalized.code.startsWith('E_MCP_')
    ? (normalized.code as McpProbeOutcome['code'])
    : 'E_MCP_INTERNAL'
  const detail = redactSecretsText(normalized.detail)
  return {
    status: 'error',
    code,
    tools: [],
    toolCount: 0,
    latencyMs: 0,
    message: detail || code || 'E_MCP_INTERNAL',
    toast: '连接测试失败',
  }
}

function mapServiceError(error: unknown): RpcResult {
  const normalized = toAppError(error)
  return fail(
    normalized.httpStatus,
    normalized.code,
    redactSecretsText(normalized.detail),
  )
}

export function createRpcHandler(
  deps: RpcDeps,
): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  return async (req, res) => {
    const send = (status: number, body: unknown): void => {
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(body))
    }
    if (req.method !== 'POST') {
      send(405, { ok: false, error: { code: 'E_METHOD', message: issueMessage('E_METHOD') } })
      return
    }
    const rejection = checkTransport(req)
    if (rejection) {
      send(rejection.status, fail(rejection.status, rejection.code, rejection.detail).body)
      return
    }
    let parsed: RpcRequest & { workspaceRoot?: string }
    try {
      const raw = await readBody(req)
      parsed = JSON.parse(raw) as RpcRequest & { workspaceRoot?: string }
    } catch (error) {
      const app = error instanceof AppError
        ? error
        : new AppError('E_PARSE', error instanceof Error ? error.message : String(error))
      send(app.httpStatus, {
        ok: false,
        error: { code: app.code, message: app.message },
      })
      return
    }
    try {
      const result = await handleRpc(deps, parsed)
      send(result.status, result.body)
    } catch (error) {
      const app = toAppError(error)
      send(app.httpStatus, {
        ok: false,
        error: { code: app.code, message: app.message },
      })
    }
  }
}

function fail(status: number, code: IssueCode, detail?: string): RpcResult {
  return {
    status,
    body: { ok: false, error: { code, message: issueMessage(code, detail) } },
  }
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buffer.length
    if (size > MAX_BODY_BYTES) {
      throw new AppError('E_PAYLOAD', `请求体超过 ${MAX_BODY_BYTES} 字节`)
    }
    chunks.push(buffer)
  }
  return Buffer.concat(chunks).toString('utf8')
}
