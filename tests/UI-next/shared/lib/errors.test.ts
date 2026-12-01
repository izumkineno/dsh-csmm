import { describe, expect, it } from 'vitest'
import { formatHostError } from '../../../../src/UI-next/shared/lib/errors'

describe('formatHostError', () => {
  it('translates known codes and keeps the code visible', () => {
    expect(formatHostError({ code: 'E_LOCKED', message: 'storage busy' })).toBe(
      '存储锁被占用或残留；稍后重试，或打开顶部「存储锁」检查（E_LOCKED）',
    )
    expect(formatHostError('E_TRUST')).toBe('先信任工作区（E_TRUST）')
  })

  it('keeps unknown codes with the original text and avoids duplicating the code', () => {
    expect(formatHostError({ code: 'E_WEIRD', message: 'boom' })).toBe('boom（E_WEIRD）')
    expect(formatHostError('E_WEIRD')).toBe('E_WEIRD')
    expect(formatHostError('boom（E_WEIRD）')).toBe('boom（E_WEIRD）')
  })

  it('falls back for empty and primitive errors', () => {
    expect(formatHostError(null)).toBe('未知错误')
    expect(formatHostError('boom')).toBe('boom')
    expect(formatHostError(42)).toBe('42')
  })
})
