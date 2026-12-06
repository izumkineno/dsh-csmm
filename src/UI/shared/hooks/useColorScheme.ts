/** 订阅系统深浅色偏好。 */

import { useMediaQuery } from './useMediaQuery'

export const DARK_QUERY = '(prefers-color-scheme: dark)'

export type ColorScheme = 'light' | 'dark'

export function useColorScheme(): ColorScheme {
  return useMediaQuery(DARK_QUERY) ? 'dark' : 'light'
}

export function usePrefersDark(): boolean {
  return useColorScheme() === 'dark'
}
