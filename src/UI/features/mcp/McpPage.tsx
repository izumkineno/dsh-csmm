/** MCP 页：以 serverKey 为身份的配置管理与按需探测。 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { EditOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons'
import { Button, Space, Tag, Tooltip, Typography } from 'antd'
import type { GroupRecord, McpServerEntry } from '../../../shared/types'
import { serverKey } from '../../../shared/types'
import { formatHostError, issueMessage } from '../../shared/lib/errors'
import { useNarrowDrawer } from '../../shared/hooks/useNarrowDrawer'
import { useNarrowPanel } from '../../shared/hooks/useNarrowPanel'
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
  selectDshMcpServers,
  selectGroups,
  selectMcpServers,
  selectScope,
  selectWorkspaces,
} from '../../app/state/selectors'
import { hostMcpStateColor, hostMcpStateLabel } from './hostStatus'
import { McpDetail } from './McpDetail'
import { McpRow } from './McpList'
import { ServerFormModal } from './ServerFormModal'
import {
  deleteServerCommand,
  saveServerCommand,
  saveToolsCommand,
  toggleServerCommand,
} from './commands'
import { scopeOf, scopeSignature } from './scope'
import type { ServerFormValues } from './serverForm'
import {
  isTesting,
  selectEffectiveTools,
  selectMcpGroups,
  selectMcpServer,
  selectProbe,
} from './selectors'

function errorOf(result: { failed: { error: string }[] }): string | null {
  return result.failed[0]?.error ?? null
}

/** 只包含会影响探测结果的配置；标签、说明等展示字段变化不算失效。 */
function serverConfigSignature(entry: McpServerEntry): string {
  return JSON.stringify({
    transport: entry.transport,
    command: entry.command ?? '',
    args: entry.args ?? [],
    cwd: entry.cwd ?? '',
    url: entry.url ?? '',
    auth: entry.auth,
    enabled: entry.enabled !== false,
    envKeys: entry.envKeys ?? [],
    headerKeys: entry.headerKeys ?? [],
  })
}

