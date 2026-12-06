/** 四页 Shell：页签、作用域栏、主区与窄宽布局。 */

import { useEffect, useRef, type ReactNode } from 'react'
import { Alert, Button } from 'antd'
import type { Scope } from '../../shared/types'
import { ErrorBoundary } from './ErrorBoundary'
import { PageTabs } from './PageTabs'
import { ScopeRail, ScopeSelect } from './ScopeRail'
import { TopBar } from './TopBar'
import { selectMainFocusRequest } from './state/selectors'
import { useSession, useUiSelector } from './state/StateContext'
import { usePanelNavigation } from './usePanelNavigation'
import { useDshCatalogWarmup } from './useDshCatalogWarmup'
import { issueMessage } from '../../shared/issues'
import { useConfirm } from '../shared/hooks/useConfirm'
import { useDirtyGuard } from '../shared/hooks/useDirtyGuard'
import { useAnyDirty } from './DirtyState'
import { useCommandQueue } from '../shared/hooks/useCommandQueue'
import { useToast } from '../shared/hooks/useToast'

export function AppShell({ children }: { children: ReactNode }) {
  const { refresh, switchScope, refreshing } = usePanelNavigation()
  useDshCatalogWarmup()
  const session = useSession()
  const queue = useCommandQueue()
  const toast = useToast()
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

  const workspace =
    session.scope.kind === 'workspace'
      ? session.workspaces.find((entry) => entry.id === session.scope.id)
      : undefined
  const untrusted = workspace !== undefined && !workspace.trusted

  const handleTrust = () => {
    if (!workspace) return
    void guard().then(async (ok) => {
      if (!ok) return
      const confirmed = await confirm({
        title: `信任工作区「${workspace.title}」？`,
        content:
          '不信任时仍可只读查看全局层；信任后还能读取当前工作区的提示词、技能、MCP 与配置集，并允许插件写入该工作区的 .dsh/ 技能与备份。请只信任你控制的目录。',
        okText: '信任并加载',
        cancelText: '暂不信任',
      })
      if (!confirmed) return
      const result = await queue.run([
        { type: 'trust.set', workspaceId: workspace.id, trusted: true },
      ])
      if (result.failed.length > 0) {
        toast.error('信任工作区失败：' + result.failed[0].error)
        return
      }
      toast.success('已信任工作区，已重新加载')
    })
  }

  return (
    <div className="csmm-shell">
      <a className="csmm-skip-link" href="#csmm-main">
        跳到主内容
      </a>
      <TopBar onRefresh={handleRefresh} refreshing={refreshing} />
      {untrusted ? (
        <Alert
          className="csmm-trust-banner"
          type="warning"
          showIcon
          title={issueMessage('W_TRUST')}
          description="未受信任时只读取全局层；当前工作区的提示词、技能、MCP 与配置集都不能新建或编辑，切换作用域前请先信任。"
          action={
            <Button size="small" type="primary" loading={queue.pending} onClick={handleTrust}>
              信任此工作区
            </Button>
          }
        />
      ) : null}
      <div className="csmm-compact-scope">
        <ScopeSelect onSwitchScope={handleSwitchScope} />
      </div>
      <div aria-busy={refreshing} className="csmm-shell-body">
        <nav aria-label="作用域导航" className="csmm-scope">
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
