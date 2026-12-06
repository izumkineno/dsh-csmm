/** MCP 表单校验与记录/密钥补丁转换。 */

import type { McpServerRecord, Scope, ServerSecretsPatch, Transport } from '../../../shared/types'
import type { KeyValuePair } from '../../shared/ui/KeyValueEditor'

/** 与宿主侧 SERVER_NAME_RE 保持一致。 */
export const MCP_NAME_RE = /^[A-Za-z0-9_-]{1,32}$/

export interface ServerFormValues {
  name: string
  transport: Transport
  command: string
  argsText: string
  cwd: string
  url: string
  env: KeyValuePair[]
  headers: KeyValuePair[]
  authMode: 'none' | 'bearer'
  authToken: string
}

export interface ServerFormIssue {
  field: keyof ServerFormValues
  message: string
}

export function defaultServerForm(): ServerFormValues {
  return {
    name: '',
    transport: 'stdio',
    command: '',
    argsText: '',
    cwd: '',
    url: '',
    env: [],
    headers: [],
    authMode: 'none',
    authToken: '',
  }
}

function pairsFromKeys(keys: string[] | undefined): KeyValuePair[] {
  return (keys ?? []).map((key) => ({ key, value: '' }))
}

export function serverFormFrom(server: McpServerRecord): ServerFormValues {
  const form = defaultServerForm()
  form.name = server.name
  form.transport = server.transport
  form.command = server.command ?? ''
  form.argsText = (server.args ?? []).join('\n')
  form.cwd = server.cwd ?? ''
  form.url = server.url ?? ''
  form.env = pairsFromKeys(server.envKeys)
  form.headers = pairsFromKeys(server.headerKeys)
  form.authMode =
    server.auth === 'bearer' || (server.headerKeys ?? []).includes('Authorization')
      ? 'bearer'
      : 'none'
  return form
}

function duplicateKeys(pairs: KeyValuePair[]): string[] {
  const seen = new Set<string>()
  const duplicates = new Set<string>()
  for (const pair of pairs) {
    const key = pair.key.trim()
    if (!key) continue
    if (seen.has(key)) duplicates.add(key)
    seen.add(key)
  }
  return [...duplicates]
}

function validatePairs(field: 'env' | 'headers', pairs: KeyValuePair[], issues: ServerFormIssue[]) {
  const duplicates = duplicateKeys(pairs)
  if (duplicates.length) {
    issues.push({ field, message: '键重复：' + duplicates.join('、') })
  }
  for (const pair of pairs) {
    if (!pair.key.trim() && pair.value.trim()) {
      issues.push({ field, message: '有值时必须填写键' })
      break
    }
  }
}

/** 纯校验：输入框、表单与测试共用同一套规则。 */
export function validateServerForm(
  values: ServerFormValues,
  existingNames: string[],
  editingName: string | null = null,
): ServerFormIssue[] {
  const issues: ServerFormIssue[] = []
  const name = values.name.trim()
  if (!name) issues.push({ field: 'name', message: '请填写名称' })
  else if (!MCP_NAME_RE.test(name)) {
    issues.push({
      field: 'name',
      message: '只能包含字母、数字、下划线或连字符，1-32 位（不支持空格、点、中文）',
    })
  } else if (
    existingNames.some(
      (existing) => existing !== editingName && existing.toLowerCase() === name.toLowerCase(),
    )
  ) {
    issues.push({ field: 'name', message: '当前作用域已有同名服务器' })
  }

  if (values.transport === 'stdio') {
    if (!values.command.trim()) issues.push({ field: 'command', message: '请填写启动命令' })
    validatePairs('env', values.env, issues)
  } else {
    const url = values.url.trim()
    if (!url) issues.push({ field: 'url', message: '请填写地址' })
    else {
      let parsed: URL | null = null
      try {
        parsed = new URL(url)
      } catch {
        issues.push({
          field: 'url',
          message: '地址格式不正确，请填写完整 URL（例如 https://example.com/mcp）',
        })
      }
      if (parsed) {
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          issues.push({ field: 'url', message: '地址必须以 http:// 或 https:// 开头' })
        } else if (!parsed.hostname) {
          issues.push({ field: 'url', message: '地址缺少主机名' })
        }
      }
    }
    validatePairs('headers', values.headers, issues)
  }
  return issues
}

function cleanPairs(pairs: KeyValuePair[]): KeyValuePair[] {
  return pairs
    .map((pair) => ({ key: pair.key.trim(), value: pair.value }))
    .filter((pair) => pair.key !== '')
}

function secretPatch(
  pairs: KeyValuePair[],
  previousKeys: string[] | undefined,
): Record<string, string | null> {
  const previous = new Set(previousKeys ?? [])
  const current = new Map(pairs.map((pair) => [pair.key, pair.value]))
  const patch: Record<string, string | null> = {}
  for (const key of previous) {
    if (!current.has(key)) patch[key] = null
  }
  for (const pair of pairs) {
    if (pair.value !== '') patch[pair.key] = pair.value
    else if (!previous.has(pair.key)) patch[pair.key] = ''
  }
  return patch
}

function withoutAuthorization(pairs: KeyValuePair[]): KeyValuePair[] {
  return pairs.filter((pair) => pair.key.toLowerCase() !== 'authorization')
}

function bearerValue(token: string): string {
  const trimmed = token.trim()
  return /^bearer\s+/i.test(trimmed) ? trimmed : 'Bearer ' + trimmed
}

/** 把表单转成宿主 record + 秘密补丁；已有秘密只按“键是否还在”生成 null，不回显值。 */
export function buildServerRecord(
  values: ServerFormValues,
  base: McpServerRecord | null,
  scope: Scope,
): { server: McpServerRecord; secrets: ServerSecretsPatch } {
  const name = values.name.trim()
  const env = values.transport === 'stdio' ? cleanPairs(values.env) : []
  let headers = values.transport === 'http' ? cleanPairs(values.headers) : []
  if (
    values.transport === 'http' &&
    values.authMode === 'bearer' &&
    values.authToken.trim() !== ''
  ) {
    headers = [
      ...withoutAuthorization(headers),
      { key: 'Authorization', value: bearerValue(values.authToken) },
    ]
  }
  const server: McpServerRecord = {
    name,
    label: name,
    scope: scope.kind,
    wsId: scope.kind === 'workspace' ? (scope.id ?? undefined) : undefined,
    transport: values.transport,
    tokens: base?.tokens ?? 0,
    auth: values.authMode,
    enabled: base?.enabled ?? true,
    tools: base?.tools ?? [],
    instructions: base?.instructions ?? '',
  }
  if (values.transport === 'stdio') {
    server.command = values.command.trim()
    server.args = values.argsText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
    server.cwd = values.cwd.trim() || undefined
    server.envKeys = env.map((pair) => pair.key)
  } else {
    server.url = values.url.trim()
    server.headerKeys = headers.map((pair) => pair.key)
  }
  const secrets: ServerSecretsPatch = {
    env: values.transport === 'stdio' ? secretPatch(env, base?.envKeys) : undefined,
    headers: values.transport === 'http' ? secretPatch(headers, base?.headerKeys) : undefined,
  }
  return { server, secrets }
}
