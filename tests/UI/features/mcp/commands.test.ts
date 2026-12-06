import { describe, expect, it } from 'vitest'
import type {
  McpServerEntry,
  McpServerRecord,
  Scope,
  ToolRecord,
} from '../../../../src/shared/types'
import {
  deleteServerCommand,
  maskedServerDefinition,
  maskedUrl,
  saveRecordCommand,
  saveServerCommand,
  saveToolsCommand,
  serverAddress,
  toggleServerCommand,
} from '../../../../src/UI/features/mcp/commands'
import { defaultServerForm } from '../../../../src/UI/features/mcp/serverForm'

const globalScope: Scope = { kind: 'global' }
const workspaceScope: Scope = { kind: 'workspace', id: 'w1' }

function record(patch: Partial<McpServerEntry> = {}): McpServerEntry {
  return {
    name: 'demo',
    label: 'Demo',
    scope: 'global',
    transport: 'stdio',
    tokens: 0,
    auth: 'none',
    tools: [],
    instructions: '',
    serverKey: 'global:demo',
    inherited: false,
    health: 'unknown',
    toolCount: 0,
    ...patch,
  }
}

describe('MCP commands', () => {
  it('wraps a form into mcp.save with secrets kept out of the record', () => {
    const values = {
      ...defaultServerForm(),
      name: 'docs',
      command: 'npx',
      env: [{ key: 'TOKEN', value: 'secret' }],
    }
    const command = saveServerCommand(values, null, globalScope)
    expect(command).toMatchObject({
      type: 'mcp.save',
      scope: globalScope,
      server: { name: 'docs', envKeys: ['TOKEN'] },
      secrets: { env: { TOKEN: 'secret' } },
    })
    if (command.type !== 'mcp.save') throw new Error('expected mcp.save')
    expect(JSON.stringify(command.server)).not.toContain('secret')
  })

  it('saves edits into the record origin scope and never copies a global record', () => {
    const globalRecord = record({ name: 'shared' })
    const command = saveRecordCommand(globalRecord, globalScope)
    expect(command).toMatchObject({ type: 'mcp.save', scope: globalScope })
    if (command.type !== 'mcp.save') throw new Error('expected mcp.save')
    expect(command.server.scope).toBe('global')
    expect(command.server.wsId).toBeUndefined()

    const copy = saveRecordCommand(record({ name: 'shared' }), workspaceScope)
    if (copy.type !== 'mcp.save') throw new Error('expected mcp.save')
    expect(copy.server.scope).toBe('workspace')
    expect(copy.server.wsId).toBe('w1')
  })

  it('builds toggle, delete and tools commands for the given scope', () => {
    expect(toggleServerCommand(globalScope, 'docs')).toEqual({
      type: 'mcp.toggle',
      scope: globalScope,
      name: 'docs',
    })
    expect(deleteServerCommand(workspaceScope, 'docs')).toEqual({
      type: 'mcp.delete',
      scope: workspaceScope,
      name: 'docs',
    })
    const tools: ToolRecord[] = [
      { name: 'read', on: true },
      { name: 'write', on: false },
    ]
    expect(saveToolsCommand(globalScope, 'docs', tools)).toEqual({
      type: 'mcp.tools',
      scope: globalScope,
      name: 'docs',
      tools,
    })
  })

  it('renders stdio commands and masked http URLs as addresses', () => {
    expect(serverAddress(record({ command: 'npx', args: ['server', '/tmp'] }))).toBe(
      'npx server /tmp',
    )
    expect(serverAddress(record({ transport: 'http', url: 'https://example.com/mcp' }))).toBe(
      'https://example.com/mcp',
    )
    expect(
      serverAddress(
        record({
          transport: 'http',
          url: 'https://user:pass@mcp.example/mcp?token=secret&mode=fast',
        }),
      ),
    ).toBe('https://***:***@mcp.example/mcp?token=***&mode=fast')
  })

  it('masks URL userinfo, token-like query values and never echoes secrets', () => {
    expect(maskedUrl('https://user:pass@mcp.example/mcp?token=secret&mode=fast')).toBe(
      'https://***:***@mcp.example/mcp?token=***&mode=fast',
    )
    const raw = {
      ...record({
        name: 'remote',
        transport: 'http',
        url: 'https://user:pass@mcp.example/mcp?token=secret&mode=fast',
        auth: 'bearer',
        envKeys: ['API_KEY'],
        headerKeys: ['Authorization'],
      }),
      env: { API_KEY: 'sk-live-secret' },
      headers: { Authorization: 'Bearer top-secret' },
    } as unknown as McpServerRecord
    const text = maskedServerDefinition(raw)
    expect(text).toContain('"envKeys"')
    expect(text).toContain('token=***')
    expect(text).toContain('"transport": "http"')
    expect(text).not.toContain('sk-live-secret')
    expect(text).not.toContain('top-secret')
    expect(text).not.toContain('user:pass')
  })

  it('hides malformed URLs instead of echoing their credentials or tokens', () => {
    const malformed = 'https://user:pass@?token=secret'
    expect(maskedUrl(malformed)).toBe('地址格式错误（已隐藏）')
    expect(maskedUrl('https://')).toBe('地址格式错误（已隐藏）')
    expect(serverAddress(record({ transport: 'http', url: malformed }))).toBe(
      '地址格式错误（已隐藏）',
    )

    const text = maskedServerDefinition(
      record({ name: 'broken', transport: 'http', url: malformed }),
    )
    expect(text).toContain('地址格式错误（已隐藏）')
    expect(text).not.toContain('user:pass')
    expect(text).not.toContain('secret')
  })
})
