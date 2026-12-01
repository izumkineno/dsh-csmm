import { describe, expect, it } from 'vitest'
import {
  patchAt,
  removeByKey,
  updateAt,
  upsertByKey,
} from '../../../../src/UI-next/shared/lib/immutable'

interface Row {
  id: string
  label: string
}

const rows: Row[] = [
  { id: 'a', label: 'A' },
  { id: 'b', label: 'B' },
]

describe('immutable helpers', () => {
  it('updateAt replaces one item and keeps the original array', () => {
    const next = updateAt(rows, 1, { id: 'b', label: 'B2' })
    expect(next).not.toBe(rows)
    expect(next[1]).toEqual({ id: 'b', label: 'B2' })
    expect(rows[1]).toEqual({ id: 'b', label: 'B' })
  })

  it('updateAt returns the same array for out-of-range and identical values', () => {
    expect(updateAt(rows, -1, rows[0])).toBe(rows)
    expect(updateAt(rows, 9, rows[0])).toBe(rows)
    expect(updateAt(rows, 0, rows[0])).toBe(rows)
  })

  it('patchAt merges a partial update and leaves the source untouched', () => {
    const next = patchAt(rows, 0, { label: 'A2' })
    expect(next[0]).toEqual({ id: 'a', label: 'A2' })
    expect(rows[0]).toEqual({ id: 'a', label: 'A' })
    expect(patchAt(rows, 0, {})).toBe(rows)
  })

  it('upsertByKey replaces a matching row or appends a new one', () => {
    const replaced = upsertByKey(rows, 'id', { id: 'a', label: 'A2' })
    expect(replaced[0]).toEqual({ id: 'a', label: 'A2' })
    const appended = upsertByKey(rows, 'id', { id: 'c', label: 'C' })
    expect(appended).toHaveLength(3)
    expect(appended[2].id).toBe('c')
  })

  it('removeByKey removes a matching row and returns the original when absent', () => {
    expect(removeByKey(rows, 'id', 'a')).toEqual([{ id: 'b', label: 'B' }])
    expect(removeByKey(rows, 'id', 'z')).toBe(rows)
  })
})
