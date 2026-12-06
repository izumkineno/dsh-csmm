/** 日期、字节与数字的统一展示格式。 */

import dayjs from 'dayjs'
import 'dayjs/locale/zh-cn'

export type DateValue = string | number | Date | null | undefined

function toDayjs(value: DateValue) {
  if (value === null || value === undefined || value === '') return null
  const parsed = dayjs(value).locale('zh-cn')
  return parsed.isValid() ? parsed : null
}

/** 统一日期展示；无效值不抛错，显示破折号。 */
export function formatDateTime(value: DateValue): string {
  const parsed = toDayjs(value)
  return parsed ? parsed.format('YYYY-MM-DD HH:mm') : '—'
}

export function formatDate(value: DateValue): string {
  const parsed = toDayjs(value)
  return parsed ? parsed.format('YYYY-MM-DD') : '—'
}

/** 字节只展示 B/KB/MB；KB/MB 保留一位小数。 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—'
  if (bytes < 1024) return Math.round(bytes) + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
}

const numberFormat = new Intl.NumberFormat('zh-CN')

export function formatNumber(value: number): string {
  return Number.isFinite(value) ? numberFormat.format(value) : '—'
}
