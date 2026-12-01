import { describe, expect, it } from 'vitest'
import type { McpServerRecord, Scope } from '../../../../src/shared/types'
import {
  buildServerRecord,
  defaultServerForm,
  MCP_NAME_RE,
  serverFormFrom,
  validateServerForm,
  type ServerFormValues,
} from '../../../../src/UI-next/features/mcp/serverForm'

const globalScope: Scope = { kind: 'global' }
const workspaceScope: Scope = { kind: 'workspace', id: 'w1' }

function server(patch: Partial<McpServerRecord> = {}): McpServerRecord {
  return {
    name: 'demo',
    label: 'Demo',
    scope: 'global',
    status: 'disconnected',
    transport: 'stdio',
    tokens: 0,
    auth: 'none',
    tools: [],
    instructions: '',
    ...patch,
  }
}

function values(patch: Partial<ServerFormValues> = {}): ServerFormValues {
  return {
    ...defaultServerForm(),
    name: 'demo',
    command: 'npx',
    ...patch,
  }
}

describe('MCP serverForm', () => {
  it('starts with a finite timeout, reconnect defaults and an empty identifier', () => {
    const form = defaultServerForm()
    expect(form.name).toBe('')
    expect(form.transport).toBe('stdio')
    expect(form.toolCallTimeoutMs).toBe('60000')
    expect(form.reconnectEnabled).toBe(true)
    expect(form.initialDelayMs).toBe('500')
    expect(form.maxDelayMs).toBe('30000')
    expect(form.maxAttempts).toBe('10')
    expect(MCP_NAME_RE.test('context7')).toBe(true)
    expect(MCP_NAME_RE.test('bad name')).toBe(false)
  })

  it('maps saved server fields back into the form without echoing secrets', () => {
    const form = serverFormFrom(
      server({
        name: 'docs',
        transport: 'http',
        auth: 'bearer',
        url: 'https://example.com/mcp',
        args: ['a', 'b'],
        envKeys: ['TOKEN'],
        headerKeys: ['Authorization', 'X-Trace'],
        toolCallTimeoutMs: 1200,
        failOnStartupError: true,
        reconnect: { enabled: false, initialDelayMs: 100, maxDelayMs: 200, maxAttempts: 3 },
      }),
    )
    expect(form.name).toBe('docs')
    expect(form.transport).toBe('http')
    expect(form.argsText).toBe('a\nb')
    expect(form.env).toEqual([{ key: 'TOKEN', value: '' }])
    expect(form.headers).toEqual([
      { key: 'Authorization', value: '' },
      { key: 'X-Trace', value: '' },
    ])
    expect(form.authMode).toBe('bearer')
    expect(form.authToken).toBe('')
    expect(form.toolCallTimeoutMs).toBe('1200')
    expect(form.failOnStartupError).toBe(true)
    expect(form.reconnectEnabled).toBe(false)
    expect(form.initialDelayMs).toBe('100')
    expect(form.maxDelayMs).toBe('200')
    expect(form.maxAttempts).toBe('3')
  })

  it('treats oauth as oauth even when an Authorization header exists', () => {
    const form = serverFormFrom(
      server({ auth: 'oauth', oauth: true, headerKeys: ['Authorization'] }),
    )
    expect(form.authMode).toBe('oauth')
  })

  it('validates identifiers, duplicates and self-rename', () => {
    const invalid = validateServerForm(values({ name: 'bad name' }), [])
    expect(invalid).toContainEqual({ field: 'name', message: expect.stringContaining('只能包含') })

    const duplicate = validateServerForm(values({ name: 'Demo' }), ['demo'])
    expect(duplicate).toContainEqual({ field: 'name', message: '当前作用域已有同名服务器' })

    const self = validateServerForm(values({ name: 'demo' }), ['demo'], 'demo')
    expect(self.find((issue) => issue.field === 'name')).toBeUndefined()
  })

  it('requires a command for stdio and an http(s) URL for http', () => {
    expect(validateServerForm(values({ command: '  ' }), [])).toContainEqual({
      field: 'command',
      message: '请填写启动命令',
    })

    const missing = validateServerForm(values({ transport: 'http', url: '' }), [])
    expect(missing).toContainEqual({ field: 'url', message: '请填写地址' })

    const invalid = validateServerForm(values({ transport: 'http', url: 'ftp://x' }), [])
    expect(invalid).toContainEqual({
      field: 'url',
      message: '地址必须以 http:// 或 https:// 开头',
    })
    expect(validateServerForm(values({ transport: 'http', url: 'https://x' }), [])).toEqual([])
  })

  it('rejects duplicate or valueless key rows and impossible reconnect windows', () => {
    const duplicate = validateServerForm(
      values({
        env: [
          { key: 'A', value: '1' },
          { key: ' A ', value: '2' },
        ],
      }),
      [],
    )
    expect(duplicate).toContainEqual({ field: 'env', message: '键重复：A' })

    const valueless = validateServerForm(values({ env: [{ key: ' ', value: 'x' }] }), [])
    expect(valueless).toContainEqual({ field: 'env', message: '有值时必须填写键' })

    const broken = validateServerForm(
      values({ initialDelayMs: '500', maxDelayMs: '100', maxAttempts: '0' }),
      [],
    )
    expect(broken).toContainEqual({
      field: 'maxDelayMs',
      message: '最大重连延迟不能小于首次重连延迟',
    })
    expect(broken).toContainEqual({
      field: 'maxAttempts',
      message: '最大重连次数必须是正整数',
    })
  })

  it('builds a trimmed stdio record with env keys and a secret patch', () => {
    const base = server({ envKeys: ['TOKEN', 'OLD'] })
    const result = buildServerRecord(
      values({
        name: ' demo ',
        command: '  npx  ',
        argsText: ' -y\nserver \n\n',
        cwd: ' /tmp ',
        env: [
          { key: ' TOKEN ', value: '' },
          { key: 'FRESH', value: '1' },
        ],
      }),
      base,
      workspaceScope,
    )
    expect(result.server).toMatchObject({
      name: 'demo',
      scope: 'workspace',
      wsId: 'w1',
      command: 'npx',
      args: ['-y', 'server'],
      cwd: '/tmp',
      envKeys: ['TOKEN', 'FRESH'],
      auth: 'none',
    })
    expect(result.server.url).toBeUndefined()
    expect(result.secrets).toEqual({ env: { OLD: null, FRESH: '1' } })
  })

  it('moves a bearer token into the Authorization header without duplicates', () => {
    const result = buildServerRecord(
      values({
        transport: 'http',
        url: 'https://example.com/mcp',
        authMode: 'bearer',
        authToken: 'secret',
        headers: [
          { key: 'authorization', value: 'stale' },
          { key: 'X-Trace', value: 'on' },
        ],
      }),
      null,
      globalScope,
    )
    expect(result.server.headerKeys).toEqual(['X-Trace', 'Authorization'])
    expect(result.server.envKeys).toBeUndefined()
    expect(result.secrets).toEqual({
      env: undefined,
      headers: {
        'X-Trace': 'on',
        Authorization: 'Bearer secret',
      },
    })
  })

  it('keeps an existing blank secret and removes a key that disappeared', () => {
    const result = buildServerRecord(
      values({ env: [{ key: 'TOKEN', value: '' }] }),
      server({ envKeys: ['TOKEN', 'REMOVED'] }),
      globalScope,
    )
    expect(result.secrets.env).toEqual({ REMOVED: null })
  })
})
