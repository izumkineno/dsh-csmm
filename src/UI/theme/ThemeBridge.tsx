/** 深浅主题桥：把系统偏好映射到 antd token。 */

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { useColorScheme } from '../shared/hooks/useColorScheme'
import { buildThemeConfig } from './tokens'

export { usePrefersDark } from '../shared/hooks/useColorScheme'

const RootContainerContext = createContext<HTMLElement | null>(null)

export function useRootContainer(): HTMLElement | null {
  return useContext(RootContainerContext)
}

export function ThemeBridge({ children }: { children: ReactNode }) {
  const dark = useColorScheme() === 'dark'
  const [root, setRoot] = useState<HTMLDivElement | null>(null)
  const theme = useMemo(() => buildThemeConfig(dark ? 'dark' : 'light'), [dark])
  const cspNonce = useMemo(
    () =>
      typeof document === 'undefined'
        ? undefined
        : document.querySelector<HTMLScriptElement>('script[nonce]')?.nonce || undefined,
    [],
  )
  const getPopupContainer = useCallback(() => root ?? document.body, [root])

  return (
    <div className="csmm-root" ref={setRoot}>
      <RootContainerContext.Provider value={root}>
        <ConfigProvider
          prefixCls="csmm"
          iconPrefixCls="csmm-icon"
          locale={zhCN}
          csp={cspNonce ? { nonce: cspNonce } : undefined}
          getPopupContainer={getPopupContainer}
          theme={theme}
        >
          <AntdApp component={false}>{children}</AntdApp>
        </ConfigProvider>
      </RootContainerContext.Provider>
    </div>
  )
}
