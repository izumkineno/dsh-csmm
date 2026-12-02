import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ReloadOutlined } from '@ant-design/icons'
import { Alert, Button, Select, Space, Typography } from 'antd'
import type { DshSkill } from '../../../shared/types'
import { formatHostError } from '../../shared/lib/errors'
import { isSameScope } from '../../shared/lib/scope'
import { useCommandQueue } from '../../shared/hooks/useCommandQueue'
import { useCopy } from '../../shared/hooks/useCopy'
import { useToast } from '../../shared/hooks/useToast'
import { EmptyState } from '../../shared/ui/EmptyState'
import { PanelDrawer } from '../../shared/ui/PanelDrawer'
import { ResourceListShell } from '../../shared/ui/ResourceListShell'
import { usePanelHost } from '../../app/PanelHostProvider'
import { useDispatch } from '../../app/state/DispatchContext'
import {
  useCatalogSelector,
  useSessionSelector,
  useSkillsSelector,
} from '../../app/state/StateContext'
import {
  selectBootstrapStatus,
  selectDshCatalog,
  selectDshSkills,
  selectGroups,
  selectScope,
  selectSkills,
  selectWorkspaces,
} from '../../app/state/selectors'
import { SkillDetail, skillTitle } from './SkillDetail'
import { SkillRow } from './SkillList'
import { SkillPolicyModal } from './SkillPolicyModal'
import { skillPolicyCommand } from './commands'
import {
  firstSkillSelection,
  isDshShadowed,
  selectDshPolicyActions,
  selectDshSkillRows,
  selectDshSourceOptions,
  selectGroupsUsingSkill,
  selectEffectiveSkillNames,
  selectPluginSkillRows,
  selectSkillCounts,
  selectSkillGroups,
  type DshPolicyAction,
} from './selectors'
import type { SkillFilter, SkillSelection } from './state'

export const DSH_POLICY_NOTE =
  '策略已保存；宿主重注册存活 agent，模型下一轮按新策略；已加载正文不撤回；无需刷新页面。'

const FILTER_LABEL: Record<SkillFilter, string> = {
  all: '全部',
  disabled: '已停用',
  override: '本层覆盖',
}

