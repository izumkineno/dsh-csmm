import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { EditOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons'
import { Button, Space, Typography } from 'antd'
import type { GroupRecord, McpServerRecord, ServerStatus } from '../../../shared/types'
import { formatHostError } from '../../shared/lib/errors'
import { useCommandQueue } from '../../shared/hooks/useCommandQueue'
import { useConfirm } from '../../shared/hooks/useConfirm'
import { useToast } from '../../shared/hooks/useToast'
import { EmptyState } from '../../shared/ui/EmptyState'
import { IconButton } from '../../shared/ui/IconButton'
import { PanelDrawer } from '../../shared/ui/PanelDrawer'
import { ResourceListShell } from '../../shared/ui/ResourceListShell'
import { usePanelHost } from '../../app/PanelHostProvider'
import { useDispatch } from '../../app/state/DispatchContext'
import {
  useCatalogSelector,
  useMcpSelector,
  useSessionSelector,
} from '../../app/state/StateContext'
import {
  selectBootstrapStatus,
  selectCopy,
  selectGroups,
  selectMcpSelectedName,
  selectScope,
  selectServers,
  selectWorkspaces,
} from '../../app/state/selectors'
import { selectMcpGroups, selectMcpServer } from './selectors'
import { McpDetail } from './McpDetail'
import { McpRow } from './McpList'
import { ServerFormModal } from './ServerFormModal'
import { ToolPicker } from './ToolPicker'
import {
  deleteServerCommand,
  saveServerCommand,
  saveToolsCommand,
  toggleOAuthCommand,
  toggleServerCommand,
} from './commands'
import type { ServerFormValues } from './serverForm'

function useNarrowPanel() {
  const ref = useRef<HTMLDivElement>(null)
  const [narrow, setNarrow] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches,
  )

  useEffect(() => {
    const element = ref.current
    if (!element) return
    const update = () => {
      const width = element.getBoundingClientRect().width
      setNarrow(width > 0 ? width < 1024 : window.matchMedia('(max-width: 1023px)').matches)
    }
    update()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update)
      return () => window.removeEventListener('resize', update)
    }
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  return { ref, narrow }
}

function errorOf(result: { failed: { error: string }[] }): string | null {
  return result.failed[0]?.error ?? null
}

