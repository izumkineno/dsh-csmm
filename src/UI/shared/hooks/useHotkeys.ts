/** 编辑器内的快捷键监听。 */

import { useEffect, type RefObject } from 'react'

export interface HotkeyHandlers {
  save: () => void
}

export interface HotkeyOptions {
  enabled?: boolean
}

/** 只在编辑器容器内监听 Ctrl/Cmd+S；输入法组合期间不触发。 */
export function useHotkeys(
  ref: RefObject<HTMLElement | null>,
  handlers: HotkeyHandlers,
  options: HotkeyOptions = {},
): void {
  const enabled = options.enabled ?? true
  const save = handlers.save

  useEffect(() => {
    const element = ref.current
    if (!element || !enabled) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing) return
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 's') return
      event.preventDefault()
      save()
    }
    element.addEventListener('keydown', onKeyDown)
    return () => element.removeEventListener('keydown', onKeyDown)
  }, [enabled, ref, save])
}
