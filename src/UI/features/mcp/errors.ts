/** MCP 错误码到可读文案的映射；文案与级别统一来自共享错误目录。 */

import type { McpErrorCode } from '../../../shared/types'
import { isIssueCode, issueDefinition, issueMessage } from '../../../shared/issues'

function isMcpErrorCode(value: unknown): value is McpErrorCode {
  return typeof value === 'string' && value.startsWith('E_MCP_') && isIssueCode(value)
}

/** 从任意错误文本里捞出 E_MCP_* 码；捞不到返回 null。 */
export function findMcpErrorCode(text: string | null | undefined): McpErrorCode | null {
  if (!text) return null
  const match = /\b(E_MCP_[A-Z_]+)\b/.exec(text)
  return match && isMcpErrorCode(match[1]) ? match[1] : null
}

/** 可读文案 + 原始细节 + 错误码；调用方负责 toast/Alert 展示。 */
export function describeMcpError(
  code: McpErrorCode | null | undefined,
  message?: string | null,
): string {
  const detail = (message ?? '').trim()
  if (!code) {
    const found = findMcpErrorCode(detail)
    if (!found) {
      return detail ? detail + '（E_UNEXPECTED）' : issueMessage('E_UNEXPECTED')
    }
    return describeMcpError(found, detail)
  }
  const advice = issueDefinition(code).message
  const suffix = '（' + code + '）'
  const clean = detail.endsWith(suffix) ? detail.slice(0, -suffix.length).trim() : detail
  const body = clean && clean !== code ? advice + '：' + clean : advice
  return body + suffix
}
