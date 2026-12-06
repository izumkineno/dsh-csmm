/** 把宿主错误码翻译成用户可执行的下一步；所有提示都携带错误码。 */

import {
  isIssueCode,
  issueDefinition,
  issueHttpStatus,
  issueMessage,
  type IssueCode,
  type IssueSeverity,
} from '../issues'

export interface AppErrorOptions {
  cause?: unknown
  details?: unknown
  retryable?: boolean
}

/** 全项目统一的错误基类：码、级别、HTTP 状态、可重试性与技术细节。 */
export class AppError extends Error {
  readonly code: IssueCode
  readonly severity: IssueSeverity
  readonly httpStatus: number
  readonly retryable: boolean
  /** 技术细节，不含码；面向用户的文案在 message 里。 */
  readonly detail: string
  readonly details?: unknown
  override cause?: unknown

  constructor(code: IssueCode, detail = '', options: AppErrorOptions = {}) {
    const clean = detail.trim()
    super(issueMessage(code, clean))
    this.name = 'AppError'
    this.code = code
    const definition = issueDefinition(code)
    this.severity = definition.severity
    this.httpStatus = definition.httpStatus
    this.retryable = options.retryable ?? definition.retryable
    this.detail = clean
    this.details = options.details
    this.cause = options.cause
  }
}

function rawText(error: unknown): string {
  if (typeof error === 'string') return error
  if (error && typeof error === 'object') {
    const record = error as { message?: unknown; error?: unknown }
    if (typeof record.message === 'string') return record.message
    if (typeof record.error === 'string') return record.error
  }
  return error == null ? '' : String(error)
}

/** 从对象字段或消息文本里提取码；未知码也返回，交给调用方决定是否登记。 */
export function errorCode(error: unknown): string | null {
  if (error && typeof error === 'object') {
    const code = (error as { code?: unknown }).code
    if (typeof code === 'string' && code.trim()) return code.trim()
  }
  const match = /\b(E_[A-Z][A-Z0-9_]*)\b/.exec(rawText(error))
  return match ? match[1] : null
}

/** 把任意抛出物归一为带码的 AppError；未知码/无码落 fallback，原始文本进 detail。 */
export function toAppError(error: unknown, fallback: IssueCode = 'E_UNEXPECTED'): AppError {
  if (error instanceof AppError) return error
  const code = errorCode(error)
  const detail = rawText(error).trim()
  if (code && isIssueCode(code)) {
    return new AppError(code, detail === code ? '' : detail, { cause: error })
  }
  return new AppError(fallback, detail, {
    cause: error,
    ...(code ? { details: { unknownCode: code } } : {}),
  })
}

export function formatHostError(error: unknown): string {
  const source = rawText(error).trim()
  // 已经是“文案（CODE）”形态时原样返回，避免上层重复格式化丢掉细节。
  if (/（[A-Z][A-Z0-9_]*）$/.test(source)) return source
  const raw = source
  const code = errorCode(error)
  if (!code) {
    return raw ? raw + '（E_UNEXPECTED）' : issueMessage('E_UNEXPECTED')
  }
  if (isIssueCode(code)) {
    return issueDefinition(code).message + '（' + code + '）'
  }
  if (raw === code) return code
  if (raw.endsWith('（' + code + '）')) return raw
  return raw ? raw + '（' + code + '）' : code
}

export { issueHttpStatus, issueMessage }
