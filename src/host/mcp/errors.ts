/** MCP 运行时错误：沿用统一错误目录与密钥脱敏。 */

import { AppError } from '../../shared/lib/errors'
import type { McpErrorCode } from '../../shared/types'
import { redactSecretsText } from './tokens'

/** MCP 运行时抛出的带码错误；细节已脱敏，用户文案由统一目录生成。 */
export class McpRuntimeError extends AppError {
  override readonly code: McpErrorCode

  constructor(
    code: McpErrorCode,
    message: string,
    options: { retryable?: boolean; cause?: unknown } = {},
  ) {
    super(code, redactSecretsText(message), options)
    this.name = 'McpRuntimeError'
    this.code = code
  }
}

function isMcpRuntimeError(value: unknown): value is McpRuntimeError {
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
