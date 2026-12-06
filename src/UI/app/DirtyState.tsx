/** 汇总各页面与编辑器的未保存状态。 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

interface DirtyContextValue {
  dirty: boolean
  keys: ReadonlySet<string>
  setDirty(key: string, dirty: boolean): void
}

const DirtyContext = createContext<DirtyContextValue | null>(null)

/** 收集各页面/编辑器的未保存状态，供 Shell 的页签、刷新与作用域切换统一确认。 */
export function DirtyProvider({ children }: { children: ReactNode }) {
  const [keys, setKeys] = useState<ReadonlySet<string>>(() => new Set())
  const setDirty = useCallback((key: string, dirty: boolean) => {
    setKeys((previous) => {
      if (previous.has(key) === dirty) return previous
      const next = new Set(previous)
      if (dirty) next.add(key)
      else next.delete(key)
      return next
    })
  }, [])
  const value = useMemo(() => ({ dirty: keys.size > 0, keys, setDirty }), [keys, setDirty])
  return <DirtyContext.Provider value={value}>{children}</DirtyContext.Provider>
}

/** 页面/编辑器在 dirty 变化时登记；卸载或变干净时自动清除。 */
export function useRegisterDirty(key: string, dirty: boolean) {
  const setDirty = useContext(DirtyContext)?.setDirty
  useEffect(() => {
    if (!setDirty) return
    setDirty(key, dirty)
    return () => setDirty(key, false)
  }, [dirty, key, setDirty])
}

export function useAnyDirty() {
  return useContext(DirtyContext)?.dirty ?? false
}

/** 读取当前登记的 dirty key；页面内切换时用来判断“是不是这个编辑器有草稿”。 */
export function useDirtyKeys(): ReadonlySet<string> {
  return useContext(DirtyContext)?.keys ?? EMPTY_DIRTY_KEYS
}

const EMPTY_DIRTY_KEYS: ReadonlySet<string> = new Set()
