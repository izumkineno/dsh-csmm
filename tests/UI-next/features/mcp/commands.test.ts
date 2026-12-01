import { describe, expect, it } from 'vitest'
import type { Scope, ToolRecord } from '../../../../src/shared/types'
import {
  deleteServerCommand,
  saveServerCommand,
  saveToolsCommand,
  serverAddress,
  toggleServerCommand,
} from '../../../../src/UI-next/features/mcp/commands'
import { defaultServerForm } from '../../../../src/UI-next/features/mcp/serverForm'

const globalScope: Scope = { kind: 'global' }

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

  it('builds toggle and delete commands for the current scope', () => {
    expect(toggleServerCommand(globalScope, 'docs')).toEqual({
      type: 'mcp.toggle',
      scope: globalScope,
      name: 'docs',
    })
    expect(deleteServerCommand(globalScope, 'docs')).toEqual({
      type: 'mcp.delete',
      scope: globalScope,
      name: 'docs',
    })
  })

  it('builds mcp.tools with the full tool list', () => {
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

  it('renders stdio commands and http URLs as addresses', () => {
    expect(
      serverAddress({
        name: 'a',
        label: 'A',
        scope: 'global',
        status: 'connected',
        transport: 'stdio',
        tokens: 0,
        auth: 'none',
        tools: [],
        instructions: '',
        command: 'npx',
        args: ['server', '/tmp'],
      }),
    ).toBe('npx server /tmp')

    expect(
      serverAddress({
        name: 'b',
        label: 'B',
        scope: 'global',
        status: 'connected',
        transport: 'http',
        tokens: 0,
        auth: 'none',
        tools: [],
        instructions: '',
        url: 'https://example.com/mcp',
      }),
    ).toBe('https://example.com/mcp')
  })
})
