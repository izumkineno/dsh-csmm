/** 配置集页：列表、编辑器、窄宽抽屉与存储锁入口。 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Alert, Button, Empty, Select, Space, Typography } from 'antd'
import type { GroupRecord } from '../../../shared/types'
import { activationImpact } from '../../../shared/group'
import { formatHostError, issueMessage } from '../../shared/lib/errors'
import { isSameScope, scopeKey as scopeId } from '../../shared/lib/scope'
import { useNarrowDrawer } from '../../shared/hooks/useNarrowDrawer'
import { useNarrowPanel } from '../../shared/hooks/useNarrowPanel'
import { useCommandQueue } from '../../shared/hooks/useCommandQueue'
import { useConfirm } from '../../shared/hooks/useConfirm'
import { useCopy } from '../../shared/hooks/useCopy'
import { useToast } from '../../shared/hooks/useToast'
import { PreviewDrawer } from '../../app/PreviewDrawer'
import { PanelDrawer } from '../../shared/ui/PanelDrawer'
import { ResourceListShell } from '../../shared/ui/ResourceListShell'
import { usePanelHost } from '../../app/PanelHostProvider'
import { useDirtyKeys } from '../../app/DirtyState'
import { useDispatch } from '../../app/state/DispatchContext'
import {
  useCatalog,
  useCatalogSelector,
  useGroups,
  useSession,
  useSessionSelector,
} from '../../app/state/StateContext'
import {
  selectBootstrapStatus,
  selectDshSkills,
  selectGroups,
  selectScope,
  selectSections,
  selectServers,
  selectSkills,
  selectWorkspaces,
} from '../../app/state/selectors'
import { PreviewPanel } from '../preview/PreviewPanel'
import { buildEffectiveText, selectPreviewModel } from '../preview/selectors'
import { GroupEditor } from './GroupEditor'
import { GroupRow } from './GroupList'
import { StoreLocksModal } from './StoreLocksModal'
import {
  groupActivateCommand,
  groupInheritCommand,
  groupNoneCommand,
  groupSaveCommand,
} from './commands'
import {
  activeGroupValue,
  buildGroupResources,
  countGroupItems,
  formatGroupCounts,
  groupScopeIsCurrent,
  groupStatusLabel,
  uniqueGroupName,
} from './selectors'
import type { GroupLane } from './state'

const LANE_BY_KIND: Record<string, GroupLane> = {
  section: 'section',
  tool: 'tool',
  mcp: 'mcp',
  skill: 'skill',
}

export function GroupsPage() {
  const dispatch = useDispatch()
  const host = usePanelHost()
  const queue = useCommandQueue()
  const toast = useToast()
  const confirm = useConfirm()
  const session = useSession()
  const catalog = useCatalog()
  const groupsState = useGroups()
  const copy = useCopy()
  const scope = useSessionSelector(selectScope)
  const workspaces = useSessionSelector(selectWorkspaces)
  const live = useSessionSelector((state) => state.livePrompts)
  const bootstrapStatus = useSessionSelector(selectBootstrapStatus)
  const bootstrapError = useSessionSelector((state) =>
    state.bootstrap.status === 'error' ? state.bootstrap.error : null,
  )
  const sections = useCatalogSelector(selectSections)
  const servers = useCatalogSelector(selectServers)
  const skills = useCatalogSelector(selectSkills)
  const dshSkills = useCatalogSelector(selectDshSkills)
  const catalogGroups = useCatalogSelector(selectGroups)
  const dshCatalog = useCatalogSelector((state) => state.dshCatalog)
  const dshStatusRef = useRef(dshCatalog.status)
  useEffect(() => {
    dshStatusRef.current = dshCatalog.status
  }, [dshCatalog.status])
  const { ref, narrow } = useNarrowPanel()
  const detailDrawer = useNarrowDrawer(narrow)
  const { openDrawer: openDetailDrawer } = detailDrawer
  const [searchSlot, setSearchSlot] = useState<HTMLDivElement | null>(null)
  const searchSlotRef = useCallback((node: HTMLDivElement | null) => setSearchSlot(node), [])
  const [activeKeys, setActiveKeys] = useState<string[]>(['groups'])
  const [locksOpen, setLocksOpen] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewCopying, setPreviewCopying] = useState(false)
  const currentScopeKey = scopeId(scope)
  const workspace = workspaces.find((entry) => entry.id === scope.id)
  const workspacePath = workspace?.path
  const untrusted = scope.kind === 'workspace' && workspace?.trusted !== true
  const dirtyKeys = useDirtyKeys()
  const liveEpoch = useRef(0)
  const dshEpoch = useRef(0)
  const initialisedRef = useRef<string | null>(null)
  const lastOpenedRef = useRef<string | null>(null)
  const drawerWasOpen = useRef(false)
  const wasNarrow = useRef(narrow)

  const loadLive = useCallback(async () => {
    const epoch = ++liveEpoch.current
    dispatch({ type: 'prompts/liveLoading' })
    try {
      const prompts = await host.listPrompts()
      if (epoch !== liveEpoch.current) return
      dispatch({ type: 'prompts/liveLoaded', prompts })
    } catch (failure) {
      if (epoch !== liveEpoch.current) return
      dispatch({ type: 'prompts/liveFailed', error: formatHostError(failure) })
    }
  }, [dispatch, host])

  const loadDsh = useCallback(async () => {
    const epoch = ++dshEpoch.current
    dispatch({ type: 'skills/dshLoading' })
    try {
      const result = await host.listDshSkills(scope)
      if (epoch !== dshEpoch.current) return
      dispatch({ type: 'skills/dshLoaded', result })
    } catch (failure) {
      if (epoch !== dshEpoch.current) return
      dispatch({ type: 'skills/dshFailed', error: formatHostError(failure) })
    }
  }, [dispatch, host, scope])

  useEffect(() => {
    void loadLive()
    if (dshStatusRef.current === 'ready' || dshStatusRef.current === 'loading') return
    void loadDsh()
  }, [currentScopeKey, loadLive, loadDsh])

  const reloadBootstrap = useCallback(async () => {
    dispatch({ type: 'bootstrap/loading' })
    try {
      await host.load(scope, workspacePath)
      const snapshot = await host.snapshot()
      dispatch({ type: 'bootstrap/loaded', snapshot, scope })
    } catch (failure) {
      dispatch({ type: 'bootstrap/failed', error: formatHostError(failure) })
    }
  }, [dispatch, host, scope, workspacePath])

  const resources = useMemo(
    () => buildGroupResources(sections, live.prompts, servers, skills, dshSkills),
    [sections, live.prompts, servers, skills, dshSkills],
  )

  const activeId = session.activeGroup[currentScopeKey]
  const activeValue = activeGroupValue(session.activeGroup, scope)
  const activeGroup = catalogGroups.find((group) => group.id === activeId)
  const activeNote =
    activeId === undefined
      ? scope.kind === 'workspace'
        ? '继承上层配置集'
        : '无生效配置集'
      : activeId === ''
        ? '本层不使用配置集'
        : activeGroup
          ? '生效中：' + activeGroup.name
          : '未找到生效配置集'

  const rows = useMemo(
    () =>
      catalogGroups.map((group) => {
        const counts = countGroupItems(group.items, resources)
        return {
          group,
          counts,
          summary: formatGroupCounts(counts),
          status: groupStatusLabel(group, activeId, scope),
          selected: group.id === groupsState.selectedId,
          active: activeId === group.id,
          inherited: !groupScopeIsCurrent(group, scope),
        }
      }),
    [activeId, catalogGroups, groupsState.selectedId, resources, scope],
  )

  const selectedGroup = catalogGroups.find((group) => group.id === groupsState.selectedId) ?? null
  const previewModel = useMemo(() => {
    const override = selectedGroup
      ? {
          group: selectedGroup,
          items: groupsState.drafts[selectedGroup.id] ?? selectedGroup.items,
        }
      : undefined
    return selectPreviewModel(session, catalog, override)
  }, [catalog, groupsState.drafts, selectedGroup, session])

  const copyPreview = async () => {
    setPreviewCopying(true)
    try {
      const names = previewModel.skills
        .filter((row) => !row.disabled && !row.missing)
        .map((row) => row.name)
      let texts: Record<string, string> = {}
      if (names.length) {
        const result = await host.getSkillTexts(names, scope)
        if (
          result.missing.length > 0 ||
          names.some((name) => typeof result.texts[name] !== 'string')
        ) {
          toast.warning(issueMessage('W_COPY', '复制已中止：部分技能正文未加载'))
          return
        }
        texts = result.texts
      }
      const text = buildEffectiveText(previewModel, texts)
      if (text === null) {
        toast.warning(issueMessage('W_COPY', '复制已中止：部分技能正文未加载'))
        return
      }
      if (!text.trim()) {
        toast.warning(issueMessage('W_COPY', '没有可复制的生效内容'))
        return
      }
      const copied = await copy(text)
      if (copied) toast.success('已复制生效内容')
      else toast.error(issueMessage('E_CLIPBOARD'))
    } catch (failure) {
      toast.error('复制生效内容失败：' + formatHostError(failure))
    } finally {
      setPreviewCopying(false)
    }
  }

  useEffect(() => {
    if (catalogGroups.length === 0) return
    if (narrow) return
    if (initialisedRef.current === currentScopeKey) return
    initialisedRef.current = currentScopeKey
    if (groupsState.selectedId) return
    const active = catalogGroups.find((group) => group.id === activeId)
    const next = active ?? catalogGroups[0]
    if (next) dispatch({ type: 'groups/selected', id: next.id })
  }, [activeId, catalogGroups, currentScopeKey, dispatch, groupsState.selectedId, narrow])

  useEffect(() => {
    if (!groupsState.selectedId) return
    if (catalogGroups.some((group) => group.id === groupsState.selectedId)) return
    dispatch({ type: 'groups/selected', id: null })
  }, [catalogGroups, dispatch, groupsState.selectedId])

  useEffect(() => {
    const focus = groupsState.focusItem
    if (!focus) return
    const target = catalogGroups.find((group) =>
      group.items.some((item) => item.kind === focus.kind && item.name === focus.name),
    )
    if (target) {
      dispatch({ type: 'groups/selected', id: target.id })
      dispatch({ type: 'groups/laneChanged', lane: LANE_BY_KIND[focus.kind] ?? 'all' })
      dispatch({ type: 'groups/queryChanged', query: focus.name })
    } else {
      const fallback =
        activeGroup ?? catalogGroups.find((group) => groupScopeIsCurrent(group, scope))
      if (fallback) {
        dispatch({ type: 'groups/selected', id: fallback.id })
        dispatch({ type: 'groups/laneChanged', lane: LANE_BY_KIND[focus.kind] ?? 'all' })
        dispatch({ type: 'groups/queryChanged', query: focus.name })
        toast.info(
          '“' +
            focus.name +
            '”尚未加入任何配置集；已打开“' +
            fallback.name +
            '”，在对应分区勾选后点保存。',
        )
      } else {
        toast.info('当前作用域还没有配置集；先新建配置集，再勾选“' + focus.name + '”。')
      }
    }
    dispatch({ type: 'groups/focusItem', item: null })
  }, [activeGroup, catalogGroups, dispatch, groupsState.focusItem, scope, toast])

  useEffect(() => {
    const becameNarrow = narrow && !wasNarrow.current
    wasNarrow.current = narrow
    if (narrow && selectedGroup) {
      drawerWasOpen.current = true
      // 宽变窄时详情面板被移除；把已有选中项放进抽屉，避免整页只剩列表。
      if (becameNarrow) openDetailDrawer()
      return
    }
    if (!selectedGroup && drawerWasOpen.current) {
      drawerWasOpen.current = false
      const id = lastOpenedRef.current
      const timer = window.setTimeout(() => {
        const selector = id
          ? '[data-group-id="' + id + '"] .csmm-entity-row-main'
          : '.csmm-groups-list-pane .csmm-entity-row-main'
        document.querySelector<HTMLElement>(selector)?.focus()
      }, 0)
      return () => window.clearTimeout(timer)
    }
  }, [narrow, openDetailDrawer, selectedGroup])

  const discardCurrentDraft = useCallback(async () => {
    const id = groupsState.selectedId
    if (!id || !dirtyKeys.has('group-editor:' + id)) return true
    const ok = await confirm({
      title: '放弃未保存的修改？',
      content: '切换后当前配置集的成员与策略草稿会被丢弃。',
      okText: '放弃并继续',
      cancelText: '继续编辑',
      danger: true,
    })
    if (!ok) return false
    dispatch({ type: 'groups/draftCleared', id })
    return true
  }, [confirm, dirtyKeys, dispatch, groupsState.selectedId])

  const createGroup = async () => {
    if (untrusted) return
    if (!(await discardCurrentDraft())) return
    const name = uniqueGroupName(catalogGroups, scope)
    const group: GroupRecord = {
      id: 'g' + Date.now(),
      name,
      scope: { ...scope },
      enabled: true,
      items: [],
    }
    const result = await queue.run([groupSaveCommand(scope, group, name, [])], {
      continueOnError: false,
    })
    if (result.failed.length > 0) {
      toast.error('创建配置集失败：' + result.failed[0].error)
      return
    }
    dispatch({ type: 'groups/selected', id: group.id })
    detailDrawer.openDrawer()
    toast.info('已创建配置集（尚未生效，可编辑后设为生效）')
  }

  const changeActive = async (value: string) => {
    let command
    let content: ReactNode
    if (value === '__inherit') {
      command = groupInheritCommand(scope)
      content = '本层将继承上层配置集；若上层也没有生效配置集，则不按配置集过滤。'
    } else if (value === '__none') {
      command = groupNoneCommand(scope)
      content = '本层将不使用配置集，所有提示词段与工具不再按组过滤。'
    } else {
      const group = catalogGroups.find((entry) => entry.id === value)
      if (!group) return
      command = groupActivateCommand(scope, group, group.name, group.items)
      const impact = activationImpact({ items: group.items })
      content = (
        <Space orientation="vertical" size={4} style={{ display: 'flex' }}>
          <span>
            把「{group.name}
            」设为生效后，当前作用域的提示词段与工具会按它过滤；运行上下文与插件自身提示词始终保留。
          </span>
          <span>
            提示词段：{impact.sections} 个；工具：{impact.tools} 个
            {impact.noTools ? '（会拒绝所有工具）' : ''}
          </span>
          {impact.emptyGroup ? (
            <span>该配置集没有成员，设为生效后所有提示词段与工具都会被拒绝。</span>
          ) : null}
          {!impact.emptyGroup && impact.noSections ? (
            <span>该配置集没有提示词段；系统提示词将为空。</span>
          ) : null}
          {!impact.emptyGroup && impact.noTools ? (
            <span>该配置集没有工具；设为生效后所有工具都会被拒绝。</span>
          ) : null}
          <span>
            生效时机：提示词在下一轮注入；工具白名单只影响之后新建的 agent；DSH
            技能策略会由宿主即时重注册。
          </span>
        </Space>
      )
    }
    const confirmed = await confirm({
      title: '切换生效配置集？',
      content,
      okText: '切换生效',
    })
    if (!confirmed) return
    const result = await queue.run([command], { continueOnError: false })
    if (result.failed.length > 0) {
      toast.error('切换生效配置集失败：' + result.failed[0].error)
      return
    }
    toast.success('已切换生效配置集')
  }

  const closeDetail = async () => {
    if (!(await discardCurrentDraft())) return
    lastOpenedRef.current = groupsState.selectedId
    detailDrawer.closeDrawer()
    dispatch({ type: 'groups/selected', id: null })
  }

  const selectGroup = async (id: string) => {
    if (id === groupsState.selectedId) return
    if (!(await discardCurrentDraft())) return
    lastOpenedRef.current = id
    dispatch({ type: 'groups/selected', id })
    detailDrawer.openDrawer()
  }

  const activeOptions = [
    ...(scope.kind === 'workspace' ? [{ value: '__inherit', label: '继承上层' }] : []),
    { value: '__none', label: '不使用配置集' },
    ...catalogGroups
      .filter((group) => isSameScope(group.scope, scope))
      .map((group) => ({ value: group.id, label: group.name })),
  ]

  return (
    <div className="csmm-groups-page" data-narrow={narrow ? 'true' : undefined} ref={ref}>
      <div className="csmm-groups-toolbar">
        <Typography.Title level={2} className="csmm-visually-hidden">
          配置集
        </Typography.Title>
        <div className="csmm-toolbar-search" ref={searchSlotRef} />
        <Space wrap>
          <Button onClick={() => setPreviewOpen(true)}>预览</Button>
          <Button onClick={() => setLocksOpen(true)}>存储锁</Button>
          <Button onClick={() => void reloadBootstrap()} loading={bootstrapStatus === 'loading'}>
            重新加载本页
          </Button>
          <Button
            type="primary"
            disabled={untrusted}
            title={untrusted ? '未受信任的工作区只能查看，不能创建配置集' : undefined}
            onClick={() => void createGroup()}
          >
            新配置集
          </Button>
        </Space>
      </div>

      {live.status === 'error' ? (
        <Alert
          type="error"
          showIcon
          title="运行上下文读取失败"
          description={live.error ?? undefined}
          action={
            <Button size="small" onClick={() => void loadLive()}>
              重试
            </Button>
          }
        />
      ) : null}
      {dshCatalog.status === 'error' ? (
        <Alert
          type="warning"
          showIcon
          title="DSH 技能目录读取失败"
          description={dshCatalog.error ?? undefined}
          action={
            <Button size="small" onClick={() => void loadDsh()}>
              重试
            </Button>
          }
        />
      ) : null}

      <div className="csmm-groups-layout">
        <div className="csmm-groups-list-pane">
          <div className="csmm-groups-active">
            <Typography.Text strong>当前生效</Typography.Text>
            <Select
              aria-label="选择当前作用域的生效配置集"
              value={activeValue}
              options={activeOptions}
              onChange={(value) => void changeActive(value)}
              style={{ width: '100%' }}
            />
            <Typography.Text type="secondary">{activeNote}</Typography.Text>
          </div>
          <ResourceListShell
            title="配置集列表"
            searchTarget={searchSlot}
            groups={[{ key: 'groups', label: '配置集', items: rows }]}
            query={groupsState.query}
            onQueryChange={(query) => dispatch({ type: 'groups/queryChanged', query })}
            activeKey={activeKeys}
            onActiveKeyChange={setActiveKeys}
            renderItem={(row) => (
              <div data-group-id={row.group.id}>
                <GroupRow row={row} onSelect={(id) => void selectGroup(id)} />
              </div>
            )}
            loading={bootstrapStatus === 'loading'}
            error={bootstrapError}
            onRetry={() => void reloadBootstrap()}
            emptyText={groupsState.query ? '没有匹配的配置集。' : '暂无配置集，先新建一个。'}
            emptyAction={
              groupsState.query || untrusted ? undefined : (
                <Button type="primary" onClick={() => void createGroup()}>
                  新建配置集
                </Button>
              )
            }
            storageKey="csmm-groups-list"
          />
        </div>

        {!narrow ? (
          <div className="csmm-groups-detail-pane">
            {selectedGroup ? (
              <GroupEditor group={selectedGroup} />
            ) : (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="选择一个配置集查看或编辑" />
            )}
          </div>
        ) : null}
      </div>

      <PanelDrawer
        open={detailDrawer.open && Boolean(selectedGroup)}
        title={selectedGroup?.name ?? '配置集'}
        onClose={() => void closeDetail()}
        size={440}
      >
        {selectedGroup ? <GroupEditor group={selectedGroup} /> : null}
      </PanelDrawer>

      <PreviewDrawer
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        size={narrow ? 420 : 640}
      >
        <PreviewPanel
          model={previewModel}
          copying={previewCopying}
          onCopy={() => void copyPreview()}
          loading={bootstrapStatus === 'loading'}
          error={bootstrapError}
          onRetry={() => void reloadBootstrap()}
          onOpenGroups={() => setPreviewOpen(false)}
        />
      </PreviewDrawer>

      <StoreLocksModal open={locksOpen} scope={scope} onClose={() => setLocksOpen(false)} />
    </div>
  )
}
