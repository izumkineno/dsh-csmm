/** MCP 错误码到可读文案的映射。 */

import type { McpErrorCode } from '../../../shared/types'

/**
 * 宿主 MCP 错误码 -> 可读文案与下一步动作。
 * UI 只做翻译，不推导连接状态；真正的状态来自 runtime / 探测结果。
 */
const MCP_ERROR_TEXT: Record<McpErrorCode, string> = {
  E_MCP_TRANSPORT: '传输失败：无法建立或保持连接，请重试连接',
  E_MCP_TIMEOUT: '连接超时：检查网络、地址与服务器启动参数',
  E_MCP_AUTH: '认证失败：更新 Bearer 令牌或请求头后重试',
  E_MCP_SECRET: '密钥缺失或不可读：回到编辑页重新保存密钥',
  E_MCP_NOT_FOUND: '服务器不存在：刷新列表',
  E_MCP_WORKSPACE_UNTRUSTED: '工作区未信任：先信任工作区',
  E_MCP_LIMIT: '内容超过上限，已截断',
  E_MCP_CANCELLED: '操作已取消',
  E_MCP_INTERNAL: '宿主内部错误：复制诊断信息后重试',
}

const KNOWN = new Set(Object.keys(MCP_ERROR_TEXT))

function isMcpErrorCode(value: unknown): value is McpErrorCode {
  return typeof value === 'string' && KNOWN.has(value)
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
    if (!found) return detail || '未知错误'
    return describeMcpError(found, detail)
  }
  const advice = MCP_ERROR_TEXT[code]
  const body = detail && detail !== code ? advice + '：' + detail : advice
  return body + '（' + code + '）'
}
