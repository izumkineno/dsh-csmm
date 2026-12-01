import assert from 'node:assert/strict'
import { test } from 'node:test'
import { formatHostError } from '../../src/shared/lib/errors'

test('formatHostError maps a known code to its actionable phrase', () => {
  assert.equal(
    formatHostError({ code: 'E_REVISION', message: '数据已更新请重试' }),
    '数据已更新请重试（E_REVISION）',
  )
})

test('formatHostError extracts a code from an error message', () => {
  assert.equal(
    formatHostError(new Error('写入失败 E_LOCKED')),
    '存储锁被占用或残留；稍后重试，或打开顶部「存储锁」检查（E_LOCKED）',
  )
})

test('formatHostError keeps an unknown code after the raw message', () => {
  assert.equal(formatHostError({ code: 'E_CUSTOM', message: 'boom' }), 'boom（E_CUSTOM）')
})

test('formatHostError falls back for empty input', () => {
  assert.equal(formatHostError(null), '未知错误')
  assert.equal(formatHostError({ message: '' }), '未知错误')
})
