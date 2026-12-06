/** MCP 按需探测的超时与连接生命周期。 */
export const MCP_TIMEOUTS = {
  probe: 20_000,
  initialize: 15_000,
} as const

const STDERR_LIMIT_BYTES = 2048

interface Deadline {
  signal: AbortSignal
  timedOut(): boolean
  dispose(): void
}

/**
 * 把父信号与阶段超时合并。定时器故意不 unref：探测是短暂的前台操作，
 * 不得在截止时间触发前退出。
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

/** 最多保留 maxBytes 个 UTF-8 文本字节，且不拆分码位。 */
export function truncateText(text: string, maxBytes = STDERR_LIMIT_BYTES): string {
  if (!text) return ''
  const buffer = Buffer.from(text, 'utf8')
  if (buffer.byteLength <= maxBytes) return text
  return buffer.subarray(0, maxBytes).toString('utf8').replace(/\uFFFD$/, '')
}
