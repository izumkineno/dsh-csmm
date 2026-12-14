/** 把生效配置注入 agent：提示词段、技能与工具白名单。 */

import os from 'node:os'
import path from 'node:path'
import type {
  CustomPromptRecord,
  GroupRecord,
  McpServerRecord,
  SectionRecord,
  SkillPolicyRecord,
  SkillRecord,
  StoreDocument,
} from '../shared/types'
import { canDisableSkillSource, resolveSkillPolicy } from '../shared/skillPolicy'
import { isTrustedWorkspace, winningLayer } from '../shared/resolve'
import { issueMessage } from '../shared/issues'
import { isAllowed, sectionAllowlist, toolAllowlist } from '../shared/policy'
import { globalPaths, workspacePaths } from './paths'
import { loadSections } from './sections'
import { hostLogger } from './logger'
import { loadStore } from './store'

/** 本插件需要的宿主 `systemPrompt` 服务子集。 */
export interface PromptSectionLike {
  name: string
  order: number
  text: string | ((context: unknown) => string)
  interpolate?: boolean
}

export interface SystemPromptLike {
  section(section: PromptSectionLike): () => void
  getSectionOrder(name: string): number
}

/** 本插件需要的宿主 `tools` 视图子集；旧宿主可能没有 `view`。 */
export interface ToolsViewLike {
  /** 该作用域当前可见的全部工具名（含 agent 自身注册）。 */
  knownNames?: Iterable<string>
  /** `restrict()` 能命中的继承工具名；agent 自身注册不在其中。 */
  restrictableNames?: Iterable<string>
}

/** 本插件需要的宿主 `tools` 服务子集。 */
export interface ToolsLike {
  restrict(filter: { allow?: string[]; deny?: string[] }): () => void
  /** 读取作用域视图；用于在 `restrict()` 前剔除过期的工具名。 */
  view?(scope: unknown): ToolsViewLike | undefined
}

/** 本插件读取的活动 agent 子集。 */
export interface AgentLike {
  id?: string
  session?: { cwd?: string }
  ctx?: {
    systemPrompt?: SystemPromptLike
    tools?: ToolsLike
    // 宿主按事件类型传入不同参数调用监听器；never[] 让结构契约可赋值，
    // 而不必显式使用 any。
    on?: (event: string, listener: (...args: never[]) => unknown) => (() => void) | void
    get?: (name: string) => unknown
    inject?: (
      deps: string[],
      callback: (ctx: { skills?: SkillsLike }) => void,
    ) => PromiseLike<unknown> & { dispose?: () => unknown }
  }
}

/** 本插件需要的宿主 `skills` 服务子集。 */
export interface SkillRegistrationLike {
  name: string
  description: string
  whenToUse?: string
  content: string
  invocation?: { modelInvocable: boolean; userInvocable: boolean }
  source?: string
  provider?: string
}

export interface SkillCatalogLike {
  name: string
  source?: string
  provider?: string
  invocation?: { modelInvocable: boolean; userInvocable: boolean }
}

export interface SkillsLike {
  register(skill: SkillRegistrationLike): () => void
  list?(options: {
    cwd?: string
    scope?: unknown
  }): Promise<SkillCatalogLike[]> | SkillCatalogLike[]
}

export interface WorkspaceRegistryLike {
  resolveByPath?: (root: string) => Promise<{ id?: string } | undefined>
}

export interface MaterializeOptions {
  home?: string
  cwd?: string
  workspaceRegistry?: WorkspaceRegistryLike
  /** 工具白名单无法注册时的可见诊断入口；不得静默放行。 */
  onToolRestrictionFailure?: (message: string) => void
  /** 工具白名单里有当前 agent 不可用的名称时报告；不阻断其余名称生效。 */
  onToolNamesUnavailable?: (message: string) => void
  /** 停用技能影子注册后无法回读确认时报告；不得静默保留“看起来已停用”的状态。 */
  onSkillShadowUnverified?: (message: string) => void
}

/**
 * 停用技能影子注册读不到目录时，影子可能没压过原件（停用只是看起来生效）。
 * 这类失败必须是可见告警：生产装配（src/host/index.ts）注入回调写宿主日志
 * agent.skill_shadow_unverified（带 context.trigger）；未注入回调的调用方退回
 * 同一事件的兜底日志（不带 trigger），绝不静默。字段见 docs/LOGGING.md。
 */
