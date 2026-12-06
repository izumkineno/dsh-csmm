/** MCP 密钥合并与诊断脱敏。 */

import type { ServerSecrets, ServerSecretsPatch } from '../../shared/types'

/** 应用 env/header 补丁，同时不丢失无关的 env/header 键。 */
export function applyServerSecretsPatch(
  secrets: ServerSecrets,
  patch: ServerSecretsPatch,
): ServerSecrets {
  return {
    env: mergeSecrets(secrets.env, patch.env),
    headers: mergeSecrets(secrets.headers, patch.headers),
  }
}

function mergeSecrets(
  current: Record<string, string>,
  patch: Record<string, string | null> | undefined,
): Record<string, string> {
  if (!patch) return { ...current }
  const next: Record<string, string> = { ...current }
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) delete next[key]
    else if (value !== '') next[key] = value
  }
  return next
}

const SECRET_HEADER = /(authorization|cookie|set-cookie|x-api-key)\s*[:=]\s*[^\r\n]+/gi
const BEARER = /(bearer\s+)[A-Za-z0-9._~+/=-]+/gi
const QUERY_SECRET = /([?&](?:token|access_token|api_key|key|secret|password)=)[^&\s]+/gi
const URL_USERINFO = /((?:https?|wss?):\/\/)[^/@\s]+@/gi

/** 从任何可能进入错误消息或日志的文本中擦除常见凭据形态。 */
export function redactSecretsText(text: string): string {
  if (!text) return text
  return text
    .replace(SECRET_HEADER, '$1: [redacted]')
    .replace(BEARER, '$1[redacted]')
    .replace(URL_USERINFO, '$1[redacted]@')
    .replace(QUERY_SECRET, '$1[redacted]')
}

/** 从诊断消息中擦除确切的密钥值（env/header 值）。 */
export function redactSecretValues(text: string, values: Iterable<string>): string {
  let next = text
  for (const value of values) {
    if (typeof value !== 'string' || value.length < 4) continue
    next = next.split(value).join('[redacted]')
  }
  return next
}

