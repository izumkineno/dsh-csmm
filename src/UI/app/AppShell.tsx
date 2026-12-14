/** 四页 Shell：页签、作用域栏、主区与窄宽布局。 */

import { useEffect, useRef, type ReactNode } from 'react'
import { Alert, Button } from 'antd'
import type { Command, Scope } from '../../shared/types'
import { ErrorBoundary } from './ErrorBoundary'
import { PageTabs } from './PageTabs'
import { ScopeRail, ScopeSelect } from './ScopeRail'
import { TopBar } from './TopBar'
import { selectMainFocusRequest } from './state/selectors'
import { useMcpSelector, useSession, useUiSelector } from './state/StateContext'
import { usePanelNavigation } from './usePanelNavigation'
import { useDshCatalogWarmup } from './useDshCatalogWarmup'
import { issueMessage } from '../../shared/issues'
import { useConfirm } from '../shared/hooks/useConfirm'
import { useDirtyGuard } from '../shared/hooks/useDirtyGuard'
import { useAnyDirty, useRegisterDirty } from './DirtyState'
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
  const toolsDirty = useMcpSelector((mcp) => Object.values(mcp.filterDirty).some(Boolean))
  useRegisterDirty('mcp-tools', toolsDirty)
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
  const untrusted = session.scope.kind === 'workspace' && workspace?.trusted !== true

  const handleTrust = () => {
    if (!workspace) return
    void guard().then(async (ok) => {
      if (!ok) return
      const confirmed = await confirm({
        title: `信任工作区「${workspace.title}」？`,
        content:
          '信任后插件会读取该工作区的提示词、技能、MCP 与配置集，并把生效组注入 agent。测试 MCP 连接会按需启动本地服务器进程；保存 DSH 技能源会改写 .dsh/skills 中的 SKILL.md，并在 .dsh/<workspace-id>/skill-backups 留备份。未信任时插件只读取全局层。该信任只覆盖本插件，不改变 DSH 原生项目技能与 AGENTS.md 的加载。请只信任你控制的目录。',
        okText: '信任并加载',
        cancelText: '暂不信任',
      })
      if (!confirmed) return
      // 显式带上当前 revision：传输层也会盖一次，这里是纵深防御。
      const commands: Command[] = [
        {
          type: 'trust.set',
          workspaceId: workspace.id,
          trusted: true,
          expectedRevision: session.bootstrap.revision,
        },
      ]
      const result = await queue.run(commands)
      if (result.failed.length > 0) {
        toast.error('信任工作区失败：' + result.failed[0].error)
        return
      }
      toast.success('已信任工作区，已重新加载')
    })
  }

  const handleRevokeTrust = () => {
    const target = workspace
    if (target?.trusted !== true) return
    void guard().then(async (ok) => {
      if (!ok) return
      const confirmed = await confirm({
        title: `取消信任工作区「${target.title}」？`,
        content:
          '取消后插件只读取全局层：不再读取该工作区的提示词、技能、MCP 与配置集，不再向 agent 注入，也不会在测试连接时启动 MCP 进程或写入技能源文件。当前作用域会切回全局。',
        okText: '取消信任',
        cancelText: '保持信任',
        danger: true,
      })
      if (!confirmed) return
      const commands: Command[] = [
        {
          type: 'trust.set',
          workspaceId: target.id,
          trusted: false,
          expectedRevision: session.bootstrap.revision,
        },
      ]
      const result = await queue.run(commands)
      if (result.failed.length > 0) {
        toast.error('取消信任工作区失败：' + result.failed[0].error)
        return
      }
      toast.success('已取消信任，已切回全局作用域')
      await switchScope({ kind: 'global' })
    })
  }

  return (
    <div className="csmm-shell">
      <a className="csmm-skip-link" href="#csmm-main">
        跳到主内容
      </a>
      <TopBar
        onRefresh={handleRefresh}
        onRevokeTrust={workspace?.trusted === true ? handleRevokeTrust : undefined}
        refreshing={refreshing}
        trustedWorkspaceTitle={workspace?.trusted === true ? workspace.title : undefined}
      />
      {untrusted ? (
        <Alert
          className="csmm-trust-banner"
          type="warning"
          showIcon
          title={issueMessage('W_TRUST')}
          description="未受信任时只读取全局层；当前工作区的提示词、技能、MCP 与配置集不能新建或编辑，也不会注入 agent 或启动 MCP 探测。"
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
