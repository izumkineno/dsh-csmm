import assert from 'node:assert/strict'
import { HostError } from '../../src/client/rpc'

export interface FetchCall {
  url: string
  method: string
  contentType: string | null
  /** Lower-cased request headers, so tests can assert custom RPC headers. */
  headers: Record<string, string>
  body: unknown
}

export interface Captured {
  calls: FetchCall[]
  value?: unknown
  error?: unknown
}

export interface WireResponse {
  status: number
  body: unknown
}

/** Install a queued fetch stub, run one operation, and always restore the real fetch. */
export async function withFetch(
  responses: WireResponse[],
  run: () => Promise<unknown>,
): Promise<Captured> {
  const calls: FetchCall[] = []
  const queue = [...responses]
  const original = globalThis.fetch
  globalThis.fetch = async (input, init) => {
    const next = queue.shift()
    if (!next) throw new Error('unexpected fetch')
    const headers = new Headers(init?.headers)
    const captured: Record<string, string> = {}
    headers.forEach((value, key) => {
      captured[key] = value
    })
    calls.push({
      url: String(input),
      method: init?.method ?? 'GET',
      contentType: headers.get('content-type'),
      headers: captured,
      body: JSON.parse(String(init?.body ?? '{}')) as unknown,
    })
    return new Response(JSON.stringify(next.body), {
      status: next.status,
      headers: { 'content-type': 'application/json' },
    })
  }
  try {
    return { calls, value: await run() }
  } catch (error) {
    return { calls, error }
  } finally {
    globalThis.fetch = original
  }
}

/** Assert one request matches the captured host-wire golden. */
export function assertGoldenRequest(args: {
  route: string
  contentType: string
  expected: Record<string, unknown>
  calls: FetchCall[]
}): void {
  assert.equal(args.calls.length, 1)
  const [call] = args.calls
  assert.ok(call, 'expected one RPC call')
  assert.equal(call.url, args.route)
  assert.equal(call.method, 'POST')
  assert.equal(call.contentType, args.contentType)
  assert.deepEqual(call.body, args.expected)
}

export function assertHostError(error: unknown, code: string, status: number | undefined): void {
  assert.ok(error instanceof HostError)
  assert.equal(error.code, code)
  assert.equal(error.status, status)
}

export function errorSummary(error: unknown): {
  code: string
  status: number | undefined
  message: string
} {
  assert.ok(error instanceof HostError)
  return { code: error.code, status: error.status, message: error.message }
}