function reportShadowUnverified(options: MaterializeOptions, detail: string): void {
  const message = issueMessage('W_PARTIAL', detail)
  if (options.onSkillShadowUnverified) {
    options.onSkillShadowUnverified(message)
    return
  }
  hostLogger.warn('agent.skill_shadow_unverified', message)
}

export const SECTION_NAME = 'dsh-csmm:prompts'

/**
 * 在 agent 自身作用域注册一个提示词段。该段在每次汇编时重新求值，因此已提交的
 * store 写入在下一轮即可见，无需任何刷新记账。通过 `agent.ctx` 完成的注册由宿主
 * 随 agent 一起释放。
 */
export async function registerAgentPrompts(
  agent: AgentLike,
  options: MaterializeOptions = {},
): Promise<(() => void) | undefined> {
  const systemPrompt =
    agent.ctx?.systemPrompt ?? (agent.ctx?.get?.('systemPrompt') as SystemPromptLike | undefined)
  const target = await resolveAgentTarget(agent, options)
  if (!target || !systemPrompt) return undefined

  const text = (): string => renderAgentPrompt(target)
  return systemPrompt.section({
    name: SECTION_NAME,
    order: sectionOrder(systemPrompt),
    text,
    interpolate: false,
  })
}

/**
 * 在 agent 自身作用域注册生效组的技能。宿主技能按名称注册；同名运行时提供者
 * 只在这个 agent 内遮蔽内置技能。
 */
export async function registerAgentSkills(
  agent: AgentLike,
  options: MaterializeOptions = {},
): Promise<(() => void) | undefined> {
  const target = await resolveAgentTarget(agent, options)
  if (!target) return undefined
  const view = effectiveView(target)
  const off = skillPolicyOff(target)
  if (!view && !off.length) return undefined
  const inject = agent.ctx?.inject
  if (typeof inject !== 'function') return undefined

  let scoped: SkillsLike | undefined
  let fiber: (PromiseLike<unknown> & { dispose?: () => unknown }) | undefined
  try {
    const injected = inject.call(agent.ctx, ['skills'], (ctx: { skills?: SkillsLike }) => {
      scoped = ctx.skills
    })
    fiber = injected
    await injected
  } catch {
    return undefined
  }
  const skills = scoped
  if (!skills?.register) {
    disposeQuietly(fiber)
    return undefined
  }
  let registrations: Array<() => void>
  try {
    registrations = await registerSkillsInScope(skills, agent, target, view, off, options)
  } catch {
    disposeQuietly(fiber)
    return undefined
  }
  if (!registrations.length) {
    disposeQuietly(fiber)
    return undefined
  }
  return () => {
    for (const dispose of registrations) {
      try {
        dispose()
      } catch {
        // 释放不得向宿主抛错
      }
    }
    disposeQuietly(fiber)
  }
}

function disposeQuietly(fiber: { dispose?: () => unknown } | undefined): void {
  try {
    void fiber?.dispose?.()
  } catch {
    // 释放不得向宿主抛错
  }
}

