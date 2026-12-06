/** 技能页：插件/DSH 列表、详情、编辑与导入。 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ReloadOutlined, UploadOutlined } from '@ant-design/icons'
import { Alert, Button, Select, Space, Tooltip, Typography } from 'antd'
import type {
  DshSkill,
  DshSkillDetail,
  GroupRecord,
  Scope,
  SkillSummary,
} from '../../../shared/types'
import {
  MAX_SKILL_TEXT_BYTES,
  buildWorkspaceSkillFromDsh,
  byteLengthUtf8,
} from '../../../shared/skillMarkdown'
import { formatHostError, issueMessage } from '../../shared/lib/errors'
import { isSameScope } from '../../shared/lib/scope'
import { useNarrowDrawer } from '../../shared/hooks/useNarrowDrawer'
import { useNarrowPanel } from '../../shared/hooks/useNarrowPanel'
import { useCommandQueue } from '../../shared/hooks/useCommandQueue'
import { useConfirm } from '../../shared/hooks/useConfirm'
import { useCopy } from '../../shared/hooks/useCopy'
import { useToast } from '../../shared/hooks/useToast'
import { EmptyState } from '../../shared/ui/EmptyState'
import { PanelDrawer } from '../../shared/ui/PanelDrawer'
import { ResourceListShell } from '../../shared/ui/ResourceListShell'
import { useDirtyKeys, useRegisterDirty } from '../../app/DirtyState'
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
import { groupSaveCommand } from '../groups/commands'
import { uniqueGroupName } from '../groups/selectors'
import { SkillDetail } from './SkillDetail'
import { ImportDialog } from './ImportDialog'
import type { ImportPlan } from './importSkills'
import { SkillRow } from './SkillList'
import { SkillPolicyModal } from './SkillPolicyModal'
import {
  copySkillCommand,
  deleteSkillCommand,
  saveSkillCommand,
  skillPolicyCommand,
  toggleSkillCommand,
} from './commands'
import {
  buildSkillDraft,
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
  skillDraftDirty,
  skillRecordFromDraft,
  type DshPolicyAction,
} from './selectors'
import type { SkillDraft, SkillFilter, SkillSelection } from './state'

export const DSH_POLICY_NOTE =
  '策略已保存；宿主重注册存活 agent，模型下一轮按新策略；已加载正文不撤回；无需刷新页面。'

async function sha256Text(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

const FILTER_LABEL: Record<SkillFilter, string> = {
  all: '全部',
  disabled: '已停用',
  override: '本层覆盖',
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
  const confirm = useConfirm()
  const scope = useSessionSelector(selectScope)
  const workspaces = useSessionSelector(selectWorkspaces)
  const activeGroup = useSessionSelector((state) => state.activeGroup)
  const skills = useCatalogSelector(selectSkills)
  const dshSkills = useCatalogSelector(selectDshSkills)
  const dshCatalog = useCatalogSelector(selectDshCatalog)
  const dshStatusRef = useRef(dshCatalog.status)
  useEffect(() => {
    dshStatusRef.current = dshCatalog.status
  }, [dshCatalog.status])
  const groups = useCatalogSelector(selectGroups)
  const selected = useSkillsSelector((state) => state.selected)
  const query = useSkillsSelector((state) => state.query)
  const filter = useSkillsSelector((state) => state.filter)
  const dshSourceFilter = useSkillsSelector((state) => state.dshSourceFilter)
  const texts = useSkillsSelector((state) => state.texts)
  const drafts = useSkillsSelector((state) => state.drafts)
  const dshDoc = useSkillsSelector((state) => state.dshDoc)
  const loading = useSessionSelector(selectBootstrapStatus) === 'loading'
  const error = useSessionSelector((state) =>
    state.bootstrap.status === 'error' ? state.bootstrap.error : null,
  )
  const { ref, narrow } = useNarrowPanel()
  const detailDrawer = useNarrowDrawer(narrow)
  const [searchSlot, setSearchSlot] = useState<HTMLDivElement | null>(null)
  const searchSlotRef = useCallback((node: HTMLDivElement | null) => setSearchSlot(node), [])
  const [activeKeys, setActiveKeys] = useState<string[] | null>(null)
  const [policy, setPolicy] = useState<PolicyPrompt | null>(null)
  const [policyPending, setPolicyPending] = useState(false)
  const [policyError, setPolicyError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [copyingDsh, setCopyingDsh] = useState(false)
  const returnFocusRef = useRef<HTMLElement | null>(null)
  const scopeRef = useRef(scope)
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
  const workspace = useMemo(
    () =>
      scope.kind === 'workspace'
        ? (workspaces.find((entry) => entry.id === scope.id) ?? null)
        : null,
    [scope, workspaces],
  )
  const importRestricted = scope.kind === 'workspace' && workspace?.trusted === false
  const localActiveGroup = useMemo(() => {
    const id = activeGroup[scopeKey]
    if (!id) return null
    return groups.find((group) => group.id === id && isSameScope(group.scope, scope)) ?? null
  }, [activeGroup, groups, scope, scopeKey])
  useEffect(() => {
    scopeRef.current = scope
  }, [scope])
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
  const pluginBase = useMemo(() => {
    if (
      !plugin ||
      !pluginText ||
      pluginText.status !== 'ready' ||
      typeof pluginText.text !== 'string'
    ) {
      return null
    }
    return buildSkillDraft(plugin, pluginText.text)
  }, [plugin, pluginText])
  const pluginDraft = plugin ? (drafts[plugin.name] ?? pluginBase) : null
  const pluginDirty = Boolean(pluginDraft && pluginBase && skillDraftDirty(pluginDraft, pluginBase))
  useRegisterDirty('skills-plugin-draft', pluginDirty)
  const dirtyKeys = useDirtyKeys()
  const inherited = Boolean(plugin && plugin.scope === 'global' && scope.kind === 'workspace')
  const localPlugin = Boolean(
    plugin &&
      (plugin.scope === 'global'
        ? scope.kind === 'global'
        : scope.kind === 'workspace' && (!plugin.wsId || plugin.wsId === scope.id)),
  )
  const copyTarget: Scope | null = plugin
    ? scope.kind === 'workspace'
      ? plugin.scope === 'global'
        ? { kind: 'workspace', id: scope.id }
        : { kind: 'global' }
      : null
    : null
  const copyTargetLabel = copyTarget ? (copyTarget.kind === 'global' ? '全局' : '当前工作区') : null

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
    if (dshStatusRef.current === 'ready' || dshStatusRef.current === 'loading') return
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

  const discardSourceDraft = useCallback(async () => {
    if (!selected || selected.kind !== 'dsh') return true
    if (!dirtyKeys.has('skill-source:' + selected.name)) return true
    const ok = await confirm({
      title: '放弃未保存的修改？',
      content: '切换后当前 DSH 技能的源文件编辑会被丢弃。',
      okText: '放弃并继续',
      cancelText: '继续编辑',
      danger: true,
    })
    return ok
  }, [confirm, dirtyKeys, selected])

  const select = async (selection: SkillSelection) => {
    if (!(await discardSourceDraft())) return
    if (narrow && document.activeElement instanceof HTMLElement) {
      listFocusRef.current = document.activeElement
    }
    dispatch({ type: 'skills/selected', selection })
    detailDrawer.openDrawer()
  }

  const closeDetail = async () => {
    if (!(await discardSourceDraft())) return
    detailDrawer.closeDrawer()
    dispatch({ type: 'skills/selected', selection: null })
  }

  const refresh = async () => {
    await reloadBootstrap()
    await loadDsh()
  }

  const createGroupWithImported = async (names: string[]) => {
    const uniqueNames = [...new Set(names)]
    if (!uniqueNames.length) return
    const current = scopeRef.current
    if (current.kind !== scope.kind || (current.id ?? null) !== (scope.id ?? null)) {
      toast.error(issueMessage('E_STATE', '作用域已切换，未新建配置集；请切回原作用域后重试'))
      return
    }
    const group: GroupRecord = {
      id: 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
      name: uniqueGroupName(groups, scope),
      scope,
      enabled: true,
      items: uniqueNames.map((name) => ({ kind: 'skill', name })),
    }
    try {
      const result = await queue.run([groupSaveCommand(scope, group, group.name, group.items)])
      const failed = result.failed[0]?.error
      if (failed) {
        toast.action('新建配置集失败：' + failed, '重试新建配置集', () => {
          void createGroupWithImported(uniqueNames)
        })
        return
      }
      toast.success(
        '已新建配置集「' +
          group.name +
          '」并加入 ' +
          uniqueNames.length +
          ' 个技能；尚未生效，可在配置集页设为生效',
      )
      await refresh()
    } catch (caught) {
      toast.action('新建配置集失败：' + formatHostError(caught), '重试新建配置集', () => {
        void createGroupWithImported(uniqueNames)
      })
    }
  }

  const appendImportedToLocalGroup = async (
    group: GroupRecord,
    names: string[],
    savedNote: string,
    failedNote: string,
  ) => {
    const current = scopeRef.current
    if (current.kind !== scope.kind || (current.id ?? null) !== (scope.id ?? null)) {
      toast.error(issueMessage('E_STATE', '作用域已切换，未加入配置集；请切回原作用域后重试'))
      return
    }
    const existing = new Set(
      group.items.filter((item) => item.kind === 'skill').map((item) => item.name),
    )
    const additions = [...new Set(names)].filter((name) => !existing.has(name))
    if (!additions.length) {
      const message = savedNote + '，已在配置集「' + group.name + '」中' + failedNote
      if (failedNote) toast.warning(issueMessage('W_PARTIAL', message))
      else toast.success(message)
      return
    }
    try {
      const result = await queue.run([
        groupSaveCommand(scope, group, group.name, [
          ...group.items,
          ...additions.map((name) => ({ kind: 'skill' as const, name })),
        ]),
      ])
      const error = result.failed[0]?.error
      if (error) {
        toast.action(
          savedNote + '，但加入配置集「' + group.name + '」失败：' + error + failedNote,
          '重试加入配置集',
          () => {
            void appendImportedToLocalGroup(group, names, savedNote, failedNote)
          },
        )
        return
      }
      const message = savedNote + '，已加入配置集「' + group.name + '」' + failedNote
      if (failedNote) toast.warning(issueMessage('W_PARTIAL', message))
      else toast.success(message)
    } catch (caught) {
      toast.action(
        savedNote +
          '，但加入配置集「' +
          group.name +
          '」失败：' +
          formatHostError(caught) +
          failedNote,
        '重试加入配置集',
        () => {
          void appendImportedToLocalGroup(group, names, savedNote, failedNote)
        },
      )
    }
  }

  const applyImport = async (plan: ImportPlan) => {
    if (!plan.candidates.length) return
    const where = scope.kind === 'global' ? '全局' : '当前工作区'
    try {
      const result = await queue.run(
        plan.candidates.map((candidate) => saveSkillCommand(scope, candidate.skill)),
        { continueOnError: true },
      )
      const failedIndexes = new Set(result.failed.map((failure) => failure.index))
      const saved = plan.candidates.filter((_, index) => !failedIndexes.has(index))
      const failed = plan.candidates.filter((_, index) => failedIndexes.has(index))
      if (!saved.length) {
        const detail = result.failed[0]?.error ?? issueMessage('E_STATE', '宿主没有写入任何技能')
        toast.error('导入技能失败：' + detail)
        return
      }
      const failedNote = failed.length
        ? '；失败 ' + failed.length + ' 个：' + failed.map((item) => item.path).join('、')
        : ''
      if (result.scopeChanged) {
        toast.success(
          '已导入 ' + saved.length + ' 个技能到' + where + '；作用域已切换，未更新当前视图',
        )
        return
      }

      await refresh()
      const last = saved[saved.length - 1]
      dispatch({ type: 'skills/selected', selection: { kind: 'plugin', name: last.skill.name } })
      void loadPluginText(last.skill.name)

      const savedNote = '已导入 ' + saved.length + ' 个技能到' + where
      if (!localActiveGroup) {
        toast.action(
          savedNote + '；当前没有本层生效配置集，技能不会注入。' + failedNote,
          '新建配置集并加入',
          () => {
            void createGroupWithImported(saved.map((candidate) => candidate.skill.name))
          },
        )
        return
      }

      await appendImportedToLocalGroup(
        localActiveGroup,
        saved.map((candidate) => candidate.skill.name),
        savedNote,
        failedNote,
      )
    } catch (caught) {
      toast.error('导入技能失败：' + formatHostError(caught))
    }
  }

  const copyPath = async (path: string) => {
    const ok = await copy(path)
    if (ok) toast.success('已复制技能路径')
    else toast.error(issueMessage('E_CLIPBOARD'))
  }

  const changeDraft = (patch: Partial<SkillDraft>) => {
    if (!plugin || !pluginDraft) return
    dispatch({
      type: 'skills/draftChanged',
      name: plugin.name,
      draft: { ...pluginDraft, ...patch },
    })
    setSaveError(null)
  }

  const revertDraft = () => {
    if (!plugin) return
    dispatch({ type: 'skills/draftCleared', name: plugin.name })
    setSaveError(null)
  }

  const saveDraft = useCallback(
    async (target: 'local' | 'global' = 'local') => {
      if (!plugin || !pluginDraft || !pluginBase) return
      setSaving(true)
      setSaveError(null)
      try {
        const bytes = byteLengthUtf8(pluginDraft.text)
        if (bytes > MAX_SKILL_TEXT_BYTES) {
          const message = issueMessage(
            'E_SKILL_TOO_LARGE',
            '技能正文超过 ' + MAX_SKILL_TEXT_BYTES + ' 字节，未保存；请精简后再试',
          )
          setSaveError(message)
          toast.error(message)
          return
        }
        const targetScope: Scope = target === 'global' ? { kind: 'global' } : scope
        const baseSkill: SkillSummary =
          target === 'global'
            ? (skills.find((skill) => skill.name === plugin.name && skill.scope === 'global') ??
              plugin)
            : plugin
        const record = skillRecordFromDraft(baseSkill, pluginDraft, targetScope, bytes)
        const result = await queue.run([saveSkillCommand(targetScope, record)])
        const failed = result.failed[0]?.error
        if (failed) {
          const prefix = target === 'global' ? '保存失败，全局技能没有写入：' : '保存技能失败：'
          setSaveError(prefix + failed)
          toast.error(prefix + failed)
          return
        }
        dispatch({ type: 'skills/draftCleared', name: plugin.name })
        if (!result.scopeChanged) {
          dispatch({ type: 'skills/textLoaded', name: plugin.name, text: pluginDraft.text })
        }
        toast.success(
          target === 'global'
            ? '已保存到全局技能 ' + plugin.name
            : inherited
              ? '已保存为当前工作区覆盖（全局定义未改）'
              : '已保存技能 ' + plugin.name,
        )
      } catch (caught) {
        const prefix = target === 'global' ? '保存失败，全局技能没有写入：' : '保存技能失败：'
        const message = prefix + formatHostError(caught)
        setSaveError(message)
        toast.error(message)
      } finally {
        setSaving(false)
      }
    },
    [dispatch, inherited, plugin, pluginBase, pluginDraft, queue, scope, skills, toast],
  )

  const saveGlobal = async () => {
    if (!plugin || !pluginDraft) return
    const ok = await confirm({
      title: '写入全局技能「' + (plugin.label || plugin.name) + '」？',
      content:
        '即将把编辑器里的技能「' +
        plugin.name +
        '」写入全局定义。全局改动会影响所有工作区；各工作区已有的本层覆盖保持不变。保存不会自动备份旧正文，也无法从本插件撤销。',
      okText: '确认写入全局',
    })
    if (ok) await saveDraft('global')
  }

  const togglePlugin = async () => {
    if (!plugin || plugin.bundled) return
    try {
      const result = await queue.run([toggleSkillCommand(scope, plugin.name)])
      const failed = result.failed[0]?.error
      if (failed) {
        toast.error('切换技能状态失败：' + failed)
        return
      }
      const wasEnabled = plugin.enabled !== false
      toast.undo(
        (wasEnabled ? '已停用 ' : '已启用 ') +
          plugin.name +
          '（' +
          (scope.kind === 'workspace' ? '当前工作区' : '全局') +
          '）',
        () => {
          void (async () => {
            try {
              const undo = await queue.run([toggleSkillCommand(scope, plugin.name)])
              const undoError = undo.failed[0]?.error
              if (undoError) toast.error('撤销失败：' + undoError)
              else toast.success('已撤销')
            } catch (caught) {
              toast.error('撤销失败：' + formatHostError(caught))
            }
          })()
        },
      )
    } catch (caught) {
      toast.error('切换技能状态失败：' + formatHostError(caught))
    }
  }

  const copyPlugin = async () => {
    if (!plugin || !copyTarget || !copyTargetLabel) return
    const exists = skills.some(
      (skill) =>
        skill.name === plugin.name &&
        skill.scope === copyTarget.kind &&
        (copyTarget.kind === 'global' || skill.wsId === copyTarget.id),
    )
    if (exists) {
      toast.info('目标作用域已存在技能：' + plugin.name)
      return
    }
    const from: Scope =
      plugin.scope === 'global'
        ? { kind: 'global' }
        : {
            kind: 'workspace',
            id: plugin.wsId ?? (scope.kind === 'workspace' ? scope.id : null),
          }
    try {
      const result = await queue.run([copySkillCommand(from, copyTarget, [plugin.name])])
      const failed = result.failed[0]?.error
      if (failed) {
        toast.error('复制技能失败：' + failed)
        return
      }
      const savedNote = '已复制到' + copyTargetLabel + '：' + plugin.name
      if (!isSameScope(scope, copyTarget)) {
        toast.success(savedNote + '；未加入目标作用域的生效配置集')
        return
      }
      if (!localActiveGroup) {
        toast.action(
          savedNote + '；当前没有本层生效配置集，技能不会注入',
          '新建配置集并加入',
          () => {
            void createGroupWithImported([plugin.name])
          },
        )
        return
      }
      await appendImportedToLocalGroup(localActiveGroup, [plugin.name], savedNote, '')
    } catch (caught) {
      toast.error('复制技能失败：' + formatHostError(caught))
    }
  }

  const applyDshDetail = useCallback(
    (detail: DshSkillDetail) => {
      const current = scopeRef.current
      if (current.kind !== scope.kind || (current.id ?? null) !== (scope.id ?? null)) return
      if (selected?.kind !== 'dsh' || selected.name !== detail.name) return
      dispatch({ type: 'skills/docLoaded', detail })
    },
    [dispatch, scope, selected],
  )

  const copyDshToWorkspace = async () => {
    if (!dsh) return
    if (dsh.origin !== 'global') {
      toast.info('只有全局 DSH 技能可以复制到工作区')
      return
    }
    if (scope.kind !== 'workspace' || !scope.id) {
      toast.info('请先切换到目标工作区')
      return
    }
    const wsId = scope.id
    const existing = skills.find(
      (skill) => skill.name === dsh.name && skill.scope === 'workspace' && skill.wsId === wsId,
    )
    if (existing) {
      dispatch({ type: 'skills/selected', selection: { kind: 'plugin', name: dsh.name } })
      void loadPluginText(dsh.name)
      toast.info('当前工作区已有同名插件技能，已选中')
      return
    }
    setCopyingDsh(true)
    try {
      let detail = dshDoc.status === 'ready' && dshDoc.name === dsh.name ? dshDoc.detail : undefined
      if (!detail) {
        const loaded = await host.getDshSkill(dsh.name, scope)
        if (!loaded.skill) {
          toast.error('读取 DSH 技能失败：' + formatHostError(loaded.errors[0] ?? '正文为空'))
          return
        }
        detail = loaded.skill
      }
      const before = detail.sha256 ?? (await sha256Text(detail.content))
      if (!before) {
        toast.error(issueMessage('E_STATE', '无法校验源技能 SHA-256，已取消复制'))
        return
      }
      const skill = {
        ...buildWorkspaceSkillFromDsh(detail, wsId),
        copiedFrom: {
          from: 'global' as const,
          name: detail.name,
          source: detail.source,
          sha256: before,
          at: new Date().toISOString(),
        },
      }
      const saved = await queue.run([saveSkillCommand(scope, skill)])
      const failed = saved.failed[0]?.error
      if (failed) {
        toast.error('保存副本失败：' + failed)
        return
      }
      const afterResult = await host.getDshSkill(dsh.name, scope)
      const afterSkill = afterResult.skill
      const after = afterSkill
        ? (afterSkill.sha256 ?? (await sha256Text(afterSkill.content)))
        : undefined
      if (!after || after !== before) {
        const rollback = await queue.run([deleteSkillCommand(scope, dsh.name)])
        const conflictDetail = rollback.failed.length
          ? '副本已保存但源已变化，请手动删除副本'
          : '源技能在复制期间被修改，已撤销副本，请重试'
        toast.error(issueMessage('E_SKILL_CONFLICT', conflictDetail))
        return
      }
      await refresh()
      dispatch({ type: 'skills/selected', selection: { kind: 'plugin', name: dsh.name } })
      void loadPluginText(dsh.name)
      const savedNote = '已复制 ' + dsh.name + ' 到当前工作区'
      if (!localActiveGroup) {
        toast.action(
          savedNote + '；当前没有本层生效配置集，技能不会注入',
          '新建配置集并加入',
          () => {
            void createGroupWithImported([dsh.name])
          },
        )
        return
      }
      await appendImportedToLocalGroup(localActiveGroup, [dsh.name], savedNote, '')
    } catch (caught) {
      toast.error('复制 DSH 技能失败：' + formatHostError(caught))
    } finally {
      setCopyingDsh(false)
    }
  }

  const removePlugin = async () => {
    if (!plugin) return
    if (!localPlugin) {
      if (scope.kind !== 'workspace') return
      const ok = await confirm({
        title: '在本工作区停用「' + (plugin.label || plugin.name) + '」？',
        content: '会在当前工作区创建停用覆盖，全局定义仍保留。',
        okText: '确认停用',
      })
      if (!ok) return
      if (!pluginBase) {
        toast.error(issueMessage('E_STATE', '技能正文未加载，未做修改'))
        return
      }
      const record = {
        ...skillRecordFromDraft(plugin, pluginBase, scope, byteLengthUtf8(pluginBase.text)),
        enabled: false,
      }
      try {
        const result = await queue.run([saveSkillCommand(scope, record)])
        const failed = result.failed[0]?.error
        if (failed) {
          toast.error('停用技能失败：' + failed)
          return
        }
        toast.success('已在本工作区停用 ' + plugin.name + '（全局定义仍保留）')
      } catch (caught) {
        toast.error('停用技能失败：' + formatHostError(caught))
      }
      return
    }

    const ok = await confirm({
      title: '删除技能「' + (plugin.label || plugin.name) + '」？',
      content: '删除后不可撤销；当前作用域配置集中对它的引用会一并移除。',
      okText: '确认删除',
      danger: true,
    })
    if (!ok) return
    if (!pluginBase) {
      toast.error(issueMessage('E_STATE', '技能正文未加载，未做修改'))
      return
    }
    const removed = skillRecordFromDraft(plugin, pluginBase, scope, byteLengthUtf8(pluginBase.text))
    const affected = scopedGroups.filter((group) =>
      group.items.some((item) => item.kind === 'skill' && item.name === plugin.name),
    )
    const commands = [
      deleteSkillCommand(scope, plugin.name),
      ...affected.map((group) =>
        groupSaveCommand(
          scope,
          group,
          group.name,
          group.items.filter((item) => !(item.kind === 'skill' && item.name === plugin.name)),
        ),
      ),
    ]
    try {
      const result = await queue.run(commands)
      const failed = result.failed[0]?.error
      if (failed) {
        toast.error('删除技能失败：' + failed)
        return
      }
      const nextRow =
        dshRows.find((row) => row.name === plugin.name) ??
        [...pluginRows, ...dshRows].find(
          (row) => !(row.selection.kind === 'plugin' && row.selection.name === plugin.name),
        )
      dispatch({ type: 'skills/selected', selection: nextRow?.selection ?? null })
      if (!nextRow) dispatch({ type: 'ui/focusRequested' })
      toast.undo('已删除技能 ' + plugin.name, () => {
        void (async () => {
          const undo = await queue.run([
            saveSkillCommand(scope, removed),
            ...affected.map((group) => groupSaveCommand(scope, group, group.name, group.items)),
          ])
          if (undo.failed[0]) {
            toast.error('撤销删除失败：' + undo.failed[0].error)
          }
        })()
      })
    } catch (caught) {
      toast.error('删除技能失败：' + formatHostError(caught))
    }
  }

  useEffect(() => {
    setSaveError(null)
  }, [selected?.kind, selected?.name])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing) return
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 's') return
      if (!plugin || !pluginDirty || saving) return
      if (document.querySelector('.ant-modal-wrap')) return
      event.preventDefault()
      void saveDraft('local')
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [plugin, pluginDirty, saveDraft, saving])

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
      key={selected.kind + ':' + selected.name}
      selection={selected}
      plugin={plugin}
      dsh={dsh}
      pluginText={pluginText}
      draft={pluginDraft}
      base={pluginBase}
      dirty={pluginDirty}
      saving={saving}
      saveError={saveError}
      copyTargetLabel={copyTargetLabel}
      doc={dshDoc}
      shadows={dshCatalog.shadows}
      catalogStatus={dshCatalog.status}
      groups={usingGroups}
      scope={scope}
      scopeKind={scope.kind}
      workspaceTrusted={scope.kind === 'workspace' ? workspace?.trusted !== false : undefined}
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
      onDraftChange={changeDraft}
      onSave={() => void saveDraft('local')}
      onSaveGlobal={() => void saveGlobal()}
      onRevert={revertDraft}
      onToggle={() => void togglePlugin()}
      onCopy={() => void copyPlugin()}
      onDelete={() => void removePlugin()}
      onDshDetailChange={applyDshDetail}
      onCopyDshToWorkspace={() => void copyDshToWorkspace()}
      copyingDshToWorkspace={copyingDsh}
    />
  ) : (
    <EmptyState title="选择一个技能" description="从左侧查看插件技能、DSH 技能与作用域策略。" />
  )

  const emptyText =
    query.trim() || filter !== 'all' || dshSourceFilter !== 'all'
      ? '没有匹配的技能'
      : '当前作用域还没有技能'

  return (
    <div className="csmm-skills-page" data-narrow={narrow ? 'true' : undefined} ref={ref}>
      <div className="csmm-skills-toolbar">
        <Typography.Title level={2} className="csmm-visually-hidden">
          技能
        </Typography.Title>
        <div className="csmm-toolbar-search" ref={searchSlotRef} />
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
          <Tooltip title={importRestricted ? '当前工作区未受信任，信任后才能导入技能' : undefined}>
            <span>
              <Button
                icon={<UploadOutlined />}
                disabled={importRestricted}
                onClick={() => setImportOpen(true)}
              >
                导入技能
              </Button>
            </span>
          </Tooltip>
          <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void refresh()}>
            重新加载本页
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
            searchTarget={searchSlot}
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
                onSelect={(selection) => void select(selection)}
              />
            )}
          />
        </aside>

        {narrow ? (
          <PanelDrawer
            open={detailDrawer.open && Boolean(selected)}
            title="技能详情"
            onClose={() => void closeDetail()}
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

      <ImportDialog
        open={importOpen}
        scope={scope}
        existingSkills={skills}
        restricted={importRestricted}
        onClose={() => setImportOpen(false)}
        onImport={applyImport}
      />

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
