import { describe, expect, it } from 'vitest'
import {
  formatBytes,
  formatDate,
  formatDateTime,
  formatNumber,
} from '../../../../src/UI-next/shared/lib/format'

describe('format', () => {
  it('formats date and time in zh-CN order and turns invalid values into a dash', () => {
    expect(formatDateTime('2026-12-01T08:05:00')).toBe('2026-12-01 08:05')
    expect(formatDate('2026-12-01T08:05:00')).toBe('2026-12-01')
    expect(formatDateTime('not-a-date')).toBe('—')
    expect(formatDateTime(null)).toBe('—')
    expect(formatDate(undefined)).toBe('—')
  })

  it('formats bytes with one decimal for KB and MB', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(1023)).toBe('1023 B')
    expect(formatBytes(1024)).toBe('1.0 KB')
    expect(formatBytes(1536)).toBe('1.5 KB')
    expect(formatBytes(1024 * 1024)).toBe('1.0 MB')
    expect(formatBytes(-1)).toBe('—')
    expect(formatBytes(Number.NaN)).toBe('—')
  })

  it('formats numbers with zh-CN grouping', () => {
    expect(formatNumber(1234)).toBe('1,234')
    expect(formatNumber(0)).toBe('0')
    expect(formatNumber(Number.POSITIVE_INFINITY)).toBe('—')
  })
})
