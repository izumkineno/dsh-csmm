/** 不可变数组操作；reducer 只用这些 helper，不引入 Immer。 */

export function updateAt<T>(items: readonly T[], index: number, next: T): T[] {
  if (index < 0 || index >= items.length) return items as T[]
  if (Object.is(items[index], next)) return items as T[]
  const copy = items.slice()
  copy[index] = next
  return copy
}

export function patchAt<T extends object>(
  items: readonly T[],
  index: number,
  patch: Partial<T>,
): T[] {
  if (index < 0 || index >= items.length) return items as T[]
  if (Object.keys(patch).length === 0) return items as T[]
  return updateAt(items, index, { ...items[index], ...patch })
}

export function upsertByKey<T, K extends keyof T>(items: readonly T[], key: K, value: T): T[] {
  const index = items.findIndex((item) => Object.is(item[key], value[key]))
  if (index < 0) return [...items, value]
  return updateAt(items, index, value)
}

export function removeByKey<T, K extends keyof T>(items: readonly T[], key: K, value: T[K]): T[] {
  const index = items.findIndex((item) => Object.is(item[key], value))
  if (index < 0) return items as T[]
  return [...items.slice(0, index), ...items.slice(index + 1)]
}
