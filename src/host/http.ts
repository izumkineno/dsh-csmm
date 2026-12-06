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
import { AppError, issueMessage, toAppError } from '../shared/lib/errors'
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
      const prompts = deps.promptList ? await deps.promptList(request.sessionId, request.presetId) : []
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
