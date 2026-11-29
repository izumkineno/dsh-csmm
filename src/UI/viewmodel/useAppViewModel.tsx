// 视图模型：把领域状态包装成视图可直接绑定的状态 + 命令。
// 依赖方向只有一个：view -> viewmodel -> contracts/selectors；宿主由组合根注入。
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Actions, AppState, AppViewModel, HostPort, PolicySaveResult, Scope, SkillPolicyEntry, ToastItem } from '../contracts'
import { formatHostError } from '../model/hostErrors'
import { sameScope, scopeKey, selectors } from '../model/selectors'
import type { ActionContext, SyncOptions, SyncResult } from './action-context'
import { createLibraryActions } from './actions/library'
import { createModalActions } from './actions/modals'
import { createNavigationActions, type PolicyWriter } from './actions/navigation'
import { createResourceActions } from './actions/resources'
import { createToastActions } from './actions/toasts'
import { applySkillCatalog, cloneState, makeInitialState, prunePolicyDrafts } from './state'
import { commitCommands, createWriteQueue } from './commit'

const ViewModelContext = createContext<AppViewModel | null>(null)

export function useAppViewModel(): AppViewModel {
  const vm = useContext(ViewModelContext)
  if (!vm) throw new Error('useAppViewModel must be used within AppViewModelProvider')
  return vm
}