/** 以 serverKey 为唯一身份的 MCP 页：配置管理 + 按需真实探测。 */
export function McpPage() {
  const dispatch = useDispatch()
  const host = usePanelHost()
  const queue = useCommandQueue()
  const confirm = useConfirm()
  const toast = useToast()
  const scope = useSessionSelector(selectScope)
  const workspaces = useSessionSelector(selectWorkspaces)
  const mcp = useMcpSelector((state) => state)
  const entries = useCatalogSelector(selectMcpServers)
  const hostServers = useCatalogSelector(selectDshMcpServers)
  const allGroups = useCatalogSelector(selectGroups)
  const loading = useSessionSelector(selectBootstrapStatus) === 'loading'
  const error = useSessionSelector((state) =>
    state.bootstrap.status === 'error' ? state.bootstrap.error : null,
  )
  const { ref, narrow } = useNarrowPanel()
  const detailDrawer = useNarrowDrawer(narrow)
  const [searchSlot, setSearchSlot] = useState<HTMLDivElement | null>(null)
  const searchSlotRef = useCallback((node: HTMLDivElement | null) => setSearchSlot(node), [])
  const [activeKeys, setActiveKeys] = useState<string[]>(['local', 'inherited'])
  const [savingTools, setSavingTools] = useState(false)
  // 配置一旦变化，旧探测结果就不再可信：用本地 overlay 把该 serverKey 置回“未探测”。
  const [staleProbes, setStaleProbes] = useState<Record<string, boolean>>({})
  const returnFocusRef = useRef<HTMLElement | null>(null)
  const sequence = useRef(0)
  const probeEpoch = useRef<Record<string, number>>({})
  const scopeRef = useRef(scopeSignature(scope))
  scopeRef.current = scopeSignature(scope)
  const entriesRef = useRef(entries)
  useEffect(() => {
    entriesRef.current = entries
  }, [entries])
  const untrusted =
    scope.kind === 'workspace' &&
    workspaces.find((workspace) => workspace.id === scope.id)?.trusted !== true

  const nextRequestId = useCallback(() => {
    sequence.current += 1
    return sequence.current
  }, [])

  const markProbeStale = useCallback((targetKey: string | null | undefined) => {
    if (!targetKey) return
    probeEpoch.current[targetKey] = (probeEpoch.current[targetKey] ?? 0) + 1
    setStaleProbes((current) => (current[targetKey] ? current : { ...current, [targetKey]: true }))
  }, [])

  const clearProbeStale = useCallback((targetKey: string) => {
    setStaleProbes((current) => {
      if (!current[targetKey]) return current
      const next = { ...current }
      delete next[targetKey]
      return next
    })
  }, [])

  const displayEntry = useCallback(
    (entry: McpServerEntry): McpServerEntry =>
      staleProbes[entry.serverKey]
        ? {
            ...entry,
            health: 'unknown',
            lastProbeAt: undefined,
            lastError: undefined,
            toolCount: 0,
          }
        : entry,
    [staleProbes],
  )

  const probeFor = useCallback(
    (entry: McpServerEntry) =>
      staleProbes[entry.serverKey] ? undefined : selectProbe(mcp, entry.serverKey),
    [mcp, staleProbes],
  )

  const rememberFocus = () => {
    if (document.activeElement instanceof HTMLElement) {
      returnFocusRef.current = document.activeElement
    }
  }

  const groups = useMemo(
    () => selectMcpGroups(entries, scope, mcp.query),
    [entries, mcp.query, scope],
  )
  const selected = useMemo(
    () => selectMcpServer(entries, mcp.selectedKey),
    [entries, mcp.selectedKey],
  )
  const selectedDisplay = selected ? displayEntry(selected) : null
  const key = selected?.serverKey ?? null
  const probe = selectedDisplay ? probeFor(selectedDisplay) : undefined
  const tools = selectedDisplay ? selectEffectiveTools(mcp, selectedDisplay) : []
  const toolDirty = key ? (mcp.filterDirty[key] ?? false) : false
  const toolQuery = key ? (mcp.toolQueries[key] ?? '') : ''
  const testing = key ? isTesting(mcp, key) : false
  const form = mcp.form

  // 配置集成员只有 name：本层同名定义会覆盖全局，被覆盖的全局记录不能再算作
  // 本层配置集的成员，否则同名 global/workspace 记录会互相串组。
  const usingGroups = useMemo(() => {
    if (!selected) return []
    const matchesName = (group: GroupRecord) =>
      group.items.some((item) => item.kind === 'mcp' && item.name === selected.name)
    if (selected.scope === 'global' && scope.kind === 'workspace') {
      const localKey = serverKey({ scope: 'workspace', wsId: scope.id ?? undefined }, selected.name)
      if (entries.some((entry) => entry.serverKey === localKey)) {
        return allGroups.filter((group) => group.scope.kind === 'global' && matchesName(group))
      }
    }
    return allGroups.filter(matchesName)
  }, [allGroups, entries, scope, selected])

  useEffect(() => {
    if (form) return
    const target = returnFocusRef.current
    if (!target) return
    returnFocusRef.current = null
    target.focus()
  }, [form])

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
    dispatch({ type: 'mcp/formOpened', mode: 'create', key: null })
  }
  const openEdit = (entry: McpServerEntry) => {
    rememberFocus()
    dispatch({ type: 'mcp/formOpened', mode: 'edit', key: entry.serverKey })
  }
  const copyToWorkspace = (entry: McpServerEntry) => {
    rememberFocus()
    dispatch({ type: 'mcp/formOpened', mode: 'create', key: entry.serverKey })
  }

  const formBase = useMemo(
    () => (form && form.key ? selectMcpServer(entries, form.key) : null),
    [entries, form],
  )
  const formScope = useMemo(
    () => (formBase ? (form?.mode === 'edit' ? scopeOf(formBase) : scope) : scope),
    [form?.mode, formBase, scope],
  )
  const existingNames = useMemo(
    () =>
      entries
        .filter(
          (entry) =>
            entry.scope === formScope.kind &&
            (formScope.kind !== 'workspace' || entry.wsId === formScope.id) &&
            entry.serverKey !== formBase?.serverKey,
        )
        .map((entry) => entry.name),
    [entries, formBase, formScope],
  )

  const submitForm = async (values: ServerFormValues) => {
    const result = await queue.run([saveServerCommand(values, formBase ?? null, formScope)])
    const failed = errorOf(result)
    if (failed) {
      toast.error(failed)
      return
    }
    dispatch({ type: 'mcp/formClosed' })
    const savedKey = serverKey(
      { scope: formScope.kind, wsId: formScope.id ?? undefined },
      values.name,
    )
    // mcp.save 可能改了地址、命令、认证或密钥：旧探测结果与健康状态立即失效。
    markProbeStale(savedKey)
    dispatch({ type: 'mcp/selected', key: savedKey })
    detailDrawer.openDrawer()
    if (formBase) {
      toast.success('服务器已更新')
      return
    }
    toast.action('服务器已保存；加入生效配置集后其工具才会放行', '去配置集', () => {
      dispatch({ type: 'ui/tabChanged', tab: 'manage' })
    })
  }

  const test = async (entry: McpServerEntry) => {
    if (entry.enabled === false) {
      toast.warning(issueMessage('W_MCP_DISABLED'))
      return
    }
    const targetKey = entry.serverKey
    const viewSignature = scopeSignature(scope)
    const configEpoch = probeEpoch.current[targetKey] ?? 0
    const configSignature = serverConfigSignature(entry)
    const requestId = nextRequestId()
    dispatch({ type: 'mcp/testingStarted', key: targetKey, requestId })
    const configStillCurrent = () => {
      if ((probeEpoch.current[targetKey] ?? 0) !== configEpoch) return false
      const current = entriesRef.current.find((candidate) => candidate.serverKey === targetKey)
      return Boolean(current && serverConfigSignature(current) === configSignature)
    }
    try {
      const outcome = await host.testConnection(entry)
      if (!configStillCurrent()) {
        dispatch({ type: 'mcp/testDropped', key: targetKey, requestId })
        return
      }
      dispatch({ type: 'mcp/tested', key: targetKey, requestId, outcome })
      clearProbeStale(targetKey)
      if (scopeRef.current !== viewSignature) return
      if (outcome.status === 'connected') toast.success(outcome.toast || '连接成功')
      else
        toast.error(
          issueMessage(
            outcome.code ?? 'E_MCP_INTERNAL',
            outcome.message || outcome.toast || '连接失败',
          ),
        )
    } catch (caught) {
      if (!configStillCurrent()) {
        dispatch({ type: 'mcp/testDropped', key: targetKey, requestId })
        return
      }
      const message = formatHostError(caught)
      dispatch({
        type: 'mcp/tested',
        key: targetKey,
        requestId,
        outcome: {
          status: 'error',
          code: 'E_MCP_INTERNAL',
          toolCount: 0,
          tools: [],
          latencyMs: 0,
          message,
          toast: message,
        },
      })
      clearProbeStale(targetKey)
      if (scopeRef.current === viewSignature) toast.error(message)
    }
  }

  const toggle = async (entry: McpServerEntry) => {
    const result = await queue.run([toggleServerCommand(scopeOf(entry), entry.name)])
    const failed = errorOf(result)
    if (failed) {
      toast.error(failed)
      return
    }
    // 启停会改变服务器的可用性，旧的探测结果不能再代表当前配置。
    markProbeStale(entry.serverKey)
    const wasEnabled = entry.enabled !== false
    toast.undo(wasEnabled ? '已停用服务器' : '已启用服务器', () => {
      void (async () => {
        const undo = await queue.run([toggleServerCommand(scopeOf(entry), entry.name)])
        const undoError = errorOf(undo)
        if (undoError) {
          toast.error('撤销失败：' + undoError)
          return
        }
        markProbeStale(entry.serverKey)
        toast.success('已撤销')
      })()
    })
  }

  const remove = async (entry: McpServerEntry) => {
    const inherited = scope.kind === 'workspace' && entry.scope === 'global'
    const ok = await confirm({
      title: '删除 ' + entry.name + '？',
      content: inherited
        ? '该记录定义在全局作用域；确认后会删除全局定义（含已保存的密钥），当前工作区将不再有该服务器。'
        : entry.envKeys?.length || entry.headerKeys?.length || entry.auth !== 'none'
          ? '本层定义与已保存的密钥都会被删除，此操作不可撤销。'
          : '本层定义会被删除，此操作不可撤销。',
      danger: true,
      okText: '删除',
    })
    if (!ok) return
    const result = await queue.run([deleteServerCommand(scopeOf(entry), entry.name)])
    const failed = errorOf(result)
    if (failed) {
      toast.error(failed)
      return
    }
    markProbeStale(entry.serverKey)
    if (mcp.selectedKey === entry.serverKey) {
      detailDrawer.closeDrawer()
      dispatch({ type: 'mcp/selected', key: null })
      dispatch({ type: 'ui/focusRequested' })
    }
    toast.success('服务器已删除')
  }

  const saveTools = async (entry: McpServerEntry) => {
    const nextTools = selectEffectiveTools(mcp, entry)
    setSavingTools(true)
    try {
      const result = await queue.run([saveToolsCommand(scopeOf(entry), entry.name, nextTools)])
      const failed = errorOf(result)
      if (failed) {
        toast.error(failed)
        return
      }
      dispatch({ type: 'mcp/toolsSaved', key: entry.serverKey })
      toast.success('工具选择已保存')
    } finally {
      setSavingTools(false)
    }
  }

  const focusGroup = (group: GroupRecord) => {
    if (!selected) return
    dispatch({ type: 'groups/selected', id: group.id })
    dispatch({ type: 'groups/focusItem', item: { kind: 'mcp', name: selected.name } })
    dispatch({ type: 'ui/tabChanged', tab: 'manage' })
  }

  const detail = selected ? (
    <McpDetail
      key={selected.serverKey}
      entry={selectedDisplay ?? selected}
      scope={scope}
      tools={tools}
      probe={probe}
      testing={testing}
      toolQuery={toolQuery}
      toolDirty={toolDirty}
      savingTools={savingTools}
      onEdit={() => openEdit(selected)}
      onCopyToWorkspace={() => copyToWorkspace(selected)}
      onToggle={() => void toggle(selected)}
      onDelete={() => void remove(selected)}
      onTest={() => void test(selected)}
      onToolQueryChange={(query) =>
        dispatch({ type: 'mcp/toolQueryChanged', key: selected.serverKey, query })
      }
      onToolsChange={(next) =>
        dispatch({ type: 'mcp/toolDraftChanged', key: selected.serverKey, tools: next })
      }
      onSaveTools={() => void saveTools(selected)}
      groups={usingGroups}
      onFocusGroup={focusGroup}
    />
  ) : (
    <EmptyState
      title="选择一台服务器"
      description="从左侧选择服务器查看配置、最近探测结果与工具白名单。"
    />
  )

  return (
    <div className="csmm-mcp-page" data-narrow={narrow ? 'true' : undefined} ref={ref}>
      <div className="csmm-mcp-toolbar">
        <Typography.Title level={2} className="csmm-visually-hidden">
          MCP 服务器
        </Typography.Title>
        <div className="csmm-toolbar-search" ref={searchSlotRef} />
        <Space>
          <Button icon={<ReloadOutlined />} onClick={() => void reload()}>
            重新加载本页
          </Button>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            disabled={untrusted}
            title={untrusted ? '未受信任的工作区只能查看，不能新建服务器' : undefined}
            onClick={openCreate}
          >
            新建服务器
          </Button>
        </Space>
      </div>

      <section className="csmm-mcp-host" aria-label="DSH 宿主 MCP 服务器">
        <div className="csmm-mcp-host-head">
          <Typography.Text strong>DSH 宿主 MCP</Typography.Text>
          <Typography.Text type="secondary" className="csmm-mcp-host-hint">
            由 DSH 配置或插件注册，自动发现；只读，工具由宿主注入。
          </Typography.Text>
        </div>
        {hostServers.length ? (
          <Space size={[6, 6]} wrap>
            {hostServers.map((server) => (
              <span key={server.name} className="csmm-mcp-host-chip" data-state={server.state}>
                <span className="csmm-mcp-host-name">{server.name}</span>
                {server.source === 'plugin' ? <Tag>插件</Tag> : null}
                {server.configured ? null : <Tag>已移除</Tag>}
                <Tooltip title={server.error}>
                  <Tag color={hostMcpStateColor(server.state)}>
                    {hostMcpStateLabel(server.state)}
                  </Tag>
                </Tooltip>
              </span>
            ))}
          </Space>
        ) : (
          <Typography.Text type="secondary">未发现已配置或注册的 MCP 服务器。</Typography.Text>
        )}
      </section>

      <div className="csmm-mcp-layout">
        <aside className="csmm-mcp-list-pane" aria-label="服务器列表">
          <ResourceListShell
            title="服务器"
            searchTarget={searchSlot}
            groups={groups}
            query={mcp.query}
            onQueryChange={(query) => dispatch({ type: 'mcp/queryChanged', query })}
            activeKey={activeKeys}
            onActiveKeyChange={setActiveKeys}
            loading={loading}
            error={error}
            onRetry={() => void reload()}
            emptyText="没有匹配的服务器"
            emptyAction={
              mcp.query.trim() || untrusted ? undefined : (
                <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
                  添加第一个服务器
                </Button>
              )
            }
            storageKey="csmm.mcp.groups"
            renderItem={(entry) => (
              <McpRow
                entry={displayEntry(entry)}
                scope={scope}
                probe={probeFor(entry)}
                testing={isTesting(mcp, entry.serverKey)}
                selected={entry.serverKey === mcp.selectedKey}
                onSelect={(serverKeyValue) => {
                  dispatch({ type: 'mcp/selected', key: serverKeyValue })
                  detailDrawer.openDrawer()
                }}
                actions={
                  <>
                    <IconButton
                      label="测试连接"
                      icon={<ReloadOutlined />}
                      disabled={entry.enabled === false}
                      hint={
                        entry.enabled === false
                          ? '服务器已停用，启用后才能探测'
                          : '通过宿主真实探测'
                      }
                      loading={isTesting(mcp, entry.serverKey)}
                      onClick={(event) => {
                        event.stopPropagation()
                        void test(entry)
                      }}
                    />
                    <IconButton
                      label="编辑服务器"
                      icon={<EditOutlined />}
                      onClick={(event) => {
                        event.stopPropagation()
                        openEdit(entry)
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
            open={detailDrawer.open && Boolean(selected)}
            title="服务器详情"
            onClose={() => {
              detailDrawer.closeDrawer()
              dispatch({ type: 'mcp/selected', key: null })
            }}
            size={420}
          >
            {detail}
          </PanelDrawer>
        ) : (
          <section className="csmm-mcp-detail-pane" aria-label="服务器详情">
            {detail}
          </section>
        )}
      </div>

      {form ? (
        <ServerFormModal
          key={scopeSignature(scope) + ':' + form.mode + ':' + (form.key ?? 'new')}
          open
          base={formBase ?? null}
          existingNames={existingNames}
          onCancel={() => dispatch({ type: 'mcp/formClosed' })}
          onSubmit={submitForm}
        />
      ) : null}
    </div>
  )
}
