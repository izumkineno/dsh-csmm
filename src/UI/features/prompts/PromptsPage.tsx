import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { PlusOutlined, ReloadOutlined } from '@ant-design/icons'
import { Alert, Button, Select, Space, Typography } from 'antd'
import { formatHostError } from '../../shared/lib/errors'
import { isSameScope } from '../../shared/lib/scope'
import { useCommandQueue } from '../../shared/hooks/useCommandQueue'
import { useConfirm } from '../../shared/hooks/useConfirm'
import { useCopy } from '../../shared/hooks/useCopy'
import { useToast } from '../../shared/hooks/useToast'
import { EmptyState } from '../../shared/ui/EmptyState'
import { PanelDrawer } from '../../shared/ui/PanelDrawer'
import { ResourceListShell } from '../../shared/ui/ResourceListShell'
import { usePanelHost } from '../../app/PanelHostProvider'
import { useDispatch } from '../../app/state/DispatchContext'
import {
  useCatalogSelector,
  usePromptsSelector,
  useSessionSelector,
} from '../../app/state/StateContext'
import {
  selectBootstrapStatus,
  selectCustoms,
  selectGroups,
  selectScope,
  selectSections,
  selectWorkspaces,
} from '../../app/state/selectors'
import {
  defaultCustomTitle,
  buildCustomPrompt,
  updateCustomPrompt,
  type CustomPromptInput,
} from './customPrompt'
import { CustomPromptModal } from './CustomPromptModal'
import { PromptDetail } from './PromptDetail'
import { PromptRow } from './PromptList'
import { deleteCustomCommand, saveCustomCommand, toggleCustomCommand } from './commands'
import {
  firstPromptSelection,
  selectGroupsUsing,
  selectPromptCounts,
  selectPromptDetail,
  selectPromptGroups,
} from './selectors'
import type { PromptFilter, PromptSelection } from './state'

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

const FILTER_LABEL: Record<PromptFilter, string> = {
  all: '全部',
  custom: '自定义',
  section: '提示词段',
  context: '运行上下文',
  tool: '工具定义',
}

interface FormState {
  mode: 'create' | 'edit'
  id: string | null
}

