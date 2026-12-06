/** 窄宽抽屉开关状态。 */

import { useCallback, useState } from 'react'

/**
 * 窄宽详情抽屉是瞬态交互：选中项可以保留，但只有显式 openDrawer 才显示。
 * 页签切换、首次挂载或从宽切窄都不会自动弹出抽屉盖住列表。
 */
export function useNarrowDrawer(narrow: boolean) {
  const [state, setState] = useState({ narrow, open: false })

  // 宽窄切换时丢弃上一次的打开意图；这是 React 允许的“随 prop 调整 state”写法。
  if (state.narrow !== narrow) setState({ narrow, open: false })

  const open = narrow && state.narrow === narrow && state.open

  const openDrawer = useCallback(() => {
    if (narrow) setState({ narrow, open: true })
  }, [narrow])

  const closeDrawer = useCallback(() => {
    setState((current) => ({ ...current, open: false }))
  }, [])

  return { open, openDrawer, closeDrawer }
}
