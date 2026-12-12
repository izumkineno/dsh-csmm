import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createLogger } from '../../src/shared/lib/logger'
import { AppError } from '../../src/shared/lib/errors'

function capture() {
  const lines: string[] = []
  const logger = createLogger({
    service: 'test-service',
    sink: (line) => lines.push(line),
    now: () => new Date('2026-12-06T00:00:00.000Z'),
  })
  return { lines, logger }
}

test('emits one JSON line with the stable envelope', () => {
  const { lines, logger } = capture()
  logger.info('catalog.loaded', '目录已加载', { scope: 'global', count: 2 })
  const entry = JSON.parse(lines[0] ?? '{}') as Record<string, unknown>
  assert.equal(entry.time, '2026-12-06T00:00:00.000Z')
  assert.equal(entry.level, 'info')
  assert.equal(entry.service, 'test-service')
  assert.equal(entry.event, 'catalog.loaded')
  assert.equal(entry.message, '目录已加载')
  assert.equal(entry.scope, 'global')
  assert.deepEqual(entry.context, { count: 2 })
})

test('error logs always carry a registered code', () => {
  const { lines, logger } = capture()
  logger.error('unknown.failure', '失败了', { error: new Error('boom') })
  logger.error('locked.failure', '锁住了', { error: new AppError('E_LOCKED', 'busy') })
  const plain = JSON.parse(lines[0] ?? '{}') as Record<string, unknown>
  const known = JSON.parse(lines[1] ?? '{}') as Record<string, unknown>
  assert.equal(plain.code, 'E_UNEXPECTED')
  assert.equal((plain.error as { name?: string }).name, 'Error')
  assert.equal((plain.error as { message?: string }).message, 'boom')
  assert.equal(known.code, 'E_LOCKED')
})

test('redacts secret keys and bearer tokens', () => {
  const { lines, logger } = capture()
  logger.warn('probe.failed', 'Authorization: Bearer abc.def', {
    details: {
      token: 'abcdef',
      headers: { authorization: 'Bearer abcdef' },
      endpoint: 'http://example.test/rpc',
    },
  })
  const entry = JSON.parse(lines[0] ?? '{}') as Record<string, unknown>
  assert.equal(entry.message, 'Authorization: Bearer [redacted]')
  assert.deepEqual(entry.details, {
    token: '[redacted]',
    headers: '[redacted]',
    endpoint: 'http://example.test/rpc',
  })
})

test('redacts stack traces including nested causes', () => {
  const { lines, logger } = capture()
  const cause = new Error('Bearer fake.inner')
  const error = Object.assign(new Error('Bearer fake.outer'), { cause })
  logger.error('test.failed', 'failed', { error })
  assert.doesNotMatch(lines[0], /fake\./)
  const entry = JSON.parse(lines[0])
  assert.match(entry.error.stack, /Bearer \[redacted\]/)
  assert.match(entry.error.cause.stack, /Bearer \[redacted\]/)
})

test('child context merges and minLevel filters', () => {
  const lines: string[] = []
  const logger = createLogger({
    service: 'test-service',
    sink: (line) => lines.push(line),
    minLevel: 'warn',
    context: { scope: 'workspace:w1' },
  }).child({ feature: 'mcp' })
  logger.info('ignored', '不会落盘')
  logger.warn('kept', '会落盘')
  assert.equal(lines.length, 1)
  const entry = JSON.parse(lines[0] ?? '{}') as Record<string, unknown>
  assert.deepEqual(entry.context, { scope: 'workspace:w1', feature: 'mcp' })
})
