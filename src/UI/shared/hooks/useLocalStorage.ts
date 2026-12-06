/** 单键本地存储读写与容错。 */

import { useCallback, useEffect, useState } from 'react'

export function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

function readValue<T>(key: string, fallback: T, validate?: (value: unknown) => value is T): T {
  if (typeof window === 'undefined') return fallback
  try {
    const raw = window.localStorage.getItem(key)
    if (raw === null) return fallback
    const parsed: unknown = JSON.parse(raw)
    return validate ? (validate(parsed) ? parsed : fallback) : (parsed as T)
  } catch {
    return fallback
  }
}

export type LocalStorageSetter<T> = (value: T | ((previous: T) => T)) => void

/** 只负责一个键的读写；存储被禁用或内容损坏时退回初始值。 */
export function useLocalStorage<T>(
  key: string,
  initialValue: T,
  validate?: (value: unknown) => value is T,
): [T, LocalStorageSetter<T>] {
  const [value, setValue] = useState<T>(() => readValue(key, initialValue, validate))

  const set = useCallback<LocalStorageSetter<T>>((next) => {
    setValue((previous) =>
      typeof next === 'function' ? (next as (value: T) => T)(previous) : next,
    )
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return
    try {
      window.localStorage.setItem(key, JSON.stringify(value))
    } catch {
      // 浏览器禁用本地存储时退化为仅当前挂载内生效。
    }
  }, [key, value])

  return [value, set]
}
