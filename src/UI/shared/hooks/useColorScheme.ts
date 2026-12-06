/** 订阅深浅色：优先跟随 DSH 宿主主题，宿主缺失时回落系统偏好。 */

import { useEffect, useState } from 'react'
import { useMediaQuery } from './useMediaQuery'

export const DARK_QUERY = '(prefers-color-scheme: dark)'

/** DSH 在 <body> 上切换这个属性表示深色主题。 */
const HOST_DARK_ATTRIBUTE = 'data-ds-dark-theme'
/** DSH 在 <body> 上定义的基础背景变量；存在即说明面板运行在宿主里。 */
const HOST_BG_VARIABLE = '--dsw-alias-bg-base'

export type ColorScheme = 'light' | 'dark'

function readHostColorScheme(): ColorScheme | null {
  if (typeof document === 'undefined' || !document.body) return null
  const body = document.body
  if (body.hasAttribute(HOST_DARK_ATTRIBUTE)) return 'dark'
  if (document.documentElement.hasAttribute(HOST_DARK_ATTRIBUTE)) return 'dark'
  const hostBackground = getComputedStyle(body).getPropertyValue(HOST_BG_VARIABLE).trim()
  return hostBackground ? 'light' : null
}

/** 读宿主主题；不在 DSH 宿主里返回 null。 */
function useHostColorScheme(): ColorScheme | null {
  const [scheme, setScheme] = useState<ColorScheme | null>(readHostColorScheme)

  useEffect(() => {
    if (typeof document === 'undefined' || !document.body) return
    const sync = () => setScheme(readHostColorScheme())
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: [HOST_DARK_ATTRIBUTE],
    })
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: [HOST_DARK_ATTRIBUTE],
    })
    return () => observer.disconnect()
  }, [])

  return scheme
}

export function useColorScheme(): ColorScheme {
  const host = useHostColorScheme()
  const systemDark = useMediaQuery(DARK_QUERY)
  return host ?? (systemDark ? 'dark' : 'light')
}

export function usePrefersDark(): boolean {
  return useColorScheme() === 'dark'
}