function useNarrowPanel() {
  const ref = useRef<HTMLDivElement>(null)
  const [narrow, setNarrow] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches,
  )

  useEffect(() => {
    const element = ref.current
    if (!element) return
    const update = () => {
      const width = element.getBoundingClientRect().width
      setNarrow(width > 0 ? width < 768 : window.matchMedia('(max-width: 767px)').matches)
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

interface PolicyPrompt {
  skill: DshSkill
  action: DshPolicyAction
}

export function SkillsPage() {
  const dispatch = useDispatch()
  const host = usePanelHost()
  const queue = useCommandQueue()
  const copy = useCopy()
  const toast = useToast()
  const scope = useSessionSelector(selectScope)
  const workspaces = useSessionSelector(selectWorkspaces)
  const activeGroup = useSessionSelector((state) => state.activeGroup)
  const skills = useCatalogSelector(selectSkills)
  const dshSkills = useCatalogSelector(selectDshSkills)
  const dshCatalog = useCatalogSelector(selectDshCatalog)
  const groups = useCatalogSelector(selectGroups)
  const selected = useSkillsSelector((state) => state.selected)
  const query = useSkillsSelector((state) => state.query)
  const filter = useSkillsSelector((state) => state.filter)
  const dshSourceFilter = useSkillsSelector((state) => state.dshSourceFilter)
  const texts = useSkillsSelector((state) => state.texts)
  const dshDoc = useSkillsSelector((state) => state.dshDoc)
  const loading = useSessionSelector(selectBootstrapStatus) === 'loading'
  const error = useSessionSelector((state) =>
    state.bootstrap.status === 'error' ? state.bootstrap.error : null,
  )
  const { ref, narrow } = useNarrowPanel()
  const [activeKeys, setActiveKeys] = useState<string[] | null>(null)
  const [policy, setPolicy] = useState<PolicyPrompt | null>(null)
  const [policyPending, setPolicyPending] = useState(false)
  const [policyError, setPolicyError] = useState<string | null>(null)
  const returnFocusRef = useRef<HTMLElement | null>(null)
  const listFocusRef = useRef<HTMLElement | null>(null)
  const loadEpoch = useRef(0)
  const scopeKey = scope.kind + ':' + (scope.id ?? '')

  const pluginRows = useMemo(
    () => selectPluginSkillRows(skills, dshSkills, filter, query),
    [dshSkills, filter, query, skills],
  )
  const effectiveSkills = useMemo(
    () => selectEffectiveSkillNames(activeGroup, groups, scope, workspaces),
    [activeGroup, groups, scope, workspaces],
  )
  const dshRows = useMemo(
    () =>
      selectDshSkillRows(dshSkills, skills, scope, filter, dshSourceFilter, query, effectiveSkills),
    [dshSkills, effectiveSkills, filter, query, scope, skills, dshSourceFilter],
  )
  const listGroups = useMemo(
    () => selectSkillGroups(pluginRows, dshSkills, dshRows),
    [dshRows, dshSkills, pluginRows],
  )
  const counts = useMemo(() => selectSkillCounts(pluginRows, dshRows), [dshRows, pluginRows])
  const sourceOptions = useMemo(
    () => selectDshSourceOptions(dshSkills).map((source) => ({ value: source, label: source })),
    [dshSkills],
  )
  const defaultActiveKeys = useMemo(() => listGroups.map((group) => group.key), [listGroups])

  const plugin = useMemo(
    () =>
      selected?.kind === 'plugin'
        ? (skills.find((skill) => skill.name === selected.name) ?? null)
        : null,
    [selected, skills],
  )
  const dsh = useMemo(
    () =>
      selected?.kind === 'dsh'
        ? (dshSkills.find((skill) => skill.name === selected.name) ?? null)
        : null,
    [dshSkills, selected],
  )
  const scopedGroups = useMemo(
    () => groups.filter((group) => isSameScope(group.scope, scope)),
    [groups, scope],
  )
  const usingGroups = useMemo(
    () => (plugin ? selectGroupsUsingSkill(scopedGroups, plugin.name) : []),
    [plugin, scopedGroups],
  )
  const policyActions = useMemo(() => (dsh ? selectDshPolicyActions(dsh, scope) : []), [dsh, scope])
  const shadowed = useMemo(
    () => (dsh ? isDshShadowed(dsh, skills, effectiveSkills) : false),
    [dsh, effectiveSkills, skills],
  )
  const pluginText = selected?.kind === 'plugin' ? (texts[selected.name] ?? null) : null

  const loadDsh = useCallback(async () => {
    const epoch = loadEpoch.current
    dispatch({ type: 'skills/dshLoading' })
    try {
      const result = await host.listDshSkills(scope)
      if (loadEpoch.current !== epoch) return
      dispatch({ type: 'skills/dshLoaded', result })
    } catch (caught) {
      if (loadEpoch.current !== epoch) return
      dispatch({ type: 'skills/dshFailed', error: formatHostError(caught) })
    }
  }, [dispatch, host, scope])

  const reloadBootstrap = useCallback(async () => {
    const epoch = loadEpoch.current
    dispatch({ type: 'bootstrap/loading' })
    try {
      const root =
        scope.kind === 'workspace'
          ? workspaces.find((workspace) => workspace.id === scope.id)?.path
          : undefined
      await host.load(scope, root)
      const snapshot = await host.snapshot()
      if (loadEpoch.current !== epoch) return
      dispatch({ type: 'bootstrap/loaded', snapshot, scope })
    } catch (caught) {
      if (loadEpoch.current !== epoch) return
      dispatch({ type: 'bootstrap/failed', error: formatHostError(caught) })
    }
  }, [dispatch, host, scope, workspaces])

  useEffect(() => {
    loadEpoch.current += 1
  }, [scopeKey])

  useEffect(() => {
    void loadDsh()
  }, [loadDsh, scopeKey])

  const loadPluginText = useCallback(
    async (name: string) => {
      const epoch = loadEpoch.current
      dispatch({ type: 'skills/textLoading', name })
      try {
        const result = await host.getSkillTexts([name], scope)
        if (loadEpoch.current !== epoch) return
        const text = result.texts[name]
        if (typeof text !== 'string') {
          dispatch({ type: 'skills/textFailed', name, error: '宿主没有返回该技能的正文' })
          return
        }
        dispatch({ type: 'skills/textLoaded', name, text })
      } catch (caught) {
        if (loadEpoch.current !== epoch) return
        dispatch({ type: 'skills/textFailed', name, error: formatHostError(caught) })
      }
    },
    [dispatch, host, scope],
  )

  const loadDshDoc = useCallback(
    async (name: string) => {
      const epoch = loadEpoch.current
      dispatch({ type: 'skills/docLoading', name })
      try {
        const result = await host.getDshSkill(name, scope)
        if (loadEpoch.current !== epoch) return
        if (!result.skill) {
          dispatch({
            type: 'skills/docFailed',
            name,
            error: result.errors[0] ?? '宿主没有返回该技能的正文',
          })
          return
        }
        dispatch({ type: 'skills/docLoaded', detail: result.skill })
      } catch (caught) {
        if (loadEpoch.current !== epoch) return
        dispatch({ type: 'skills/docFailed', name, error: formatHostError(caught) })
      }
    },
    [dispatch, host, scope],
  )

  useEffect(() => {
    if (!selected || selected.kind !== 'plugin') return
    const entry = texts[selected.name]
    if (entry && entry.status !== 'idle') return
    void loadPluginText(selected.name)
  }, [loadPluginText, selected, texts])

  useEffect(() => {
    if (!selected || selected.kind !== 'dsh') return
    if (dshDoc.name === selected.name && dshDoc.status !== 'idle') return
    void loadDshDoc(selected.name)
  }, [dshDoc.name, dshDoc.status, loadDshDoc, selected])

  useEffect(() => {
    if (narrow || selected) return
    const first = firstSkillSelection(listGroups)
    if (first) dispatch({ type: 'skills/selected', selection: first })
  }, [dispatch, listGroups, narrow, selected])

  useEffect(() => {
    if (!narrow || selected) return
    const target = listFocusRef.current
    if (!target) return
    listFocusRef.current = null
    target.focus()
  }, [narrow, selected])

  useEffect(() => {
    if (policy) return
    const target = returnFocusRef.current
    if (!target) return
    returnFocusRef.current = null
    target.focus()
  }, [policy])

  const select = (selection: SkillSelection) => {
    if (narrow && document.activeElement instanceof HTMLElement) {
      listFocusRef.current = document.activeElement
    }
    dispatch({ type: 'skills/selected', selection })
  }

  const closeDetail = () => dispatch({ type: 'skills/selected', selection: null })

  const refresh = async () => {
    await reloadBootstrap()
    await loadDsh()
  }

  const copyPath = async (path: string) => {
    const ok = await copy(path)
    if (ok) toast.success('已复制技能路径')
    else toast.error('复制失败，请检查浏览器剪贴板权限')
  }

  const openPolicy = (skill: DshSkill, action: DshPolicyAction) => {
    if (document.activeElement instanceof HTMLElement)
      returnFocusRef.current = document.activeElement
    setPolicyError(null)
    setPolicy({ skill, action })
  }

  const submitPolicy = async () => {
    if (!policy) return
    const workspace =
      scope.kind === 'workspace' ? workspaces.find((entry) => entry.id === scope.id) : undefined
    if (scope.kind === 'workspace' && !workspace?.path) {
      setPolicyError('工作区路径不可用，无法保存技能策略')
      return
    }
    setPolicyPending(true)
    setPolicyError(null)
    try {
      const result = await queue.run([
        skillPolicyCommand(
          scope,
          policy.skill.name,
          policy.skill.source,
          policy.action.value,
          workspace?.path,
        ),
      ])
      const failed = result.failed[0]?.error
      if (failed) {
        setPolicyError(failed)
        toast.error(failed)
        return
      }
      setPolicy(null)
      toast.success(DSH_POLICY_NOTE)
      await loadDsh()
    } finally {
      setPolicyPending(false)
    }
  }

  const configure = () => {
    if (!plugin) return
    dispatch({ type: 'groups/focusItem', item: { kind: 'skill', name: plugin.name } })
    dispatch({ type: 'ui/tabChanged', tab: 'manage' })
  }

  const detailView = selected ? (
    <SkillDetail
      selection={selected}
      plugin={plugin}
      dsh={dsh}
      pluginText={pluginText}
      doc={dshDoc}
      shadows={dshCatalog.shadows}
      catalogStatus={dshCatalog.status}
      groups={usingGroups}
      scopeKind={scope.kind}
      shadowed={shadowed}
      policyActions={policyActions}
      onRetryText={() => {
        if (selected.kind === 'plugin') void loadPluginText(selected.name)
      }}
      onRetryDoc={() => {
        if (selected.kind === 'dsh') void loadDshDoc(selected.name)
      }}
      onConfigure={configure}
      onCopyPath={(path) => void copyPath(path)}
      onPolicy={(action) => {
        if (dsh) openPolicy(dsh, action)
      }}
    />
  ) : (
    <EmptyState title="选择一个技能" description="从左侧查看插件技能、DSH 技能与作用域策略。" />
  )

  const emptyText =
    query.trim() || filter !== 'all' || dshSourceFilter !== 'all'
      ? '没有匹配的技能'
      : '当前作用域还没有技能'

  return (
    <div className="csmm-skills-page" ref={ref}>
      <div className="csmm-skills-toolbar">
        <div>
          <Typography.Title level={4} className="csmm-skills-heading">
            技能
          </Typography.Title>
          <Typography.Text type="secondary">
            查看 {scope.kind === 'global' ? '全局' : '当前工作区'} 的插件技能、DSH 技能与运行策略。
          </Typography.Text>
        </div>
        <Space wrap>
          <Typography.Text type="secondary">
            插件 {counts.plugin} · DSH {counts.dsh}
          </Typography.Text>
          <Select<SkillFilter>
            aria-label="按状态筛选技能"
            value={filter}
            onChange={(value) => dispatch({ type: 'skills/filterChanged', filter: value })}
            options={(Object.keys(FILTER_LABEL) as SkillFilter[]).map((key) => ({
              value: key,
              label: FILTER_LABEL[key],
            }))}
            style={{ minWidth: 110 }}
          />
          <Select
            aria-label="按 DSH 来源筛选"
            value={dshSourceFilter}
            onChange={(value) => dispatch({ type: 'skills/dshSourceChanged', source: value })}
            options={[{ value: 'all', label: '全部 DSH 来源' }, ...sourceOptions]}
            disabled={dshSkills.length === 0}
            style={{ minWidth: 168 }}
          />
          <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void refresh()}>
            刷新
          </Button>
        </Space>
      </div>

      {dshCatalog.status === 'error' ? (
        <Alert
          type="warning"
          showIcon
          title="DSH 技能目录读取失败"
          description={dshCatalog.error ?? '宿主没有返回技能目录；插件技能仍可查看。'}
          action={
            <Button size="small" onClick={() => void loadDsh()}>
              重试
            </Button>
          }
        />
      ) : null}
      {dshCatalog.restricted ? (
        <Alert
          type="info"
          showIcon
          title="DSH 技能目录受限"
          description="宿主只返回了部分技能；未返回的项不会出现在列表中。"
        />
      ) : null}

      <div className="csmm-skills-layout">
        <aside className="csmm-skills-list-pane" aria-label="技能列表">
          <ResourceListShell
            title="技能"
            groups={listGroups}
            query={query}
            onQueryChange={(value) => dispatch({ type: 'skills/queryChanged', query: value })}
            activeKey={activeKeys ?? defaultActiveKeys}
            onActiveKeyChange={setActiveKeys}
            loading={loading}
            error={error}
            onRetry={() => void refresh()}
            emptyText={emptyText}
            storageKey="csmm.skills.groups"
            renderItem={(row) => (
              <SkillRow
                row={row}
                selected={
                  selected?.kind === row.selection.kind && selected.name === row.selection.name
                }
                onSelect={select}
              />
            )}
          />
        </aside>

        {narrow ? (
          <PanelDrawer
            open={selected !== null}
            title={selected ? skillTitle(selected, plugin, dsh) : '技能详情'}
            onClose={closeDetail}
            size={440}
          >
            {detailView}
          </PanelDrawer>
        ) : (
          <section className="csmm-skills-detail-pane" aria-label="技能详情">
            {detailView}
          </section>
        )}
      </div>

      {policy ? (
        <SkillPolicyModal
          skill={policy.skill}
          action={policy.action}
          scopeKind={scope.kind}
          pending={policyPending}
          error={policyError}
          onCancel={() => {
            if (!policyPending) setPolicy(null)
          }}
          onConfirm={() => void submitPolicy()}
        />
      ) : null}
    </div>
  )
}
