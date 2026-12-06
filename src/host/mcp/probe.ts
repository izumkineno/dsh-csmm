/** 单次探测编排与结果归一。 */

import type {
  McpProbeOutcome,
  McpProbeStatus,
  McpProbeTool,
  McpServerRecord,
  ServerSecrets,
} from '../../shared/types'
import { toMcpRuntimeError } from './errors'
import { redactSecretValues, redactSecretsText } from './tokens'
import type { McpBackend, ProbeReport } from './types'

interface ProbeRequest {
  server: McpServerRecord
  secrets: ServerSecrets
  trusted: boolean
  backend: McpBackend
  now?: () => number
}

/** 未受信任工作区的统一结果：不启动进程、不读取密钥。 */
export function untrustedProbeOutcome(server: McpServerRecord): McpProbeOutcome {
  return {
    status: 'error',
    code: 'E_MCP_WORKSPACE_UNTRUSTED',
    message: '未受信任的工作区不允许探测 MCP 服务器',
    toast: '请先信任当前工作区',
    toolCount: 0,
    tools: configuredTools(server),
    latencyMs: 0,
  }
}

/** 运行一次探测并规范化结果；每条消息都会擦除密钥。 */
export async function probeServer(request: ProbeRequest): Promise<McpProbeOutcome> {
  const now = request.now ?? Date.now
  const started = now()
  const configured = configuredTools(request.server)
  const secretValues = [
    ...Object.values(request.secrets.env),
    ...Object.values(request.secrets.headers),
  ]
  if (!request.trusted) {
    return untrustedProbeOutcome(request.server)
  }
  try {
    const report = await request.backend.probe(request.server, request.secrets, { now })
    const tools = mergeTools(request.server, report.tools)
    if (report.status === 'connected') {
      return {
        status: 'connected',
        ...(report.protocolVersion === undefined
          ? {}
          : { protocolVersion: report.protocolVersion }),
        ...(report.serverInfo === undefined ? {} : { serverInfo: report.serverInfo }),
        message: connectedMessage(request.server, report, tools.length),
        toast: '连接成功',
        toolCount: tools.length,
        tools,
        latencyMs: report.latencyMs,
      }
    }
    return {
      status: report.status,
      code: report.code ?? defaultCode(report.status),
      message:
        scrub(report.message ?? failureMessage(report.status), secretValues) ||
        failureMessage(report.status),
      toast: failureToast(report.status),
      toolCount: 0,
      tools: configured,
      latencyMs: report.latencyMs,
    }
  } catch (error) {
    const runtimeError = toMcpRuntimeError(error, 'E_MCP_TRANSPORT')
    return {
      status: statusFromCode(runtimeError.code),
      code: runtimeError.code,
      message: scrub(runtimeError.detail, secretValues) || runtimeError.code,
      toast: failureToast(statusFromCode(runtimeError.code)),
      toolCount: 0,
      tools: configured,
      latencyMs: Math.max(0, now() - started),
    }
  }
}

function configuredTools(server: McpServerRecord): McpProbeTool[] {
  return server.tools.map((tool) => ({ name: tool.name, on: tool.on }))
}

function mergeTools(server: McpServerRecord, discovered: ProbeReport['tools']): McpProbeTool[] {
  const on = new Map(server.tools.map((tool) => [tool.name, tool.on]))
  const result: McpProbeTool[] = discovered.map((tool) => ({
    name: tool.name,
    ...(tool.description === undefined ? {} : { description: tool.description }),
    on: on.get(tool.name) === true,
  }))
  const seen = new Set(result.map((tool) => tool.name))
  for (const tool of server.tools) {
    if (seen.has(tool.name)) continue
    result.push({ name: tool.name, on: tool.on })
  }
  return result
}

function statusFromCode(code: string): McpProbeStatus {
  if (code === 'E_MCP_TIMEOUT') return 'timeout'
  if (code === 'E_MCP_AUTH') return 'auth'
  return 'error'
}

function defaultCode(status: ProbeReport['status']): ProbeReport['code'] {
  if (status === 'timeout') return 'E_MCP_TIMEOUT'
  if (status === 'auth') return 'E_MCP_AUTH'
  return 'E_MCP_TRANSPORT'
}

function connectedMessage(
  server: McpServerRecord,
  report: ProbeReport,
  toolCount: number,
): string {
  const name = report.serverInfo?.name ?? server.name
  const version = report.serverInfo?.version ? ' ' + report.serverInfo.version : ''
  const protocol = report.protocolVersion ? `（协议 ${report.protocolVersion}）` : ''
  return `已连接 ${name}${version}${protocol}，发现 ${toolCount} 个工具，耗时 ${report.latencyMs} ms`
}

function failureMessage(status: ProbeReport['status']): string {
  if (status === 'timeout') return 'MCP 探测超时'
  if (status === 'auth') return 'MCP 服务器要求认证'
  return 'MCP 探测失败'
}

function failureToast(status: ProbeReport['status']): string {
  if (status === 'timeout') return '连接超时'
  if (status === 'auth') return '需要认证'
  if (status === 'connected') return '连接成功'
  return '连接测试失败'
}

function scrub(text: string, values: string[]): string {
  return redactSecretValues(redactSecretsText(text), values)
}