async function registerSkillsInScope(
  skills: SkillsLike,
  agent: AgentLike,
  target: AgentTarget,
  view: EffectiveView | undefined,
  off: readonly SkillPolicyRecord[],
  options: MaterializeOptions,
): Promise<Array<() => void>> {
  const registrations: Array<() => void> = []
  const registeredNames = new Set<string>()
  if (view) {
    for (const item of view.group.items.filter((entry) => entry.kind === 'skill')) {
      const skill = pick<SkillRecord>(view.workspaceDoc.skills, view.globalDoc.skills, item.name)
      if (!skill || skill.enabled === false) continue
      registeredNames.add(skill.name)
      registrations.push(
        skills.register({
          name: skill.name,
          description: skill.desc.trim() || skill.label || skill.name,
          ...(skill.whenToUse ? { whenToUse: skill.whenToUse } : {}),
          content: skill.text.trim() || skill.desc.trim() || skill.label || skill.name,
          invocation: { modelInvocable: skill.model, userInvocable: skill.user },
          source: 'dsh-csmm',
          provider: 'dsh-csmm',
        }),
      )
    }
  }

  if (!off.length || typeof skills.list !== 'function') return registrations
  let catalog: SkillCatalogLike[] = []
  try {
    // 预设挂载的文件系统提供者位于 agent 自身作用域层，因此仅按 cwd 列表
    // 会读取全局层并漏掉它们。
    catalog = await skills.list({ cwd: target.cwd, scope: agent })
  } catch (error) {
    // 读不到目录时影子全都不注册：停用策略会被静默跳过，必须上报。
    reportShadowUnverified(options, '读取 DSH 技能目录失败，停用策略未注册：' + String(error))
    catalog = []
  }
  const shadows: Array<{ name: string; dispose: () => void }> = []
  for (const record of off) {
    if (registeredNames.has(record.name)) continue
    const live = catalog.find(
      (entry) => entry.name === record.name && (entry.source ?? '') === record.source,
    )
    if (
      !live ||
      !canDisableSkillSource(live.source ?? record.source) ||
      live.provider === 'dsh-csmm'
    ) {
      continue
    }
    registeredNames.add(record.name)
    const dispose = skills.register({
      name: record.name,
      description: '在当前作用域已停用',
      content: '该技能已在当前作用域停用。',
      invocation: { modelInvocable: false, userInvocable: false },
      source: 'dsh-csmm:off',
      provider: 'dsh-csmm',
    })
    registrations.push(dispose)
    shadows.push({ name: record.name, dispose })
  }
  if (!shadows.length) return registrations
  // 影子注册在 agent 自己的层，靠“最近层同名胜出”压过 global 层原件。若原件本来
  // 就注册在这一层，register 是 first-wins：只 warn 一句、返回空操作的 disposer，
  // 原件仍留在目录里。回读一次确认赢家是影子，否则撤掉，避免假停用。
  let winners: SkillCatalogLike[] = []
  try {
    winners = await skills.list({ cwd: target.cwd, scope: agent })
  } catch (error) {
    // 已注册影子但回读失败：保留注册，同时把“停用未验证”暴露出来。
    reportShadowUnverified(
      options,
      '停用技能影子注册后回读目录失败，停用可能未生效：' + String(error),
    )
    return registrations
  }
  if (!winners.length) {
    reportShadowUnverified(options, '停用技能影子注册后回读目录为空，无法确认停用已生效')
    return registrations
  }
  const applied = new Set(
    winners.filter((entry) => entry.source === 'dsh-csmm:off').map((entry) => entry.name),
  )
  for (const shadow of shadows) {
    if (applied.has(shadow.name)) continue
    try {
      shadow.dispose()
    } catch {
      // 释放不得向宿主抛错
    }
    const index = registrations.indexOf(shadow.dispose)
    if (index >= 0) registrations.splice(index, 1)
  }
  return registrations
}

/**
 * 注册按 agent 的 `system-prompt/assemble` waterfall，应用生效组的提示词段
 * 允许列表和持久化的停用列表。
 *
 * 每次汇编都重建策略，因此已提交的组开关在下一轮即可见。由 `active`
 *（而不是已选名称的数量）决定是否执行允许列表；contexts 与本插件自己的段
 * 始终受保护，且 `complete: true` 的段不能在这里移除。
 */
export async function registerAgentPromptFilter(
  agent: AgentLike,
  options: MaterializeOptions = {},
): Promise<(() => void) | undefined> {
  const target = await resolveAgentTarget(agent, options)
  if (!target || typeof agent.ctx?.on !== 'function') return undefined
  const listener = async (
    _assembly: unknown,
    _context: unknown,
    next: () => Promise<unknown>,
  ): Promise<unknown> => {
    const current = await next()
    try {
      const disabled = disabledPrompts(target)
      const value = current as {
        sections?: Array<{ name?: string }>
        contexts?: Array<{ name?: string }>
      }
      if (!Array.isArray(value.sections)) return current
      const protectedNames = new Set<string>(
        (value.contexts ?? [])
          .map((entry) => entry.name)
          .filter((name): name is string => typeof name === 'string'),
      )
      const view = effectiveView(target)
      const allow = sectionAllowlist(view?.group)
      const sections = value.sections.filter((section) => {
        const name = section?.name
        if (typeof name !== 'string' || name.length === 0) return true
        if (protectedNames.has(name) || name.startsWith('dsh-csmm:')) return true
        if (disabled.has(name)) return false
        return isAllowed(allow, name)
      })
      if (sections.length === value.sections.length) return current
      return { ...(current as object), sections }
    } catch {
      return current
    }
  }
  const off = agent.ctx.on('system-prompt/assemble', listener)
  return typeof off === 'function' ? off : undefined
}

