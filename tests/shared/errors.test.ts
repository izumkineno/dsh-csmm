import assert from 'node:assert/strict'
import { test } from 'node:test'
import { formatHostError, issueMessage } from '../../src/shared/lib/errors'

test('formatHostError maps a known code to its actionable phrase', () => {
  assert.equal(
    formatHostError({ code: 'E_REVISION', message: '数据已更新请重试' }),
    '数据已更新请重试（E_REVISION）',
  )
})

test('formatHostError extracts a code from an error message', () => {
  assert.equal(
    formatHostError(new Error('写入失败 E_LOCKED')),
    '存储锁被占用或残留；稍后重试，或到配置集页工具栏打开「存储锁」检查（E_LOCKED）',
  )
})

test('formatHostError keeps an unknown code after the raw message', () => {
  assert.equal(formatHostError({ code: 'E_CUSTOM', message: 'boom' }), 'boom（E_CUSTOM）')
})

test('formatHostError falls back for empty input', () => {
  assert.equal(formatHostError(null), '发生未预期错误，请重试（E_UNEXPECTED）')
  assert.equal(formatHostError({ message: '' }), '发生未预期错误，请重试（E_UNEXPECTED）')
})

test('formatHostError does not append the same code twice', () => {
  assert.equal(formatHostError('boom（E_UNEXPECTED）'), 'boom（E_UNEXPECTED）')
})

test('issueMessage uses catalog text and appends the code once', () => {
  assert.equal(issueMessage('E_CLIPBOARD'), '无法写入剪贴板，请检查浏览器权限（E_CLIPBOARD）')
  assert.equal(issueMessage('E_CLIPBOARD', '复制失败'), '复制失败（E_CLIPBOARD）')
  assert.equal(issueMessage('E_CLIPBOARD', '复制失败（E_CLIPBOARD）'), '复制失败（E_CLIPBOARD）')
  assert.equal(
    issueMessage('W_PARTIAL', '已导入 1 个，失败 1 个'),
    '已导入 1 个，失败 1 个（W_PARTIAL）',
  )
})
