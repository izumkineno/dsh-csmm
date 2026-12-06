/** 按容器宽度判定窄宽布局。 */

import { useEffect, useRef, useState } from 'react'
import { useMediaQuery } from './useMediaQuery'

/**
 * 宽窄判定以页面容器为准：桌面外壳里页面比视口窄，只看视口会把详情错误地塞进抽屉。
 * 默认 860px，与四页双栏布局的实际最小宽度一致。
 */
export function useNarrowPanel(threshold = 860) {
  const ref = useRef<HTMLDivElement>(null)
  const mediaNarrow = useMediaQuery(`(max-width: ${threshold - 1}px)`)
  const [narrow, setNarrow] = useState(mediaNarrow)

  useEffect(() => {
    const element = ref.current
    if (!element) return
    const update = () => {
      const width = element.getBoundingClientRect().width
      setNarrow(width > 0 ? width < threshold : mediaNarrow)
    }
    update()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update)
      return () => window.removeEventListener('resize', update)
    }
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [threshold, mediaNarrow])

  return { ref, narrow }
}
