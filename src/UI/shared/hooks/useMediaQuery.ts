/** 订阅媒体查询。 */

import { useCallback, useMemo, useSyncExternalStore } from 'react'

/** 订阅一个媒体查询；SSR 与无 matchMedia 环境返回 false。 */
export function useMediaQuery(query: string): boolean {
  const media = useMemo(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return null
    return window.matchMedia(query)
  }, [query])

  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!media) return () => undefined
      media.addEventListener('change', onChange)
      return () => media.removeEventListener('change', onChange)
    },
    [media],
  )

  const getSnapshot = useCallback(() => media?.matches ?? false, [media])

  return useSyncExternalStore(subscribe, getSnapshot, () => false)
}
