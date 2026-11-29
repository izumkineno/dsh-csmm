import test from 'node:test'
import assert from 'node:assert/strict'
import { formatHostError } from '../../../src/UI/model/hostErrors'

const CASES: Array<[string, string]> = [
  ['E_REVISION', '数据已更新请重试'],
  ['E_LOCKED', '存储锁被占用或残留；稍后重试，或打开顶部「存储锁」检查'],
  ['E_TRUST', '先信任工作区'],
  ['E_WORKSPACE_UNTRUSTED', '先信任工作区'],
  ['E_SKILL_CONFLICT', '源文件已在磁盘上变化请重新载入'],
  ['E_PATH_ESCAPE', '路径越界已拒绝'],
  ['E_SOURCE_READONLY', '来源只读不可写'],
  ['E_SKILL_TOO_LARGE', '超过 800000 字节'],
  ['E_NOT_FOUND', '目标不存在请刷新'],
  ['E_SOURCE_MISSING', '目标不存在请刷新'],
  ['E_PROTOCOL', '宿主响应不完整请重试'],
]

for (const [code, phrase] of CASES) {
  test('formatHostError maps ' + code, () => {
    assert.equal(formatHostError(code + ': detail'), phrase + '（' + code + '）')
  })
}

test('formatHostError reads the code property off host errors', () => {
  const error = Object.assign(new Error('revision conflict'), { code: 'E_REVISION' })
  assert.equal(formatHostError(error), '数据已更新请重试（E_REVISION）')
})

test('formatHostError keeps the raw text of unknown codes and appends the code', () => {
  assert.equal(formatHostError('E_FOO: boom'), 'E_FOO: boom（E_FOO）')
  assert.equal(formatHostError('E_FOO'), 'E_FOO')
})

test('formatHostError leaves messages without a code alone', () => {
  assert.equal(formatHostError('disk full'), 'disk full')
  assert.equal(formatHostError(new Error('state gone')), 'state gone')
  assert.equal(formatHostError(''), '未知错误')
})