export function PromptsPage() {
  const dispatch = useDispatch()
  const host = usePanelHost()
  const queue = useCommandQueue()
  const confirm = useConfirm()
  const copy = useCopy()
  const toast = useToast()
  const scope = useSessionSelector(selectScope)
  const workspaces = useSessionSelector(selectWorkspaces)
  const live = useSessionSelector((state) => state.livePrompts)
  const sections = useCatalogSelector(selectSections)
  const customs = useCatalogSelector(selectCustoms)
  const groups = useCatalogSelector(selectGroups)
  const query = usePromptsSelector((state) => state.query)
  const filter = usePromptsSelector((state) => state.filter)
  const selected = usePromptsSelector((state) => state.selected)
  const loading = useSessionSelector(selectBootstrapStatus) === 'loading'
  const error = useSessionSelector((state) =>
    state.bootstrap.status === 'error' ? state.bootstrap.error : null,
  )
  const { ref, narrow } = useNarrowPanel()
  const [activeKeys, setActiveKeys] = useState<string[]>(['custom', 'section', 'context', 'tool'])
  const [form, setForm] = useState<FormState | null>(null)
  const returnFocusRef = useRef<HTMLElement | null>(null)
  const listFocusRef = useRef<HTMLElement | null>(null)
  const scopeKey = scope.kind + ':' + (scope.id ?? '')

  const rememberFocus = () => {
    if (document.activeElement instanceof HTMLElement)
      returnFocusRef.current = document.activeElement
  }

  useEffect(() => {
    if (form) return
    const target = returnFocusRef.current
    if (!target) return
    returnFocusRef.current = null
    if (narrow && selected) return
    target.focus()
  }, [form, narrow, selected])

  const promptGroups = useMemo(
    () => selectPromptGroups(customs, sections, live.prompts, scope, query, filter),
    [customs, filter, live.prompts, query, scope, sections],
  )
  const counts = useMemo(
    () => selectPromptCounts(customs, sections, live.prompts, scope),
    [customs, live.prompts, scope, sections],
  )
  const detail = useMemo(
    () => selectPromptDetail(customs, sections, live.prompts, selected),
    [customs, live.prompts, sections, selected],
  )
  const scopedCustoms = useMemo(
    () => customs.filter((entry) => isSameScope(entry.scope, scope)),
    [customs, scope],
  )
  const custom = useMemo(
    () =>
      selected?.kind === 'custom'
        ? (scopedCustoms.find((entry) => entry.id === selected.id) ?? null)
        : null,
    [scopedCustoms, selected],
  )
  const scopedGroups = useMemo(
    () => groups.filter((group) => isSameScope(group.scope, scope)),
    [groups, scope],
  )
  const usingGroups = useMemo(
    () => selectGroupsUsing(scopedGroups, detail?.selection ?? null),
    [detail, scopedGroups],
  )

  const loadLive = useCallback(async () => {
    dispatch({ type: 'prompts/liveLoading' })
    try {
      const prompts = await host.listPrompts()
      dispatch({ type: 'prompts/liveLoaded', prompts })
    } catch (caught) {
      dispatch({ type: 'prompts/liveFailed', error: formatHostError(caught) })
    }
  }, [dispatch, host])

  useEffect(() => {
    void loadLive()
  }, [loadLive, scopeKey])

  const reloadBootstrap = useCallback(async () => {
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

  const refresh = () => {
    void Promise.all([reloadBootstrap(), loadLive()])
  }

  useEffect(() => {
    if (narrow) return
    if (selected && !detail) {
      dispatch({ type: 'prompts/selected', selection: null })
      return
    }
    if (selected) return
    const first = firstPromptSelection(promptGroups)
    if (first) dispatch({ type: 'prompts/selected', selection: first })
  }, [detail, dispatch, narrow, promptGroups, selected])

  const select = (selection: PromptSelection) => {
    if (narrow && document.activeElement instanceof HTMLElement) {
      listFocusRef.current = document.activeElement
    }
    dispatch({ type: 'prompts/selected', selection })
  }

  const closeDetail = () => dispatch({ type: 'prompts/selected', selection: null })

  useEffect(() => {
    if (!narrow || selected) return
    const target = listFocusRef.current
    if (!target) return
    listFocusRef.current = null
    target.focus()
  }, [narrow, selected])

  const openCreate = () => {
    rememberFocus()
    setForm({ mode: 'create', id: null })
  }
  const openEdit = () => {
    if (!custom) return
    rememberFocus()
    setForm({ mode: 'edit', id: custom.id })
  }

  const submitForm = async (input: CustomPromptInput) => {
    if (!form) return
    const base =
      form.mode === 'edit' && form.id ? customs.find((entry) => entry.id === form.id) : null
    const record = base ? updateCustomPrompt(base, input) : buildCustomPrompt(scope, input)
    const result = await queue.run([saveCustomCommand(scope, record)])
    const failed = result.failed[0]?.error
    if (failed) {
      toast.error(failed)
      return
    }
    setForm(null)
    if (!base) dispatch({ type: 'prompts/selected', selection: { kind: 'custom', id: record.id } })
    toast.success(base ? '自定义提示词已更新' : '自定义提示词已保存')
  }

  const remove = async () => {
    if (!custom) return
    const ok = await confirm({
      title: `删除 ${custom.title}？`,
      content: '删除后不可撤销；如只想暂时停用，可以取消并关闭左侧的启用勾选。',
      danger: true,
      okText: '删除',
    })
    if (!ok) return
    const result = await queue.run([deleteCustomCommand(scope, custom.id)])
    const failed = result.failed[0]?.error
    if (failed) {
      toast.error(failed)
      return
    }
    dispatch({ type: 'prompts/selected', selection: null })
    toast.success('自定义提示词已删除')
  }

  const toggle = async (id: string) => {
    const result = await queue.run([toggleCustomCommand(scope, id)])
    const failed = result.failed[0]?.error
    if (failed) toast.error(failed)
  }

  const copyDetail = async () => {
    if (!detail) return
    const ok = await copy(detail.text)
    if (ok) toast.success('已复制全文')
    else toast.error('复制失败，请检查浏览器剪贴板权限')
  }

  const configure = () => {
    if (!detail || detail.selection.kind === 'custom' || detail.selection.kind === 'context') return
    dispatch({
      type: 'groups/focusItem',
      item: { kind: detail.selection.kind, name: detail.selection.name },
    })
    dispatch({ type: 'ui/tabChanged', tab: 'manage' })
  }

  const emptyText = query.trim() || filter !== 'all' ? '没有匹配的提示词' : '当前作用域还没有提示词'

  const detailView = detail ? (
    <PromptDetail
      detail={detail}
      custom={custom}
      groups={usingGroups}
      onCopy={() => void copyDetail()}
      onEdit={openEdit}
      onDelete={() => void remove()}
      onConfigure={configure}
    />
  ) : selected ? (
    <EmptyState
      title="该条目已不存在"
      description="它可能已被删除或换了作用域；请从左侧重新选择。"
    />
  ) : (
    <EmptyState
      title="选择一条提示词"
      description="从左侧选择提示词段、运行上下文、工具或自定义提示词。"
    />
  )

  return (
    <div className="csmm-prompts-page" ref={ref}>
      <div className="csmm-prompts-toolbar">
        <div>
          <Typography.Title level={4} className="csmm-prompts-heading">
            提示词
          </Typography.Title>
          <Typography.Text type="secondary">
            查看 {scope.kind === 'global' ? '全局' : '当前工作区'}{' '}
            的提示词段、运行上下文、工具定义与自定义提示词。
          </Typography.Text>
        </div>
        <Space wrap>
          <Select<PromptFilter>
            aria-label="按类型筛选"
            value={filter}
            onChange={(value) => dispatch({ type: 'prompts/filterChanged', filter: value })}
            options={(Object.keys(FILTER_LABEL) as PromptFilter[]).map((key) => ({
              value: key,
              label: `${FILTER_LABEL[key]} (${counts[key]})`,
            }))}
            style={{ minWidth: 132 }}
          />
          <Button icon={<ReloadOutlined />} onClick={refresh}>
            刷新宿主
          </Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
            新建自定义
          </Button>
        </Space>
      </div>

      {live.status === 'error' ? (
        <Alert
          type="warning"
          showIcon
          title="运行上下文读取失败"
          description={live.error ?? '宿主没有返回运行上下文；自有条目仍可查看。'}
          action={
            <Button size="small" onClick={() => void loadLive()}>
              重试
            </Button>
          }
        />
      ) : null}

      <div className="csmm-prompts-layout">
        <aside className="csmm-prompts-list-pane" aria-label="提示词列表">
          <ResourceListShell
            title="提示词"
            groups={promptGroups}
            query={query}
            onQueryChange={(value) => dispatch({ type: 'prompts/queryChanged', query: value })}
            activeKey={activeKeys}
            onActiveKeyChange={setActiveKeys}
            loading={loading}
            error={error}
            onRetry={refresh}
            emptyText={emptyText}
            storageKey="csmm.prompts.groups"
            renderItem={(entry) => (
              <PromptRow
                entry={entry}
                selected={
                  selected?.kind === entry.selection.kind &&
                  ('id' in selected && 'id' in entry.selection
                    ? selected.id === entry.selection.id
                    : 'name' in selected && 'name' in entry.selection
                      ? selected.name === entry.selection.name
                      : false)
                }
                onSelect={select}
                onToggleCustom={(id) => void toggle(id)}
              />
            )}
          />
        </aside>

        {narrow ? (
          <PanelDrawer
            open={selected !== null}
            title={detail?.title ?? '提示词详情'}
            onClose={closeDetail}
            size={420}
          >
            {detailView}
          </PanelDrawer>
        ) : (
          <section className="csmm-prompts-detail-pane" aria-label="提示词详情">
            {detailView}
          </section>
        )}
      </div>

      {form ? (
        <CustomPromptModal
          key={form.mode + ':' + (form.id ?? 'new')}
          open
          base={form.id ? (customs.find((entry) => entry.id === form.id) ?? null) : null}
          existing={scopedCustoms}
          initialTitle={defaultCustomTitle(scopedCustoms, scope)}
          onCancel={() => setForm(null)}
          onSubmit={submitForm}
        />
      ) : null}
    </div>
  )
}
