/** 配置集编辑器：成员草稿、四类资源与保存/生效/删除。 */

import { useCallback, useEffect, useMemo } from 'react'
import { Alert, Button, Checkbox, Input, Segmented, Select, Space, Tag, Typography } from 'antd'
import type {
  CommandInput,
  DshSkill,
  GroupItemKind,
  GroupItemRecord,
  GroupRecord,
} from '../../../shared/types'
import { activationImpact } from '../../../shared/group'
import { issueMessage } from '../../shared/lib/errors'
import { isSameScope, scopeKey, scopeLabel } from '../../shared/lib/scope'
import { useCommandQueue } from '../../shared/hooks/useCommandQueue'
import { useConfirm } from '../../shared/hooks/useConfirm'
import { useToast } from '../../shared/hooks/useToast'
import { useDispatch } from '../../app/state/DispatchContext'
import { useRegisterDirty } from '../../app/DirtyState'
import { useCatalog, useGroups, useSession } from '../../app/state/StateContext'
import {
  buildGroupResources,
  countGroupItems,
  dshSourceLabel,
  filterDshSkills,
  filterGroupOptions,
  groupToolsBySource,
  groupItemsDirty,
  groupStatusLabel,
  laneShows,
  selectPolicyDraftCount,
  selectPolicyState,
  setPolicyDraftState,
  toggleGroupItem,
} from './selectors'
import {
  groupActivateCommand,
  groupDeleteCommand,
  groupSaveCommand,
  skillPolicyCommand,
} from './commands'
import {
  groupDraftItems,
  groupDraftName,
  groupPolicyKey,
  type GroupItemFilter,
  type GroupLane,
} from './state'

const ITEM_FILTER_OPTIONS: Array<{ value: GroupItemFilter; label: string }> = [
  { value: 'all', label: '全部成员' },
  { value: 'selected', label: '已选成员' },
  { value: 'unselected', label: '未选成员' },
]

const LANE_OPTIONS: Array<{ value: GroupLane; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'section', label: '提示词段' },
  { value: 'tool', label: '工具' },
  { value: 'mcp', label: 'MCP' },
  { value: 'skill', label: '技能' },
]

export interface GroupEditorProps {
  group: GroupRecord
  /** 窄宽单栏时传入：在详情顶部渲染「返回列表」。 */
  onBack?: () => void
}

