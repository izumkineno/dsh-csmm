import type { McpErrorCode } from '../../shared/types'
import { redactSecretsText } from './tokens'

/** Error code -> HTTP status for the RPC envelope. */
export const MCP_ERROR_HTTP: Record<McpErrorCode, number> = {
  E_MCP_TRANSPORT: 502,
  E_MCP_TIMEOUT: 504,
  E_MCP_AUTH: 401,
  E_MCP_SECRET: 400,
  E_MCP_NOT_FOUND: 404,
  E_MCP_WORKSPACE_UNTRUSTED: 403,
  E_MCP_LIMIT: 413,
  E_MCP_CANCELLED: 499,
  E_MCP_INTERNAL: 500,
}

export class McpRuntimeError extends Error {
  readonly code: McpErrorCode
  readonly retryable: boolean
  override cause?: unknown

  constructor(
    code: McpErrorCode,
    message: string,
    options: { retryable?: boolean; cause?: unknown } = {},
  ) {
    super(redactSecretsText(message))
    this.name = 'McpRuntimeError'
    this.code = code
    this.retryable = options.retryable ?? false
    this.cause = options.cause
  }
}

export function isMcpRuntimeError(value: unknown): value is McpRuntimeError {
  return value instanceof McpRuntimeError
}

export function toMcpRuntimeError(
  error: unknown,
  fallback: McpErrorCode = 'E_MCP_INTERNAL',
  message?: string,
): McpRuntimeError {
  if (isMcpRuntimeError(error)) return error
  const text = message ?? (error instanceof Error && error.message ? error.message : fallback)
  return new McpRuntimeError(fallback, text, { cause: error })
}

