import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  isStringArray,
  useLocalStorage,
} from '../../../../src/UI-next/shared/hooks/useLocalStorage'

describe('useLocalStorage', () => {
  beforeEach(() => window.localStorage.clear())

  it('reads a valid stored value and writes updates', () => {
    window.localStorage.setItem('k', JSON.stringify(['a']))
    const { result } = renderHook(() => useLocalStorage<string[]>('k', [], isStringArray))
    expect(result.current[0]).toEqual(['a'])
    act(() => result.current[1](['b']))
    expect(result.current[0]).toEqual(['b'])
    expect(window.localStorage.getItem('k')).toBe('["b"]')
  })

  it('falls back when the stored JSON is invalid or the shape is wrong', () => {
    window.localStorage.setItem('broken', '{')
    const broken = renderHook(() =>
      useLocalStorage<string[]>('broken', ['fallback'], isStringArray),
    )
    expect(broken.result.current[0]).toEqual(['fallback'])

    window.localStorage.setItem('shape', JSON.stringify([1]))
    const shape = renderHook(() => useLocalStorage<string[]>('shape', ['fallback'], isStringArray))
    expect(shape.result.current[0]).toEqual(['fallback'])
  })

  it('supports updater functions', () => {
    const { result } = renderHook(() => useLocalStorage<number>('n', 1))
    act(() => result.current[1]((value) => value + 1))
    expect(result.current[0]).toBe(2)
    expect(window.localStorage.getItem('n')).toBe('2')
  })
})
