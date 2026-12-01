import { useCallback, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import { App as AntdApp, ConfigProvider } from 'antd'
import { buildThemeConfig } from './tokens'

const DARK_QUERY = '(prefers-color-scheme: dark)'

function getMediaQuery(): MediaQueryList | null {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return null
  return window.matchMedia(DARK_QUERY)
}

function subscribe(onChange: () => void): () => void {
  const media = getMediaQuery()
  if (!media) return () => undefined
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}

function getSnapshot(): boolean {
  return getMediaQuery()?.matches ?? false
}

function getServerSnapshot(): boolean {
  return false
}

export function usePrefersDark(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}

export function ThemeBridge({ children }: { children: ReactNode }) {
  const dark = usePrefersDark()
  const [root, setRoot] = useState<HTMLDivElement | null>(null)
  const theme = useMemo(() => buildThemeConfig(dark ? 'dark' : 'light'), [dark])
  const getPopupContainer = useCallback(() => root ?? document.body, [root])

  return (
    <div className="csmm-root" ref={setRoot}>
      <ConfigProvider
        prefixCls="csmm"
        iconPrefixCls="csmm-icon"
        getPopupContainer={getPopupContainer}
        theme={theme}
      >
        <AntdApp component={false}>{children}</AntdApp>
      </ConfigProvider>
    </div>
  )
}
