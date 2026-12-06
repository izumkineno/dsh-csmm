import { describe, expect, it } from 'vitest'
import { formatHostError } from '../../../../src/UI/shared/lib/errors'

const KNOWN_CODES: Array<[string, string]> = [
  ['E_REVISION', '数据已更新请重试'],
  ['E_LOCKED', '存储锁被占用或残留；稍后重试，或到配置集页工具栏打开「存储锁」检查'],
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

describe('formatHostError', () => {
  it.each(KNOWN_CODES)('translates %s to its actionable phrase', (code, phrase) => {
    expect(formatHostError(`${code}: detail`)).toBe(`${phrase}（${code}）`)
  })

  it('translates known codes and keeps the code visible', () => {
    expect(formatHostError({ code: 'E_LOCKED', message: 'storage busy' })).toBe(
      '存储锁被占用或残留；稍后重试，或到配置集页工具栏打开「存储锁」检查（E_LOCKED）',
    )
    expect(formatHostError('E_TRUST')).toBe('先信任工作区（E_TRUST）')
  })

  it('keeps unknown codes with the original text and avoids duplicating the code', () => {
    expect(formatHostError({ code: 'E_WEIRD', message: 'boom' })).toBe('boom（E_WEIRD）')
    expect(formatHostError('E_WEIRD')).toBe('E_WEIRD')
    expect(formatHostError('boom（E_WEIRD）')).toBe('boom（E_WEIRD）')
  })

  it('falls back for empty and primitive errors', () => {
    expect(formatHostError(null)).toBe('发生未预期错误，请重试（E_UNEXPECTED）')
    expect(formatHostError('boom')).toBe('boom（E_UNEXPECTED）')
    expect(formatHostError(42)).toBe('42（E_UNEXPECTED）')
  })
})