/**
 * 把 agent 的工具定义限制到生效组的 `tool` 项。
 *
 * 组的 `tool` 项就是允许列表：空选择仍调用 `restrict({ allow: [] })` 并拒绝
 * 所有工具。没有生效组时不动工具集。`run_code` 由宿主保留，因此防御性地移除。
 */
export async function registerAgentTools(
  agent: AgentLike,
  options: MaterializeOptions = {},
): Promise<(() => void) | undefined> {
  const target = await resolveAgentTarget(agent, options)
  if (!target) return undefined
  const report = (message: string): void => {
    options.onToolRestrictionFailure?.(message)
  }
  const reportUnavailable = (message: string): void => {
    options.onToolNamesUnavailable?.(message)
  }
  const tools = resolveTools(agent)
  if (!tools || typeof tools.restrict !== 'function') {
    report('宿主没有提供 tools.restrict，工具白名单未注册，agent 仍可看到全部工具')
    return undefined
  }
  try {
    const view = effectiveView(target)
    const allow = toolAllowlist(view?.group)
    if (!allow.active) return undefined
    const names = filterRestrictable(agent, tools, allow.names, reportUnavailable)
    try {
      return tools.restrict({ allow: names })
    } catch {
      // 允许列表中的过期名称不得悄悄恢复所有工具。
      // 宿主视图不可用（或校验因其他原因失败）时仍回退到失败关闭。
      try {
        return tools.restrict({ allow: [] })
      } catch (error) {
        report(
          '工具白名单注册失败（允许列表与空列表都被拒绝）：' +
            String(error) +
            '；agent 仍可看到全部工具，请检查配置集里的工具名称',
        )
        return undefined
      }
    }
  } catch (error) {
    report('解析生效配置集失败，工具白名单未注册：' + String(error))
    return undefined
  }
}

/** 读取 agent 可用的 tools 服务；`ctx.tools` 缺失时再试 `ctx.get('tools')`。 */
function resolveTools(agent: AgentLike): ToolsLike | undefined {
  const direct = agent.ctx?.tools
  if (direct && typeof direct.restrict === 'function') return direct
  let injected: unknown
  try {
    injected = agent.ctx?.get?.('tools')
  } catch {
    injected = undefined
  }
  return injected && typeof (injected as ToolsLike).restrict === 'function'
    ? (injected as ToolsLike)
    : direct
}

/** 读取该 agent 的工具视图；旧宿主或测试替身可能不提供。 */
function toolsView(agent: AgentLike, tools: ToolsLike): ToolsViewLike | undefined {
  const read = (candidate: unknown): ToolsViewLike | undefined => {
    const service = candidate as
      | { view?: (scope: unknown) => ToolsViewLike | undefined }
      | undefined
    const view = service?.view
    if (typeof view !== 'function') return undefined
    try {
      return view.call(service, agent)
    } catch {
      return undefined
    }
  }
  const direct = read(tools)
  if (direct) return direct
  try {
    return read(agent.ctx?.get?.('tools'))
  } catch {
    return undefined
  }
}

/**
 * 过滤出当前 agent 真正可限制的工具名。
 *
 * `tools.restrict()` 在名单含未知名称时会整单拒绝；宿主能给出视图时，只把
 * `restrictableNames` 里的名称交给它，其余名称记录诊断后忽略。过滤只会缩小
 * 允许范围，不会恢复任何工具；视图不可用时原样返回，仍由宿主校验并失败关闭。
 */
