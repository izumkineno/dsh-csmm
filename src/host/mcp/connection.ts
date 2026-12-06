/** Timeouts for one on-demand probe; nothing stays connected after it resolves. */
export const MCP_TIMEOUTS = {
  probe: 20_000,
  initialize: 15_000,
} as const

export const STDERR_LIMIT_BYTES = 2048

export interface Deadline {
  signal: AbortSignal
  timedOut(): boolean
  dispose(): void
}

/**
 * Combine a parent signal with a phase timeout. The timer is deliberately not unref'd:
 * probe is a short foreground operation and must not exit before the deadline fires.
 */
export function withDeadline(
  parent: AbortSignal | undefined,
  timeoutMs: number,
  reason = 'MCP 请求超时',
): Deadline {
  const controller = new AbortController()
  let timedOut = false
  const forward = (): void => controller.abort(parent?.reason ?? reason)
  if (parent) {
    if (parent.aborted) forward()
    else parent.addEventListener('abort', forward, { once: true })
  }
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort(reason)
  }, timeoutMs)
  return {
    signal: controller.signal,
    timedOut: () => timedOut,
    dispose: () => {
      clearTimeout(timer)
      parent?.removeEventListener('abort', forward)
    },
  }
}

/** Keep at most maxBytes of UTF-8 text without splitting a code point. */
export function truncateText(text: string, maxBytes = STDERR_LIMIT_BYTES): string {
  if (!text) return ''
  const buffer = Buffer.from(text, 'utf8')
  if (buffer.byteLength <= maxBytes) return text
  return buffer.subarray(0, maxBytes).toString('utf8').replace(/\uFFFD$/, '')
}