/** 配置集编辑器：成员草稿、四类资源、DSH 策略草稿与保存/生效/删除。 */
export function GroupEditor({ group, onBack }: GroupEditorProps) {
  const dispatch = useDispatch()
  const session = useSession()
  const catalog = useCatalog()
  const groups = useGroups()
  const queue = useCommandQueue()
  const confirm = useConfirm()
  const toast = useToast()

  const scope = session.scope
  const workspace = session.workspaces.find((entry) => entry.id === scope.id)
  const activeGroupId = session.activeGroup[scopeKey(scope)]
  const editable = isSameScope(group.scope, scope)
  const items = groupDraftItems(groups, group.id, group.items)
  const name = groupDraftName(groups, group.id, group.name)
  const policyDrafts = groups.policyDrafts[group.id]
  const policyCount = selectPolicyDraftCount(policyDrafts)
  const dirty = name !== group.name || groupItemsDirty(items, group.items) || policyCount > 0
  useRegisterDirty('group-editor:' + group.id, dirty && editable)
  const status = groupStatusLabel(group, activeGroupId, scope)

  // 工具候选来自 promptList：只有“读取失败”才是不可用。idle/loading 只是还没
  // 读到目录，不代表候选为空，不能据此把“放行 0 个工具”当成用户的选择。
  const livePromptsStatus = session.livePrompts.status
  const livePromptsError = session.livePrompts.error
  const promptsUnavailable = livePromptsStatus === 'error'
  const promptsUnavailableLabel = '读取失败：' + (livePromptsError ?? '未知原因')

  const resources = useMemo(
    () =>
      buildGroupResources(
        catalog.sections,
        session.livePrompts.prompts,
        catalog.servers,
        catalog.skills,
        catalog.dshSkills,
      ),
    [
      catalog.sections,
      catalog.servers,
      catalog.skills,
      catalog.dshSkills,
      session.livePrompts.prompts,
    ],
  )
  const counts = countGroupItems(items, resources)

  const visiblePrompts = useMemo(
    () => filterGroupOptions(resources.prompts, groups.query, groups.itemFilter, items, 'section'),
    [resources.prompts, groups.query, groups.itemFilter, items],
  )
  const visibleTools = useMemo(
    () => filterGroupOptions(resources.tools, groups.query, groups.itemFilter, items, 'tool'),
    [resources.tools, groups.query, groups.itemFilter, items],
  )
  const visibleToolGroups = useMemo(() => groupToolsBySource(visibleTools), [visibleTools])
  const visibleServers = useMemo(
    () => filterGroupOptions(resources.servers, groups.query, groups.itemFilter, items, 'mcp'),
    [resources.servers, groups.query, groups.itemFilter, items],
  )
  const visibleSkills = useMemo(
    () => filterGroupOptions(resources.skills, groups.query, groups.itemFilter, items, 'skill'),
    [resources.skills, groups.query, groups.itemFilter, items],
  )
  const visibleDsh = useMemo(
    () => filterDshSkills(resources.dshSkills, groups.query, groups.itemFilter, policyDrafts),
    [resources.dshSkills, groups.query, groups.itemFilter, policyDrafts],
  )

  const dispatchItems = (next: GroupItemRecord[]) => {
    dispatch({ type: 'groups/draftChanged', id: group.id, items: next })
  }

  const toggleItem = (kind: GroupItemKind, itemName: string, add: boolean) => {
    if (!editable) return
    dispatchItems(toggleGroupItem(items, kind, itemName, add))
  }

  const bulkItems = (kind: GroupItemKind, options: readonly { name: string }[], add: boolean) => {
    if (!editable) return
    let next = items.slice()
    for (const option of options) next = toggleGroupItem(next, kind, option.name, add)
    dispatchItems(next)
  }

  const setPolicy = (skill: DshSkill, state: 'on' | 'off') => {
    if (!editable) return
    const entries = setPolicyDraftState(policyDrafts, skill, state)
    dispatch({ type: 'groups/policyChanged', id: group.id, entries })
  }

  const bulkPolicy = (state: 'on' | 'off') => {
    if (!editable) return
    const skills = visibleDsh.filter((skill) => skill.canDisable)
    const entries = skills.reduce((next, skill) => setPolicyDraftState(next, skill, state), {
      ...(policyDrafts ?? {}),
    })
    dispatch({ type: 'groups/policyChanged', id: group.id, entries })
  }

  const save = useCallback(
    async (activate: boolean) => {
      if (!editable) return
      const targetName = name.trim() || group.name
      const groupChanged = targetName !== group.name || groupItemsDirty(items, group.items)
      const policyEntries = Object.values(policyDrafts ?? {})
      if (!groupChanged && policyEntries.length === 0 && !activate) return
      // 候选不可用时，“0 个工具”可能只是没读到：保存前显式确认，避免把工具
      // 白名单静默清零（存在生效组时，空名单＝拒绝全部工具）。
      const toolCount = items.filter((item) => item.kind === 'tool').length
      if ((groupChanged || activate) && toolCount === 0 && promptsUnavailable) {
        const confirmed = await confirm({
          title: '保存会放行 0 个工具？',
          content: (
            <Space orientation="vertical" size={4} style={{ display: 'flex' }}>
              <span>
                工具候选目录当前不可用（{promptsUnavailableLabel}
                ），无法确认「0 个工具」是真实选择还是没读到。
              </span>
              <span>存在生效配置集时，工具白名单为空即拒绝全部工具。</span>
              <span>继续保存会把该配置集写成放行 0 个工具。</span>
            </Space>
          ),
          okText: '仍然保存（放行 0 个工具）',
        })
        if (!confirmed) return
      }
      if (activate) {
        const impact = activationImpact({ items })
        const content = (
          <Space orientation="vertical" size={4} style={{ display: 'flex' }}>
            <span>
              把「{targetName}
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
        const confirmed = await confirm({
          title: '设为生效？',
          content,
          okText: '仍然设为生效',
        })
        if (!confirmed) return
      }
      const cwd = scope.kind === 'workspace' ? workspace?.path : undefined
      if (policyEntries.length > 0 && scope.kind === 'workspace' && !cwd) {
        toast.error(issueMessage('E_STATE', '工作区路径不可用，无法保存技能策略'))
        return
      }
      const commands: CommandInput[] = []
      if (groupChanged) commands.push(groupSaveCommand(scope, group, targetName, items))
      if (policyEntries.length > 0) {
        for (const entry of policyEntries) commands.push(skillPolicyCommand(scope, entry, cwd))
      }
      if (activate) commands.push(groupActivateCommand(scope, group, targetName, items))
      if (commands.length === 0) return
      const labelOf = (command: CommandInput): string => {
        if (command.type === 'group.save') return '保存配置集'
        if (command.type === 'skill.policy') return '保存技能策略'
        return '设为生效'
      }
      const runBatch = async (batch: CommandInput[]): Promise<void> => {
        if (batch.length === 0) return
        const result = await queue.run(batch, { continueOnError: false })
        if (result.failed.length === 0) {
          dispatch({ type: 'groups/saved', id: group.id })
          toast.success(activate ? '已保存并设为生效' : '已保存配置集')
          return
        }
        const failure = result.failed[0]
        const label = labelOf(failure.command)
        const remaining = batch.slice(failure.index)
        if (result.applied === 0) {
          toast.action(label + '失败：' + failure.error, '重试这一批', () => {
            void runBatch(batch)
          })
          return
        }
        toast.action(
          '已应用 ' +
            result.applied +
            '/' +
            batch.length +
            ' 项；' +
            label +
            '失败：' +
            failure.error +
            '。未完成的修改仍是草稿。',
          '只重试剩余 ' + remaining.length + ' 项',
          () => {
            void runBatch(remaining)
          },
        )
      }
      await runBatch(commands)
    },
    [
      confirm,
      dispatch,
      editable,
      group,
      items,
      name,
      policyDrafts,
      promptsUnavailable,
      promptsUnavailableLabel,
      queue,
      scope,
      toast,
      workspace,
    ],
  )

  const remove = useCallback(async () => {
    if (!editable) return
    const confirmed = await confirm({
      title: '删除配置集「' + group.name + '」？',
      content:
        activeGroupId === group.id
          ? '该配置集正在生效；删除后本层将回到未配置状态。删除后可通过底部提示撤销。'
          : '删除后可通过底部提示撤销。',
      danger: true,
      okText: '确认删除',
    })
    if (!confirmed) return
    const wasActive = activeGroupId === group.id
    const result = await queue.run([groupDeleteCommand(scope, group.id)])
    if (result.failed.length > 0) {
      toast.error('删除配置集失败：' + result.failed[0].error)
      return
    }
    dispatch({ type: 'groups/selected', id: null })
    toast.undo('已删除配置集', () => {
      void (async () => {
        const commands = [groupSaveCommand(scope, group, group.name, group.items)]
        if (wasActive) commands.push(groupActivateCommand(scope, group, group.name, group.items))
        const restored = await queue.run(commands)
        if (restored.failed.length > 0) {
          toast.error('撤销删除失败：' + restored.failed[0].error)
          return
        }
        dispatch({ type: 'groups/selected', id: group.id })
      })()
    })
  }, [activeGroupId, confirm, dispatch, editable, group, queue, scope, toast])

  const revert = () => {
    if (!editable) return
    dispatch({ type: 'groups/draftCleared', id: group.id })
    toast.info('已还原未保存更改')
  }

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.isComposing) return
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 's') return
      // 只让真正的模态弹窗拦截；窄宽侧栏抽屉本身也带 role=dialog，不能一刀切。
      if (document.querySelector('.ant-modal-wrap')) return
      event.preventDefault()
      if (dirty && editable) void save(false)
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [dirty, editable, save])

  return (
    <div className="csmm-groups-detail" aria-label={'配置集详情 ' + group.name}>
      {onBack ? (
        <div className="csmm-groups-back">
          <Button type="link" size="small" onClick={onBack}>
            返回列表
          </Button>
        </div>
      ) : null}
      <div className="csmm-groups-detail-head">
        <div className="csmm-groups-name-field">
          <Typography.Text strong>名称</Typography.Text>
          <Input
            aria-label="配置集名称"
            value={name}
            disabled={!editable}
            onChange={(event) =>
              dispatch({ type: 'groups/nameChanged', id: group.id, name: event.target.value })
            }
          />
        </div>
        <Space size={[6, 4]} wrap>
          <Tag>{scopeLabel(group.scope, session.workspaces)}</Tag>
          <Tag color={activeGroupId === group.id ? 'success' : undefined}>{status}</Tag>
          {!editable ? <Tag>只读</Tag> : null}
          {dirty ? <Tag color="warning">未保存更改</Tag> : null}
        </Space>
      </div>

      <div className="csmm-groups-footer">
        <Space wrap>
          {activeGroupId !== group.id ? (
            <Button type="primary" disabled={!editable} onClick={() => void save(true)}>
              {dirty ? '保存并设为生效' : '设为生效'}
            </Button>
          ) : null}
          {activeGroupId === group.id && dirty ? (
            <Button type="primary" disabled={!editable} onClick={() => void save(true)}>
              保存并立即生效
            </Button>
          ) : null}
          {dirty ? (
            <Button disabled={!editable} onClick={() => void save(false)}>
              保存草稿
            </Button>
          ) : null}
          {dirty ? (
            <Button disabled={!editable} onClick={revert}>
              还原
            </Button>
          ) : null}
          <Button danger disabled={!editable} onClick={() => void remove()}>
            删除配置集
          </Button>
        </Space>
        <Typography.Text type="secondary">{dirty ? '未保存更改' : '已保存'}</Typography.Text>
      </div>

      {!editable ? (
        <Alert
          type="warning"
          showIcon
          title="该配置集定义在其他作用域"
          description="当前作用域只能查看继承来的配置集；切换作用域后才能编辑。"
        />
      ) : null}

      {promptsUnavailable ? (
        <Alert
          type="warning"
          showIcon
          title="工具候选目录不可用"
          description={
            '提示词目录当前不可用（' +
            promptsUnavailableLabel +
            '）。此时无法核对工具候选清单；保存会把“放行 0 个工具”再确认一次，避免白名单被误清零。'
          }
        />
      ) : null}

      {counts.items === 0 ? (
        <Alert
          type="warning"
          showIcon
          title="空组即白名单"
          description={
            activeGroupId === group.id
              ? '该配置集没有成员：保存并立即生效后，所有提示词段与工具都会被拒绝；运行上下文与插件自身提示词始终保留。'
              : '该配置集没有成员：保存并设为生效后，所有提示词段与工具都会被拒绝；运行上下文与插件自身提示词始终保留。'
          }
        />
      ) : null}

      <div className="csmm-groups-filters">
        <Input.Search
          allowClear
          aria-label="搜索配置集成员"
          placeholder="搜索名称、来源"
          value={groups.query}
          onChange={(event) => dispatch({ type: 'groups/queryChanged', query: event.target.value })}
        />
        <Select
          aria-label="成员筛选"
          value={groups.itemFilter}
          options={ITEM_FILTER_OPTIONS}
          onChange={(value) =>
            dispatch({ type: 'groups/itemFilterChanged', filter: value as GroupItemFilter })
          }
        />
        <Segmented
          aria-label="成员类型"
          value={groups.lane}
          options={LANE_OPTIONS}
          onChange={(value) => dispatch({ type: 'groups/laneChanged', lane: value as GroupLane })}
        />
      </div>

      {items.length > 0 ? (
        <div className="csmm-groups-selected" aria-label="已选成员摘要">
          <div className="csmm-groups-selected-head">
            <Typography.Text strong>已选成员</Typography.Text>
            <Typography.Text type="secondary">
              {counts.items} 项 · ≈{counts.tokens} tokens
            </Typography.Text>
          </div>
          <div className="csmm-groups-selected-breakdown" aria-label="已选成员类型统计">
            <span>
              <b>{counts.sections}</b> 提示词段
            </span>
            <span>
              <b>{counts.tools}</b> 工具
            </span>
            <span>
              <b>{counts.mcp}</b> MCP
            </span>
            <span>
              <b>{counts.skills}</b> 技能
            </span>
          </div>
          <Typography.Text type="secondary">
            在下方各分区勾选或取消；把筛选切到“已选成员”可只查看已选项。
          </Typography.Text>
        </div>
      ) : null}

      {laneShows(groups.lane, 'section') ? (
        <section className="csmm-groups-group" aria-label="提示词段">
          <div className="csmm-groups-group-head">
            <Typography.Text strong>提示词段</Typography.Text>
            <Typography.Text type="secondary">
              已选 {counts.sections} / 共 {resources.prompts.length}
            </Typography.Text>
            <Space size={4}>
              <Button
                size="small"
                aria-label="全选提示词段"
                disabled={!editable || visiblePrompts.length === 0}
                onClick={() => bulkItems('section', visiblePrompts, true)}
              >
                全选
              </Button>
              <Button
                size="small"
                aria-label="清空提示词段"
                disabled={!editable || visiblePrompts.length === 0}
                onClick={() => bulkItems('section', visiblePrompts, false)}
              >
                清空
              </Button>
            </Space>
          </div>
          {visiblePrompts.length === 0 ? (
            <Typography.Text type="secondary">
              {resources.prompts.length === 0
                ? '当前作用域没有可用提示词段。'
                : '没有匹配的提示词段。'}
            </Typography.Text>
          ) : (
            visiblePrompts.map((option) => (
              <label key={option.name} className="csmm-groups-option">
                <Checkbox
                  checked={items.some(
                    (item) => item.kind === 'section' && item.name === option.name,
                  )}
                  disabled={!editable}
                  onChange={(event) => toggleItem('section', option.name, event.target.checked)}
                />
                <span className="csmm-groups-option-name">{option.label}</span>
                <Tag>{option.origin === 'dsh' ? 'DSH' : option.source}</Tag>
                <span className="csmm-groups-option-meta">≈{option.tokens} tokens</span>
              </label>
            ))
          )}
        </section>
      ) : null}

      {laneShows(groups.lane, 'tool') ? (
        <section className="csmm-groups-group" aria-label="工具">
          <div className="csmm-groups-group-head">
            <Typography.Text strong>工具</Typography.Text>
            <Typography.Text type="secondary">
              已选 {counts.tools} / 共 {resources.tools.length}
            </Typography.Text>
            <Space size={4}>
              <Button
                size="small"
                aria-label="全选工具"
                disabled={!editable || visibleTools.length === 0}
                onClick={() => bulkItems('tool', visibleTools, true)}
              >
                全选
              </Button>
              <Button
                size="small"
                aria-label="清空工具"
                disabled={!editable || visibleTools.length === 0}
                onClick={() => bulkItems('tool', visibleTools, false)}
              >
                清空
              </Button>
            </Space>
          </div>
          {visibleTools.length === 0 ? (
            <Typography.Text type="secondary">
              {resources.tools.length === 0 ? '宿主未提供工具定义。' : '没有匹配的工具。'}
            </Typography.Text>
          ) : (
            visibleToolGroups.map((group) => (
              <div
                key={group.key}
                className="csmm-groups-source"
                aria-label={'工具来源 ' + group.label}
              >
                <div className="csmm-groups-source-head">
                  <Typography.Text strong>{group.label}</Typography.Text>
                  {group.inferred ? <Tag>推断</Tag> : null}
                  {group.presets.length > 0 ? (
                    <Typography.Text type="secondary">
                      预设：{group.presets.join(' / ')}
                    </Typography.Text>
                  ) : null}
                  <Typography.Text type="secondary">{group.tools.length}</Typography.Text>
                </div>
                {group.tools.map((option) => (
                  <label key={option.name} className="csmm-groups-option">
                    <Checkbox
                      checked={items.some(
                        (item) => item.kind === 'tool' && item.name === option.name,
                      )}
                      disabled={!editable}
                      onChange={(event) => toggleItem('tool', option.name, event.target.checked)}
                    />
                    <span className="csmm-groups-option-name">{option.label}</span>
                    <span className="csmm-groups-option-meta">≈{option.tokens} tokens</span>
                  </label>
                ))}
              </div>
            ))
          )}
          {counts.tools === 0 ? (
            <Alert
              type="warning"
              showIcon
              title="没有勾选工具：保存并生效后，所有工具都会被拒绝。至少勾选一个工具。"
            />
          ) : null}
        </section>
      ) : null}

      {laneShows(groups.lane, 'mcp') ? (
        <section className="csmm-groups-group" aria-label="MCP 服务">
          <div className="csmm-groups-group-head">
            <Typography.Text strong>MCP 服务</Typography.Text>
            <Typography.Text type="secondary">
              已选 {counts.mcp} / 共 {resources.servers.length}
            </Typography.Text>
            <Space size={4}>
              <Button
                size="small"
                aria-label="全选 MCP"
                disabled={!editable || visibleServers.length === 0}
                onClick={() => bulkItems('mcp', visibleServers, true)}
              >
                全选
              </Button>
              <Button
                size="small"
                aria-label="清空 MCP"
                disabled={!editable || visibleServers.length === 0}
                onClick={() => bulkItems('mcp', visibleServers, false)}
              >
                清空
              </Button>
            </Space>
          </div>
          <Typography.Text type="secondary">MCP 的提示词段与工具会成对生效。</Typography.Text>
          {visibleServers.length === 0 ? (
            <Typography.Text type="secondary">
              {resources.servers.length === 0
                ? '当前作用域没有 MCP 服务。'
                : '没有匹配的 MCP 服务。'}
            </Typography.Text>
          ) : (
            visibleServers.map((option) => (
              <label key={option.name} className="csmm-groups-option">
                <Checkbox
                  checked={items.some((item) => item.kind === 'mcp' && item.name === option.name)}
                  disabled={!editable}
                  onChange={(event) => toggleItem('mcp', option.name, event.target.checked)}
                />
                <span className="csmm-groups-option-name">{option.label}</span>
                <span className="csmm-groups-option-meta">≈{option.tokens} tokens</span>
              </label>
            ))
          )}
        </section>
      ) : null}

      {laneShows(groups.lane, 'skill') ? (
        <section className="csmm-groups-group" aria-label="插件技能">
          <div className="csmm-groups-group-head">
            <Typography.Text strong>插件技能</Typography.Text>
            <Typography.Text type="secondary">
              已选 {counts.skills} / 共 {resources.skills.length}
            </Typography.Text>
            <Space size={4}>
              <Button
                size="small"
                aria-label="全选插件技能"
                disabled={!editable || visibleSkills.length === 0}
                onClick={() => bulkItems('skill', visibleSkills, true)}
              >
                全选
              </Button>
              <Button
                size="small"
                aria-label="清空插件技能"
                disabled={!editable || visibleSkills.length === 0}
                onClick={() => bulkItems('skill', visibleSkills, false)}
              >
                清空
              </Button>
            </Space>
          </div>
          {visibleSkills.length === 0 ? (
            <Typography.Text type="secondary">
              {resources.skills.length === 0
                ? resources.dshSkills.length === 0
                  ? '当前作用域没有插件技能。'
                  : '当前作用域没有插件技能；DSH 技能在下方「作用域技能策略」中管理。'
                : '没有匹配的插件技能。'}
            </Typography.Text>
          ) : (
            visibleSkills.map((option) => (
              <label key={option.name} className="csmm-groups-option">
                <Checkbox
                  checked={items.some((item) => item.kind === 'skill' && item.name === option.name)}
                  disabled={!editable}
                  onChange={(event) => toggleItem('skill', option.name, event.target.checked)}
                />
                <span className="csmm-groups-option-name">{option.label}</span>
                <span className="csmm-groups-option-meta">≈{option.tokens} tokens</span>
              </label>
            ))
          )}
        </section>
      ) : null}

      {laneShows(groups.lane, 'skill') ? (
        <section className="csmm-groups-group" aria-label="作用域技能策略（不随配置集生效）">
          <div className="csmm-groups-group-head">
            <Typography.Text strong>作用域技能策略（不随配置集生效）</Typography.Text>
            <Typography.Text type="secondary">
              启用{' '}
              {
                resources.dshSkills.filter(
                  (skill) => selectPolicyState(skill, policyDrafts) === 'on',
                ).length
              }
              {' / '}
              {resources.dshSkills.length}
            </Typography.Text>
            <Space size={4}>
              <Button
                size="small"
                aria-label="全部启用 DSH 技能"
                disabled={!editable || visibleDsh.length === 0}
                onClick={() => bulkPolicy('on')}
              >
                全部启用
              </Button>
              <Button
                size="small"
                aria-label="全部停用 DSH 技能"
                disabled={!editable || visibleDsh.length === 0}
                onClick={() => bulkPolicy('off')}
              >
                全部停用
              </Button>
            </Space>
          </div>
          <Typography.Text type="secondary">
            策略草稿 {policyCount}{' '}
            项待保存；它属于当前作用域，不随配置集切换，点击任一保存按钮后由宿主即时重注册存活
            agent，模型下一轮按新策略生效。
          </Typography.Text>
          {visibleDsh.length === 0 ? (
            <Typography.Text type="secondary">
              {resources.dshSkills.length === 0
                ? '未读取到 DSH 技能目录。'
                : '没有匹配的 DSH 技能。'}
            </Typography.Text>
          ) : (
            visibleDsh.map((skill) => {
              const state = selectPolicyState(skill, policyDrafts)
              return (
                <label key={groupPolicyKey(skill)} className="csmm-groups-option">
                  <Checkbox
                    checked={state === 'on'}
                    disabled={!editable || !skill.canDisable}
                    onChange={(event) => setPolicy(skill, event.target.checked ? 'on' : 'off')}
                  />
                  <span className="csmm-groups-option-name">{skill.name}</span>
                  <Tag>{dshSourceLabel(skill)}</Tag>
                  {!skill.canDisable ? <Tag>不可停用</Tag> : null}
                  {state !== skill.policy ? <Tag color="warning">未保存</Tag> : null}
                </label>
              )
            })
          )}
        </section>
      ) : null}
    </div>
  )
}
