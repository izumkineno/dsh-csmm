import { useEffect, useRef, type ReactNode } from 'react'
import type { Scope } from '../../shared/types'
import { ErrorBoundary } from './ErrorBoundary'
import { PageTabs } from './PageTabs'
import { ScopeRail, ScopeSelect } from './ScopeRail'
import { TopBar } from './TopBar'
import { selectMainFocusRequest } from './state/selectors'
import { useUiSelector } from './state/StateContext'
import { usePanelNavigation } from './usePanelNavigation'

export function AppShell({ children }: { children: ReactNode }) {
  const { refresh, switchScope, refreshing } = usePanelNavigation()
  const mainFocusRequest = useUiSelector(selectMainFocusRequest)
  const mainRef = useRef<HTMLElement>(null)

  useEffect(() => {
    if (mainFocusRequest === 0) return
    mainRef.current?.focus()
  }, [mainFocusRequest])

  const handleRefresh = () => {
    void refresh()
  }
  const handleSwitchScope = (scope: Scope) => {
    void switchScope(scope)
  }

  return (
    <div className="csmm-shell">
      <a className="csmm-skip-link" href="#csmm-main">
        跳到主内容
      </a>
      <TopBar onRefresh={handleRefresh} refreshing={refreshing} />
      <div className="csmm-compact-scope">
        <ScopeSelect onSwitchScope={handleSwitchScope} />
      </div>
      <div aria-busy={refreshing} className="csmm-shell-body">
        <nav aria-label="作用域" className="csmm-scope">
          <ErrorBoundary title="作用域栏渲染出错了">
            <ScopeRail onSwitchScope={handleSwitchScope} />
          </ErrorBoundary>
        </nav>
        <div className="csmm-main-column">
          <ErrorBoundary title="页签渲染出错了">
            <PageTabs />
          </ErrorBoundary>
          <main
            aria-label="主内容"
            className="csmm-main"
            id="csmm-main"
            ref={mainRef}
            tabIndex={-1}
          >
            <ErrorBoundary title="主内容区渲染出错了">{children}</ErrorBoundary>
          </main>
        </div>
      </div>
    </div>
  )
}