export function AppViewModelProvider({ host, children }: { host: HostPort; children: ReactNode }) {
  const [state, setState] = useState<AppState>(() => makeInitialState(host.bootstrap()))
  const stateRef = useRef(state)
  stateRef.current = state
  const seq = useRef(0)
  // 同一 App 实例内所有写命令共用一条队列：前一条提交结束（含失败）后才发下一条，
  // 后一条因此拿到前一条落盘后的 revision，不再并发撞 E_REVISION。
  const writeQueue = useRef(createWriteQueue())

  const mutate = useCallback((fn: (s: AppState) => void) => {
    setState((prev) => {
      const next = cloneState(prev)
      fn(next)
      return next
    })
  }, [])

  const actions = useMemo<Actions>(() => {
    const pushToast = (s: AppState, msg: string, label?: string, fn?: () => void | Promise<void>, ttl = 3000): number => {
      const id = ++seq.current
      s.toasts.push({ id, msg, undoLabel: label, undo: fn })
      setTimeout(() => mutate((p) => { p.toasts = p.toasts.filter((t) => t.id !== id) }), ttl)
      return id
    }
    const toast = (msg: string) => mutate((s) => { pushToast(s, msg) })

    const workspaceRoot = (s: AppState): string | undefined =>
      s.scope.kind === 'workspace'
        ? s.meta.workspaces.find((w) => w.id === s.scope.id)?.path
        : undefined

    const commit = (commands: Record<string, unknown>[], opts: SyncOptions = {}): Promise<SyncResult> =>
      writeQueue.current.run(() => commitCommands({
        host,
        getState: () => stateRef.current,
        setState: (updater) => setState(updater),
        toast,
        workspaceRoot,
      }, commands, opts))

    const sync = (command: Record<string, unknown>) => { void commit([command]) }

    const refreshDshCatalog = async (scope: Scope, key: string): Promise<void> => {
      if (!host.listDshSkills) return
      try {
        const catalog = await host.listDshSkills(scope)
        setState((prev) => (scopeKey(prev.scope) === key ? applySkillCatalog(prev, catalog) : prev))
      } catch (err: unknown) {
        toast('刷新技能目录失败：' + formatHostError(err))
      }
    }

    /** 按条目自带状态分批提交，返回确认落盘的条目；失败即停止并保留已成功的部分。 */
    const savePolicies = async (entries: SkillPolicyEntry[], groupKey?: string): Promise<PolicySaveResult> => {
      if (!entries.length) return { saved: [], error: null }
      const current = stateRef.current
      const scope = { ...current.scope }
      const key = scopeKey(scope)
      const cwd = scope.kind === 'workspace'
        ? current.meta.workspaces.find((workspace) => workspace.id === scope.id)?.path
        : undefined
      if (scope.kind === 'workspace' && !cwd) {
        toast('工作区路径不可用，无法保存技能策略')
        return { saved: [], error: '工作区路径不可用' }
      }
      const saved: SkillPolicyEntry[] = []
      const prune = (done: SkillPolicyEntry[]): void => {
        if (!groupKey || !done.length) return
        mutate((s) => { prunePolicyDrafts(s, groupKey, done) })
      }
      for (const policy of ['on', 'off'] as const) {
        const batch = entries.filter((entry) => entry.state === policy)
        if (!batch.length) continue
        const result = await commit(batch.map((entry) => ({
          type: 'skill.policy',
          scope,
          name: entry.name,
          source: entry.source,
          state: policy,
          ...(cwd ? { cwd } : {}),
        })), { continueOnError: false })
        saved.push(...batch.slice(0, result.applied))
        if (result.failed.length) {
          const error = formatHostError(result.failed[0]?.error)
          toast('保存技能策略失败：' + error)
          prune(saved)
          return { saved, error }
        }
      }
      prune(saved)
      if (scopeKey(stateRef.current.scope) === key) await refreshDshCatalog(scope, key)
      return { saved, error: null }
    }

    const writeDshSkillPolicies = async (
      entries: Array<{ name: string; source: string }>,
      policy: 'on' | 'off' | 'inherit',
    ): Promise<boolean> => {
      if (!entries.length) return true
      const current = stateRef.current
      const scope = { ...current.scope }
      const key = scopeKey(scope)
      const cwd = scope.kind === 'workspace'
        ? current.meta.workspaces.find((workspace) => workspace.id === scope.id)?.path
        : undefined
      if (scope.kind === 'workspace' && !cwd) {
        toast('工作区路径不可用，无法保存技能策略')
        return false
      }
      const result = await commit(entries.map((entry) => ({
        type: 'skill.policy',
        scope,
        name: entry.name,
        source: entry.source,
        state: policy,
        ...(cwd ? { cwd } : {}),
      })), { continueOnError: false })
      if (result.failed.length) {
        toast('保存技能策略失败：' + formatHostError(result.failed[0]?.error))
        return false
      }
      if (scopeKey(stateRef.current.scope) !== key) return true
      await refreshDshCatalog(scope, key)
      return true
    }

    const ctx: ActionContext & PolicyWriter = {
      getState: () => stateRef.current,
      mutate,
      host,
      sync,
      syncMany: commit,
      savePolicies,
      pushToast,
      toast,
    }

    return {
      ...createNavigationActions(ctx),
      ...createLibraryActions(ctx),
      ...createResourceActions(ctx),
      ...createModalActions(ctx),
      ...createToastActions(ctx),
      toast,
      loadDshPrompts() {
        if (!host.listPrompts) {
          mutate((s) => {
            s.dshPromptsState = 'error'
            s.dshPromptsError = '宿主未提供提示词读取接口'
          })
          return
        }
        mutate((s) => {
          s.dshPromptsState = 'loading'
          s.dshPromptsError = null
        })
        void host
          .listPrompts()
          .then((prompts) => {
            setState((prev) => ({
              ...prev,
              dshPrompts: prompts,
              dshPromptsState: 'ready',
              dshPromptsError: null,
            }))
          })
          .catch((err: unknown) => {
            mutate((s) => {
              s.dshPromptsState = 'error'
              s.dshPromptsError = err instanceof Error ? err.message : String(err)
            })
          })
      },
      loadDshSkills() {
        if (stateRef.current.catalog.status === 'loading') return
        if (!host.listDshSkills) {
          mutate((s) => {
            s.catalog = { status: 'error', error: '宿主未提供技能目录接口' }
          })
          return
        }
        const scope = { ...stateRef.current.scope }
        const key = scopeKey(scope)
        mutate((s) => {
          s.catalog = { status: 'loading', error: null }
        })
        void host
          .listDshSkills(scope)
          .then((result) => {
            setState((prev) => (
              scopeKey(prev.scope) === key
                ? { ...prev, catalog: { status: 'ready', result, error: null } }
                : prev
            ))
          })
          .catch((err: unknown) => {
            const message = err instanceof Error ? err.message : String(err)
            setState((prev) => (
              scopeKey(prev.scope) === key
                ? { ...prev, catalog: { status: 'error', error: message } }
                : prev
            ))
          })
      },
      async setDshSkillPolicies(entries, policy) {
        return writeDshSkillPolicies(entries, policy)
      },
      async setDshSkillPolicy(name, source, policy) {
        return writeDshSkillPolicies([{ name, source }], policy)
      },
      savePolicies,
      loadDshSkill(name, force = false) {
        const current = stateRef.current.dshDoc
        if (!force && current.name === name && (current.status === 'loading' || current.status === 'ready')) return
        if (!host.getDshSkill) {
          mutate((s) => {
            s.dshDoc = { status: 'error', name, error: '宿主未提供技能正文接口' }
            s.sourceState = { status: 'error', name, error: '宿主未提供技能正文接口' }
          })
          return
        }
        const scope = { ...stateRef.current.scope }
        const key = scopeKey(scope)
        mutate((s) => {
          s.dshDoc = { status: 'loading', name, error: null }
          s.sourceState = { status: 'loading', name }
        })
        const isCurrent = (prev: AppState): boolean =>
          scopeKey(prev.scope) === key
          && prev.selected.skill?.kind === 'skill'
          && prev.selected.skill.name === name
        void host
          .getDshSkill(name, scope)
          .then((result) => {
            setState((prev) => {
              if (!isCurrent(prev)) return prev
              if (!result.skill) {
                const error = result.errors[0] ?? '技能正文为空'
                return {
                  ...prev,
                  dshDoc: { status: 'error', name, error },
                  sourceState: { status: 'error', name, error },
                }
              }
              const detail = result.skill
              return {
                ...prev,
                dshDoc: { status: 'ready', name, detail, error: null },
                sourceState: detail.raw !== undefined
                  ? { status: 'ready', name, raw: detail.raw, sha256: detail.sha256 }
                  : { status: 'ready', name, sha256: detail.sha256 },
              }
            })
          })
          .catch((err: unknown) => {
            const message = err instanceof Error ? err.message : String(err)
            setState((prev) => (
              isCurrent(prev)
                ? {
                    ...prev,
                    dshDoc: { status: 'error', name, error: message },
                    sourceState: { status: 'error', name, error: message },
                  }
                : prev
            ))
          })
      },
      toggleDshPrompt(name, disabled) {
        if (!host.send) {
          toast('宿主未提供提示词写入接口')
          return
        }
        const s = stateRef.current
        const root = workspaceRoot(s)
        const scope = { ...s.scope }
        mutate((cur) => {
          const next = new Set(cur.disabledPrompts)
          if (disabled) next.add(name)
          else next.delete(name)
          cur.disabledPrompts = [...next].sort()
        })
        const send = host.send
        void writeQueue.current
          .run(async () => {
            await send({ type: 'prompt.toggle', scope, name, disabled }, root ?? '')
            if (!host.listPrompts) return
            const prompts = await host.listPrompts()
            setState((prev) => ({ ...prev, dshPrompts: prompts }))
          })
          .catch((err: unknown) => {
            toast('保存失败：' + formatHostError(err))
          })
      },
    }
  }, [mutate, host])

  const value = useMemo<AppViewModel>(() => ({ state, actions, selectors }), [state, actions])

  return <ViewModelContext.Provider value={value}>{children}</ViewModelContext.Provider>
}
