/** 页面卸载/切换前的未保存确认。 */

import { useCallback, useEffect } from 'react'

/**
 * 未保存时拦截浏览器离开，并给页面内导航一个异步确认函数。
 * 返回的函数在 dirty=false 时直接放行。
 */
export function useDirtyGuard(
  dirty: boolean,
  confirm: () => Promise<boolean>,
): () => Promise<boolean> {
  const guard = useCallback(async () => (dirty ? confirm() : true), [confirm, dirty])

  useEffect(() => {
    if (!dirty || typeof window === 'undefined') return
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty])

  return guard
}
