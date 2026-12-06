import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { getDefaultEnvironment, StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { UnauthorizedError } from '@modelcontextprotocol/sdk/client/auth.js'
import { ErrorCode, McpError } from '@modelcontextprotocol/sdk/types.js'
import type { McpServerInfo, McpServerRecord, McpToolInfo, ServerSecrets } from '../../../shared/types'
import { MCP_TIMEOUTS, truncateText, withDeadline } from '../connection'
import { McpRuntimeError } from '../errors'
import { redactSecretValues, redactSecretsText } from '../tokens'
import type { McpBackend, ProbeOptions, ProbeReport } from '../types'

/** Client name reported in the MCP initialize handshake. */
export const SDK_CLIENT_VERSION = '0.1.0'

const MAX_TOOLS = 2000

export interface SdkBackendOptions {
  clientName?: string
  clientVersion?: string
}

interface ProbeFailure {
  status: 'timeout' | 'auth' | 'error'
  code: ProbeReport['code']
  message: string
}

/**
 * Production backend: one short-lived SDK client per probe.
 * It connects, negotiates initialize, lists tools, and always closes the transport.
 */
export function createSdkBackend(options: SdkBackendOptions = {}): McpBackend {
  const clientName = options.clientName ?? 'dsh-csmm'
  const clientVersion = options.clientVersion ?? SDK_CLIENT_VERSION
  return {
    async probe(
      server: McpServerRecord,
      secrets: ServerSecrets,
      probeOptions: ProbeOptions = {},
    ): Promise<ProbeReport> {
      const now = probeOptions.now ?? Date.now
      const started = now()
      const controller = new AbortController()
      const parent = probeOptions.signal
      const forward = (): void => controller.abort(parent?.reason)
      if (parent) {
        if (parent.aborted) forward()
        else parent.addEventListener('abort', forward, { once: true })
      }
      const totalTimer = setTimeout(() => controller.abort('MCP 探测超时'), MCP_TIMEOUTS.probe)
      let stderr = ''
      let transport: StdioClientTransport | StreamableHTTPClientTransport | undefined
      const client = new Client({ name: clientName, version: clientVersion })
      const finish = (report: Omit<ProbeReport, 'latencyMs'>): ProbeReport => ({
        ...report,
        latencyMs: Math.max(0, now() - started),
      })
      try {
        transport = createTransport(server, secrets, (chunk) => {
          stderr = truncateText(stderr + chunk)
        })
        const init = withDeadline(
          controller.signal,
          MCP_TIMEOUTS.initialize,
          'MCP initialize 超时',
        )
        try {
          await client.connect(transport, { signal: init.signal })
        } finally {
          init.dispose()
        }
        const tools = await listAllTools(client, controller.signal)
        const serverInfo = normalizeServerInfo(client.getServerVersion())
        return finish({
          status: 'connected',
          protocolVersion: protocolVersionOf(transport),
          serverInfo,
          tools,
        })
      } catch (error) {
        const failure = mapProbeError(error, controller.signal.aborted, stderr, secrets)
        return finish({ status: failure.status, code: failure.code, message: failure.message, tools: [] })
      } finally {
        clearTimeout(totalTimer)
        parent?.removeEventListener('abort', forward)
        await closeQuietly(client)
      }
    },
  }
}

function createTransport(
  server: McpServerRecord,
  secrets: ServerSecrets,
  onStderr: (chunk: string) => void,
): StdioClientTransport | StreamableHTTPClientTransport {
  if (server.transport === 'stdio') {
    if (!server.command) {
      throw new McpRuntimeError('E_MCP_TRANSPORT', 'stdio 服务器缺少 command')
    }
    const transport = new StdioClientTransport({
      command: server.command,
      ...(server.args === undefined ? {} : { args: server.args }),
      ...(server.cwd === undefined ? {} : { cwd: server.cwd }),
      env: { ...getDefaultEnvironment(), ...secrets.env },
      stderr: 'pipe',
    })
    transport.stderr?.on('data', (chunk: Buffer | string) => onStderr(String(chunk)))
    return transport
  }
  if (!server.url) {
    throw new McpRuntimeError('E_MCP_TRANSPORT', 'HTTP 服务器缺少 url')
  }
  let url: URL
  try {
    url = new URL(server.url)
  } catch {
    throw new McpRuntimeError('E_MCP_TRANSPORT', 'HTTP 服务器 url 不合法：' + server.url)
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new McpRuntimeError('E_MCP_TRANSPORT', 'HTTP 服务器仅支持 http/https：' + server.url)
  }
  return new StreamableHTTPClientTransport(url, {
    requestInit: { headers: { ...secrets.headers } },
  })
}

async function listAllTools(client: Client, signal: AbortSignal): Promise<McpToolInfo[]> {
  const tools: McpToolInfo[] = []
  const seen = new Set<string>()
  let cursor: string | undefined
  while (tools.length < MAX_TOOLS) {
    if (signal.aborted) throw new McpRuntimeError('E_MCP_TIMEOUT', 'MCP 探测超时')
    const page = await client.listTools(cursor === undefined ? undefined : { cursor }, { signal })
    for (const tool of page.tools) {
      if (tools.length >= MAX_TOOLS) break
      if (seen.has(tool.name)) continue
      seen.add(tool.name)
      tools.push({
        name: tool.name,
        ...(typeof tool.description === 'string' && tool.description
          ? { description: tool.description }
          : {}),
      })
    }
    if (!page.nextCursor || seen.has(page.nextCursor)) break
    cursor = page.nextCursor
  }
  return tools
}

function normalizeServerInfo(value: unknown): McpServerInfo | undefined {
  if (!value || typeof value !== 'object') return undefined
  const info = value as { name?: unknown; version?: unknown }
  if (typeof info.name !== 'string' || !info.name) return undefined
  return { name: info.name, version: typeof info.version === 'string' ? info.version : '' }
}

function protocolVersionOf(transport: unknown): string | undefined {
  if (!transport || typeof transport !== 'object' || !('protocolVersion' in transport)) {
    return undefined
  }
  const value = (transport as { protocolVersion?: unknown }).protocolVersion
  return typeof value === 'string' && value ? value : undefined
}

function mapProbeError(
  error: unknown,
  aborted: boolean,
  stderr: string,
  secrets: ServerSecrets,
): ProbeFailure {
  const secretValues = [...Object.values(secrets.env), ...Object.values(secrets.headers)]
  if (aborted || isAbortLike(error)) {
    return {
      status: 'timeout',
      code: 'E_MCP_TIMEOUT',
      message: 'MCP 探测超时（20 秒）',
    }
  }
  if (error instanceof UnauthorizedError || httpStatusOf(error) === 401) {
    return {
      status: 'auth',
      code: 'E_MCP_AUTH',
      message: scrub('MCP 服务器要求认证：' + errorText(error), secretValues),
    }
  }
  let code: ProbeReport['code'] = 'E_MCP_TRANSPORT'
  if (error instanceof McpError && error.code === ErrorCode.RequestTimeout) {
    code = 'E_MCP_TIMEOUT'
  }
  const detail = stderr ? '：' + truncateText(stderr, 500) : ''
  const status = code === 'E_MCP_TIMEOUT' ? 'timeout' : 'error'
  return {
    status,
    code,
    message: scrub('连接 MCP 服务器失败：' + errorText(error) + detail, secretValues),
  }
}

function isAbortLike(error: unknown): boolean {
  return error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')
}

function httpStatusOf(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined
  const value = (error as { code?: unknown }).code
  return typeof value === 'number' ? value : undefined
}

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message || error.name
  return String(error)
}

function scrub(text: string, values: string[]): string {
  return redactSecretValues(redactSecretsText(text), values)
}

async function closeQuietly(client: Client): Promise<void> {
  await Promise.race([
    client.close().catch(() => undefined),
    new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 1000)
      timer.unref?.()
    }),
  ])
}
