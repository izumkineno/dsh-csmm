/** 用生产 SDK 后端依次探测 stdio 与 Streamable HTTP 的 MCP 冒烟脚本。 */

import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import { createSdkBackend } from '../src/host/mcp/backends/sdk'
import type { McpServerRecord } from '../src/shared/types'

const here = path.dirname(fileURLToPath(import.meta.url))
const backend = createSdkBackend()

interface SmokeResult {
  ok: boolean
  status: string
  server?: string
  protocolVersion?: string | null
  tools: string[]
  latencyMs: number
  message?: string
}

function check(report: Awaited<ReturnType<typeof backend.probe>>): SmokeResult {
  const tools = report.tools.map((tool) => tool.name)
  return {
    ok: report.status === 'connected' && tools.includes('echo'),
    status: report.status,
    ...(report.serverInfo?.name === undefined ? {} : { server: report.serverInfo.name }),
    protocolVersion: report.protocolVersion ?? null,
    tools,
    latencyMs: report.latencyMs,
    ...(report.message === undefined ? {} : { message: report.message }),
  }
}

async function probeStdio(): Promise<SmokeResult> {
  const server: McpServerRecord = {
    name: 'smoke-stdio',
    label: 'Smoke stdio',
    scope: 'global',
    transport: 'stdio',
    command: process.execPath,
    args: [path.join(here, 'mcp-smoke-server.mjs')],
    tokens: 0,
    auth: 'none',
    tools: [],
    instructions: '',
  }
  return check(await backend.probe(server, { env: {}, headers: {} }))
}

async function probeHttp(): Promise<SmokeResult> {
  const mcp = new Server(
    { name: 'csmm-smoke-http', version: '1.0.0' },
    { capabilities: { tools: {} } },
  )
  mcp.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: [
      {
        name: 'echo',
        description: 'Echo back text',
        inputSchema: { type: 'object', properties: {} },
      },
    ],
  }))
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: () => randomUUID(),
  })
  await mcp.connect(transport)
  const http = createServer(async (req, res) => {
    try {
      await transport.handleRequest(req, res)
    } catch (error) {
      res.statusCode = 500
      res.end(String(error))
    }
  })
  await new Promise<void>((resolve, reject) => {
    http.once('error', reject)
    http.listen(0, '127.0.0.1', resolve)
  })
  try {
    const address = http.address()
    if (!address || typeof address === 'string') throw new Error('HTTP smoke server has no port')
    const server: McpServerRecord = {
      name: 'smoke-http',
      label: 'Smoke HTTP',
      scope: 'global',
      transport: 'http',
      url: 'http://127.0.0.1:' + address.port + '/mcp',
      tokens: 0,
      auth: 'none',
      tools: [],
      instructions: '',
    }
    return check(await backend.probe(server, { env: {}, headers: {} }))
  } finally {
    await new Promise<void>((resolve) => http.close(() => resolve()))
    await mcp.close()
  }
}

const result = { stdio: await probeStdio(), http: await probeHttp() }
console.log(JSON.stringify(result, null, 2))
if (!result.stdio.ok || !result.http.ok) process.exitCode = 1