function filterRestrictable(
  agent: AgentLike,
  tools: ToolsLike,
  names: string[],
  report: (message: string) => void,
): string[] {
  const view = toolsView(agent, tools)
  const restrictable = view?.restrictableNames
  if (restrictable === undefined) return names
  const restrictableSet = restrictable instanceof Set ? restrictable : new Set(restrictable)
  const known = view?.knownNames
  const knownSet = known === undefined ? undefined : known instanceof Set ? known : new Set(known)
  const allowed: string[] = []
  const unavailable: string[] = []
  for (const name of names) {
    if (restrictableSet.has(name)) {
      allowed.push(name)
    } else if (knownSet === undefined || !knownSet.has(name)) {
      unavailable.push(name)
    }
  }
  if (unavailable.length > 0) {
    const shown = unavailable.slice(0, 12).join('、')
    report(
      `工具白名单中有 ${unavailable.length} 个名称不能被当前 agent 限制（不存在或由 agent 自身注册），已忽略：` +
        shown +
        (unavailable.length > 12 ? ' 等' : ''),
    )
  }
  return allowed
}

/** 全局与受信任工作区停用提示词段名称的并集。 */
export function disabledPrompts(target: AgentTarget): Set<string> {
  const globalDoc = loadStore(globalPaths(target.home))
  const names = new Set<string>(globalDoc.disabledPrompts ?? [])
  if (target.workspaceId && target.cwd && isTrustedWorkspace(globalDoc, target.workspaceId)) {
    try {
      const workspace = loadStore(workspacePaths(target.cwd, target.workspaceId))
      for (const name of workspace.disabledPrompts ?? []) names.add(name)
    } catch {
      // 缺失工作区 store 就当作空停用集合
    }
  }
  return names
}

interface AgentTarget {
  home: string
  cwd: string
  workspaceId?: string
}

async function resolveAgentTarget(
  agent: AgentLike,
  options: MaterializeOptions,
): Promise<AgentTarget | undefined> {
  const cwd = options.cwd ?? agent.session?.cwd
  if (!cwd) return undefined
  const home = options.home ?? defaultHome()
  let workspaceId: string | undefined
  try {
    workspaceId = (await options.workspaceRegistry?.resolveByPath?.(cwd))?.id
  } catch {
    workspaceId = undefined
  }
  return { home, cwd, workspaceId }
}

/** 按工作区覆盖全局解析后，为该 agent 作用域显式停用的技能。 */
function skillPolicyOff(input: {
  home: string
  cwd?: string
  workspaceId?: string
}): SkillPolicyRecord[] {
  try {
    const globalDoc = loadStore(globalPaths(input.home))
    const trusted =
      input.workspaceId === undefined || isTrustedWorkspace(globalDoc, input.workspaceId)
    const workspaceDoc =
      trusted && input.cwd && input.workspaceId
        ? loadStore(workspacePaths(input.cwd, input.workspaceId))
        : undefined
    const records = [...(workspaceDoc?.skillPolicy ?? []), ...globalDoc.skillPolicy]
    const scope =
      trusted && input.workspaceId
        ? { kind: 'workspace' as const, id: input.workspaceId }
        : { kind: 'global' as const }
    const seen = new Set<string>()
    const off: SkillPolicyRecord[] = []
    for (const record of records) {
      const key = record.name + '\u0000' + record.source
      if (seen.has(key)) continue
      seen.add(key)
      const resolution = resolveSkillPolicy(records, scope, input.cwd, record.name, record.source)
      if (
        resolution.state === 'off' &&
        canDisableSkillSource(record.source) &&
        record.source !== 'dsh-csmm'
      ) {
        off.push(record)
      }
    }
    return off
  } catch {
    return []
  }
}

interface EffectiveView {
  group: GroupRecord
  customs: readonly CustomPromptRecord[]
  globalDoc: StoreDocument
  workspaceDoc: StoreDocument
}

