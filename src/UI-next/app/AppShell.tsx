import { useEffect, useRef, type ReactNode } from 'react'
import type { Scope } from '../../shared/types'
import { ErrorBoundary } from './ErrorBoundary'
import { PageTabs } from './PageTabs'
import { ScopeRail, ScopeSelect } from './ScopeRail'
import { TopBar } from './TopBar'
import { selectMainFocusRequest } from './state/selectors'
import { useUiSelector } from './state/StateContext'
import { usePanelNavigation } from './usePanelNavigation'
import { useConfirm } from '../shared/hooks/useConfirm'
import { useDirtyGuard } from '../shared/hooks/useDirtyGuard'
import { useAnyDirty } from './DirtyState'

export function AppShell({ children }: { children: ReactNode }) {
  const { refresh, switchScope, refreshing } = usePanelNavigation()
  const mainFocusRequest = useUiSelector(selectMainFocusRequest)
  const mainRef = useRef<HTMLElement>(null)
  const confirm = useConfirm()
  const dirty = useAnyDirty()
  const guard = useDirtyGuard(dirty, () =>
    confirm({
      title: '有未保存的更改',
      content: '刷新或切换作用域会丢失当前未保存的编辑。',
      okText: '放弃更改并继续',
      cancelText: '继续编辑',
    }),
  )

  useEffect(() => {
    if (mainFocusRequest === 0) return
    mainRef.current?.focus()
  }, [mainFocusRequest])

  const handleRefresh = () => {
    void guard().then((ok) => {
      if (ok) void refresh()
    })
  }
  const handleSwitchScope = (scope: Scope) => {
    void guard().then((ok) => {
      if (ok) void switchScope(scope)
    })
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