export function McpPage() {
  const dispatch = useDispatch()
  const host = usePanelHost()
  const queue = useCommandQueue()
  const confirm = useConfirm()
  const toast = useToast()
  const scope = useSessionSelector(selectScope)
  const workspaces = useSessionSelector(selectWorkspaces)
  const copy = useSessionSelector(selectCopy)
  const mcp = useMcpSelector((state) => state)
  const servers = useCatalogSelector(selectServers)
  const allGroups = useCatalogSelector(selectGroups)
  const selectedName = useMcpSelector(selectMcpSelectedName)
  const loading = useSessionSelector(selectBootstrapStatus) === 'loading'
  const error = useSessionSelector((state) =>
    state.bootstrap.status === 'error' ? state.bootstrap.error : null,
  )
  const { ref, narrow } = useNarrowPanel()
  const [activeKeys, setActiveKeys] = useState<string[]>(['local', 'inherited'])
  const [toolSaving, setToolSaving] = useState(false)
  const [toolOpen, setToolOpen] = useState(false)
  const returnFocusRef = useRef<HTMLElement | null>(null)

  const rememberFocus = () => {
    if (document.activeElement instanceof HTMLElement)
      returnFocusRef.current = document.activeElement
  }

  const groups = useMemo(
    () => selectMcpGroups(servers, scope, mcp.query),
    [mcp.query, scope, servers],
  )
  const selected = useMemo(() => selectMcpServer(servers, selectedName), [selectedName, servers])
  const usingGroups = useMemo(
    () =>
      selected
        ? allGroups.filter((group) =>
            group.items.some((item) => item.kind === 'mcp' && item.name === selected.name),
          )
        : [],
    [allGroups, selected],
  )
  const form = mcp.form

  useEffect(() => {
    if (form || toolOpen) return
    const target = returnFocusRef.current
    if (!target) return
    returnFocusRef.current = null
    target.focus()
  }, [form, toolOpen])

  const formBase = useMemo(() => {
    if (!form || form.mode !== 'edit' || !form.name) return null
    return selectMcpServer(servers, form.name)
  }, [form, servers])
  const tools = selected ? (mcp.toolDrafts[selected.name] ?? selected.tools) : []
  const toolDirty = selected ? (mcp.filterDirty[selected.name] ?? false) : false
  const toolQuery = selected ? (mcp.toolQueries[selected.name] ?? '') : ''
  const selectedStatus: ServerStatus = selected
    ? (mcp.testStatuses[selected.name] ?? selected.status)
    : 'disconnected'

  const reload = useCallback(async () => {
    dispatch({ type: 'bootstrap/loading' })
    try {
      const root =
        scope.kind === 'workspace'
          ? workspaces.find((workspace) => workspace.id === scope.id)?.path
          : undefined
      await host.load(scope, root)
      const snapshot = await host.snapshot()
      dispatch({ type: 'bootstrap/loaded', snapshot, scope })
    } catch (caught) {
      dispatch({ type: 'bootstrap/failed', error: formatHostError(caught) })
    }
  }, [dispatch, host, scope, workspaces])

  const openCreate = () => {
    rememberFocus()
    dispatch({ type: 'mcp/formOpened', mode: 'create', name: null })
  }
  const openEdit = (server: McpServerRecord) => {
    rememberFocus()
    dispatch({ type: 'mcp/formOpened', mode: 'edit', name: server.name })
  }

  const select = (name: string) => dispatch({ type: 'mcp/selected', name })

  const submitForm = async (values: ServerFormValues) => {
    const result = await queue.run([saveServerCommand(values, formBase, scope)])
    const failed = errorOf(result)
    if (failed) {
      toast.error(failed)
      return
    }
    dispatch({ type: 'mcp/formClosed' })
    toast.success(formBase ? '服务器已更新' : '服务器已保存')
  }

  const test = async (server: McpServerRecord) => {
    dispatch({ type: 'mcp/testingStarted', name: server.name })
    try {
      const outcome = await host.testConnection(server)
      dispatch({
        type: 'mcp/tested',
        name: server.name,
        status: outcome.status,
        message: outcome.message,
        tools: outcome.tools,
        updateServer: false,
      })
      if (outcome.status === 'connected') {
        toast.success(outcome.toast || '连接成功')
      } else {
        toast.error(outcome.toast || outcome.message || '连接失败')
      }
    } catch (caught) {
      const message = formatHostError(caught)
      dispatch({
        type: 'mcp/tested',
        name: server.name,
        status: 'error',
        message,
        tools: [],
        updateServer: false,
      })
      toast.error(message)
    }
  }

  const toggle = async (server: McpServerRecord) => {
    const result = await queue.run([toggleServerCommand(scope, server.name)])
    const failed = errorOf(result)
    if (failed) {
      toast.error(failed)
      return
    }
    toast.success(server.enabled === false ? '已启用服务器' : '已停用服务器')
  }

  const toggleOAuth = async (server: McpServerRecord) => {
    const result = await queue.run([toggleOAuthCommand(scope, server)])
    const failed = errorOf(result)
    if (failed) {
      toast.error(failed)
      return
    }
    toast.success(
      server.oauth ? copy?.oauthOff || 'OAuth 已关闭。' : copy?.oauthOn || 'OAuth 已开启。',
    )
  }

  const restart = () => toast.info(copy?.restart || '正在重启服务器…')

  const focusGroup = (group: GroupRecord) => {
    if (!selected) return
    dispatch({ type: 'groups/selected', id: group.id })
    dispatch({ type: 'groups/focusItem', item: { kind: 'mcp', name: selected.name } })
    dispatch({ type: 'ui/tabChanged', tab: 'manage' })
  }

  const remove = async (server: McpServerRecord) => {
    const inherited = scope.kind !== 'global' && server.scope === 'global'
    const ok = await confirm({
      title: inherited ? `停用 ${server.name}？` : `删除 ${server.name}？`,
      content: inherited
        ? '该服务器继承自全局；确认后只在当前工作区停用，不修改全局定义。'
        : server.envKeys?.length || server.headerKeys?.length
          ? '本层定义与已保存的密钥都会被删除，此操作不可撤销。'
          : '本层定义会被删除，此操作不可撤销。',
      danger: true,
      okText: inherited ? '停用' : '删除',
    })
    if (!ok) return
    const result = await queue.run([deleteServerCommand(scope, server.name)])
    const failed = errorOf(result)
    if (failed) {
      toast.error(failed)
      return
    }
    if (selectedName === server.name) dispatch({ type: 'mcp/selected', name: null })
    toast.success(inherited ? '已在当前工作区停用' : '服务器已删除')
  }

  const openTools = (server: McpServerRecord) => {
    rememberFocus()
    if (!mcp.toolDrafts[server.name]) {
      dispatch({ type: 'mcp/toolDraftLoaded', name: server.name, tools: server.tools })
    }
    setToolOpen(true)
  }

  const saveTools = async () => {
    if (!selected) return
    setToolSaving(true)
    try {
      const result = await queue.run([saveToolsCommand(scope, selected.name, tools)])
      const failed = errorOf(result)
      if (failed) {
        toast.error(failed)
        return
      }
      dispatch({ type: 'mcp/toolsSaved', name: selected.name })
      setToolOpen(false)
      toast.success('工具选择已保存')
    } finally {
      setToolSaving(false)
    }
  }

  return (
    <div className="csmm-mcp-page" ref={ref}>
      <div className="csmm-mcp-toolbar">
        <div>
          <Typography.Title level={4} className="csmm-mcp-heading">
            MCP 服务器
          </Typography.Title>
          <Typography.Text type="secondary">
            管理 {scope.kind === 'global' ? '全局' : '当前工作区'} 的服务器、工具与连接。
          </Typography.Text>
        </div>
        <Space>
          <Button icon={<ReloadOutlined />} onClick={() => void reload()}>
            刷新
          </Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
            新建服务器
          </Button>
        </Space>
      </div>

      <div className="csmm-mcp-layout">
        <aside className="csmm-mcp-list-pane" aria-label="服务器列表">
          <ResourceListShell
            title="服务器"
            groups={groups}
            query={mcp.query}
            onQueryChange={(query) => dispatch({ type: 'mcp/queryChanged', query })}
            activeKey={activeKeys}
            onActiveKeyChange={setActiveKeys}
            loading={loading}
            error={error}
            onRetry={() => void reload()}
            emptyText="没有匹配的服务器"
            storageKey="csmm.mcp.groups"
            renderItem={(server) => (
              <McpRow
                server={server}
                scope={scope}
                selected={server.name === selectedName}
                onSelect={select}
                actions={
                  <>
                    <IconButton
                      label="测试连接"
                      icon={<ReloadOutlined />}
                      loading={mcp.testing[server.name] ?? false}
                      onClick={(event) => {
                        event.stopPropagation()
                        void test(server)
                      }}
                    />
                    <IconButton
                      label="编辑服务器"
                      icon={<EditOutlined />}
                      onClick={(event) => {
                        event.stopPropagation()
                        openEdit(server)
                      }}
                    />
                  </>
                }
              />
            )}
          />
        </aside>

        {narrow ? (
          <PanelDrawer
            open={selected !== null}
            title={selected ? selected.label || selected.name : '服务器详情'}
            onClose={() => dispatch({ type: 'mcp/selected', name: null })}
            size={420}
          >
            {selected ? (
              <McpDetail
                server={selected}
                scope={scope}
                tools={tools}
                status={selectedStatus}
                testing={mcp.testing[selected.name] ?? false}
                testMessage={mcp.testMessages[selected.name] ?? ''}
                onEdit={() => openEdit(selected)}
                onToggle={() => void toggle(selected)}
                onDelete={() => void remove(selected)}
                onTools={() => openTools(selected)}
                onTest={() => void test(selected)}
                groups={usingGroups}
                onFocusGroup={focusGroup}
                onOAuth={() => void toggleOAuth(selected)}
                onRestart={restart}
              />
            ) : null}
          </PanelDrawer>
        ) : (
          <section className="csmm-mcp-detail-pane" aria-label="服务器详情">
            {selected ? (
              <McpDetail
                server={selected}
                scope={scope}
                tools={tools}
                status={selectedStatus}
                testing={mcp.testing[selected.name] ?? false}
                testMessage={mcp.testMessages[selected.name] ?? ''}
                onEdit={() => openEdit(selected)}
                onToggle={() => void toggle(selected)}
                onDelete={() => void remove(selected)}
                onTools={() => openTools(selected)}
                onTest={() => void test(selected)}
                groups={usingGroups}
                onFocusGroup={focusGroup}
                onOAuth={() => void toggleOAuth(selected)}
                onRestart={restart}
              />
            ) : (
              <EmptyState
                title="选择一台服务器"
                description="从左侧选择服务器查看详情、工具与连接状态。"
              />
            )}
          </section>
        )}
      </div>

      {form ? (
        <ServerFormModal
          key={form.mode + ':' + (form.name ?? 'new')}
          open
          base={formBase}
          existingNames={servers.map((server) => server.name)}
          onCancel={() => dispatch({ type: 'mcp/formClosed' })}
          onSubmit={submitForm}
        />
      ) : null}

      {selected && toolOpen ? (
        <ToolPicker
          open
          server={selected}
          tools={tools}
          query={toolQuery}
          dirty={toolDirty}
          saving={toolSaving}
          onQueryChange={(query) =>
            dispatch({ type: 'mcp/toolQueryChanged', name: selected.name, query })
          }
          onToolsChange={(next) =>
            dispatch({ type: 'mcp/toolDraftChanged', name: selected.name, tools: next })
          }
          onClose={() => setToolOpen(false)}
          onSave={() => void saveTools()}
        />
      ) : null}
    </div>
  )
}