/** 解析 agent cwd 的生效组；绝不抛错。 */
export function effectiveView(input: {
  home: string
  cwd?: string
  workspaceId?: string
}): EffectiveView | undefined {
  try {
    const globalDoc = loadStore(globalPaths(input.home))
    const trusted =
      input.workspaceId === undefined || isTrustedWorkspace(globalDoc, input.workspaceId)
    if (!trusted || !input.cwd || !input.workspaceId) {
      const layer = winningLayer(globalDoc, { kind: 'global' })
      if (!layer.group) return undefined
      return { group: layer.group, customs: layer.customs, globalDoc, workspaceDoc: globalDoc }
    }
    const workspaceDoc = loadStore(workspacePaths(input.cwd, input.workspaceId))
    const key = `workspace:${input.workspaceId}`
    const active = workspaceDoc.activeGroup[key] ?? globalDoc.activeGroup['global:']
    if (active === '' || active === undefined) return undefined
    const group =
      workspaceDoc.groups.find((g) => g.id === active) ??
      globalDoc.groups.find((g) => g.id === active)
    if (!group) return undefined
    const owner = group.scope.kind === 'workspace' ? workspaceDoc : globalDoc
    return { group, customs: owner.customs, globalDoc, workspaceDoc }
  } catch {
    return undefined
  }
}

/** 渲染单个 agent 的生效配置。绝不向宿主抛错。 */
export function renderAgentPrompt(input: {
  home: string
  cwd?: string
  workspaceId?: string
}): string {
  const view = effectiveView(input)
  if (!view) return ''
  try {
    return compose(
      view.group,
      view.customs,
      view.globalDoc,
      view.workspaceDoc,
      loadSections(input.home),
    )
  } catch {
    return ''
  }
}

/** 按名称解析定义，工作区副本优先于全局。 */
function pick<T extends { name: string; enabled?: boolean }>(
  workspace: T[],
  global: T[],
  name: string,
): T | undefined {
  return workspace.find((item) => item.name === name) ?? global.find((item) => item.name === name)
}

function compose(
  group: GroupRecord,
  customs: readonly CustomPromptRecord[],
  globalDoc: StoreDocument,
  workspaceDoc: StoreDocument,
  sectionRecords: readonly SectionRecord[],
): string {
  const blocks: string[] = []
  const sectionItems = group.items
    .filter((item) => item.kind === 'section')
    .map((item) => item.name)
  if (sectionItems.length > 0) {
    const rendered = sectionItems.map((name) => {
      const record = sectionRecords.find((section) => section.name === name)
      return record ? `#### ${name}\n\n${record.text}` : `- ${name}`
    })
    blocks.push(`### 启用的提示词段\n${rendered.join('\n\n')}`)
  }

  const renderedCustoms = customs
    .filter((item) => item.enabled !== false && item.text.trim() !== '')
    .map((item) => `## ${item.title.trim() || item.id}\n\n${item.text.trim()}`)
  if (renderedCustoms.length > 0) blocks.push(renderedCustoms.join('\n\n'))

  const skills = group.items
    .filter((item) => item.kind === 'skill')
    .map((item) => pick<SkillRecord>(workspaceDoc.skills, globalDoc.skills, item.name))
    .filter((item): item is SkillRecord => item !== undefined && item.enabled !== false)
  if (skills.length > 0) {
    blocks.push(
      `### 技能\n${skills.map((s) => `- **${s.label || s.name}**（${s.name}）：${s.desc.trim() || '无说明'}`).join('\n')}`,
    )
  }

  const servers = group.items
    .filter((item) => item.kind === 'mcp')
    .map((item) => pick<McpServerRecord>(workspaceDoc.servers, globalDoc.servers, item.name))
    .filter((item): item is McpServerRecord => item !== undefined && item.enabled !== false)
  if (servers.length > 0) {
    blocks.push(
      `### MCP 服务器\n${servers
        .map((s) => {
          const tools = s.tools
            .filter((t) => t.on !== false)
            .map((t) => t.name)
            .join(', ')
          const note = s.instructions.trim() || '无说明'
          return `- **${s.label || s.name}**（${s.name}）：${note}${tools ? `；工具：${tools}` : ''}`
        })
        .join('\n')}`,
    )
  }

  if (blocks.length === 0) return ''
  return `## dsh-csmm 生效配置：${group.name}\n\n${blocks.join('\n\n')}`
}

function sectionOrder(systemPrompt: SystemPromptLike): number {
  try {
    return systemPrompt.getSectionOrder('DEPLOYMENT_PERSONA_SUFFIX') + 100
  } catch {
    return 9000
  }
}

function defaultHome(): string {
  return process.env.DSH_HOME ?? path.join(os.homedir(), '.dsh')
}
