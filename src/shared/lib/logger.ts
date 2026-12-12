/** 零依赖 JSON 行 logger：统一字段、级别、错误码与脱敏。 */

import { errorCode } from './errors'
import { isIssueCode, type IssueCode } from '../issues'

export type LogLevel = 'debug' | 'info' | 'warn' | 'error'

/** 一行序列化后的 JSON；由调用方注入具体输出目标。 */
export type LogSink = (line: string) => void

export interface LogFields {
  code?: IssueCode
  scope?: string
  details?: unknown
  error?: unknown
  [key: string]: unknown
}

export interface LoggerOptions {
  service: string
  sink: LogSink
  context?: Record<string, unknown>
  minLevel?: LogLevel
  now?: () => Date
}

export interface Logger {
  child(context: Record<string, unknown>): Logger
  log(level: LogLevel, event: string, message: string, fields?: LogFields): void
  debug(event: string, message: string, fields?: LogFields): void
  info(event: string, message: string, fields?: LogFields): void
  warn(event: string, message: string, fields?: LogFields): void
  error(event: string, message: string, fields?: LogFields): void
}

const LEVEL_ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 }
const SECRET_KEY = /(token|secret|password|authorization|api[-_]?key|cookie|headers|env)/i
const MAX_TEXT = 4000

function truncate(text: string): string {
  return text.length > MAX_TEXT ? text.slice(0, MAX_TEXT) + '…' : text
}

/** 只做模式级清洗；调用方仍须避免把密钥写进 message。 */
function redactText(text: string): string {
  return text.replace(/(bearer\s+)[A-Za-z0-9._~+/=-]+/gi, '$1[redacted]')
}

function redact(value: unknown, seen = new WeakSet<object>(), depth = 0): unknown {
  if (depth > 6) return '[depth-limit]'
  if (typeof value === 'string') return truncate(redactText(value))
  if (typeof value === 'bigint') return value.toString()
  if (value === null || typeof value !== 'object') return value
  if (seen.has(value)) return '[circular]'
  seen.add(value)
  if (Array.isArray(value)) return value.map((item) => redact(item, seen, depth + 1))
  const output: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(value)) {
    output[key] = SECRET_KEY.test(key) ? '[redacted]' : redact(item, seen, depth + 1)
  }
  return output
}

function serializeError(error: unknown, depth = 0): unknown {
  if (error instanceof Error) {
    const output: Record<string, unknown> = {
      name: error.name,
      message: truncate(redactText(error.message)),
    }
    const code = errorCode(error)
    if (code) output.code = code
    if (error.stack) output.stack = truncate(redactText(error.stack))
    const detail = (error as { detail?: unknown }).detail
    if (typeof detail === 'string' && detail) output.detail = truncate(redactText(detail))
    const cause = (error as { cause?: unknown }).cause
    if (cause !== undefined && depth < 2) output.cause = serializeError(cause, depth + 1)
    return output
  }
  return redact(error)
}

/** 错误日志至少带一个已登记码；没有码的抛出错落 E_UNEXPECTED。 */
function codeFor(error: unknown): IssueCode | undefined {
  const code = errorCode(error)
  return code && isIssueCode(code) ? code : undefined
}

export function createLogger(options: LoggerOptions): Logger {
  const baseContext = options.context ?? {}
  const minimum = LEVEL_ORDER[options.minLevel ?? 'debug']

  const write = (
    level: LogLevel,
    event: string,
    message: string,
    fields: LogFields = {},
  ): void => {
    if (LEVEL_ORDER[level] < minimum) return
    const { code, scope, details, error, ...rest } = fields
    const resolvedCode =
      code ??
      (error !== undefined ? codeFor(error) ?? 'E_UNEXPECTED' : level === 'error' ? 'E_UNEXPECTED' : undefined)
    const entry: Record<string, unknown> = {
      time: (options.now?.() ?? new Date()).toISOString(),
      level,
      service: options.service,
      event,
      message: truncate(redactText(message)),
    }
    if (resolvedCode) entry.code = resolvedCode
    if (scope) entry.scope = scope
    const context = redact({ ...baseContext, ...rest })
    if (context && typeof context === 'object' && Object.keys(context).length > 0) {
      entry.context = context
    }
    if (details !== undefined) entry.details = redact(details)
    if (error !== undefined) entry.error = serializeError(error)
    try {
      options.sink(JSON.stringify(entry))
    } catch {
      // 日志输出失败不得影响业务
    }
  }

  const logger: Logger = {
    child(context) {
      return createLogger({ ...options, context: { ...baseContext, ...context } })
    },
    log(level, event, message, fields) {
      write(level, event, message, fields)
    },
    debug(event, message, fields) {
      write('debug', event, message, fields)
    },
    info(event, message, fields) {
      write('info', event, message, fields)
    },
    warn(event, message, fields) {
      write('warn', event, message, fields)
    },
    error(event, message, fields) {
      write('error', event, message, fields)
    },
  }
  return logger
}
