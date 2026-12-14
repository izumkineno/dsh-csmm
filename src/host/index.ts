/** 插件入口：生命周期、服务注册与按需 MCP 运行时。 */

import os from 'node:os'
import path from 'node:path'
import type {
  Command,
  McpHealthSnapshot,
  McpServerRecord,
  ServerSecrets,
  WorkspaceRecord,
} from '../shared/types'
import { collectHostMcpServers, type LoaderLike, type McpManagerLike } from './hostMcp'
import { createRpcHandler, type McpRuntimeApi } from './http'
import {
  registerAgentPromptFilter,
  registerAgentPrompts,
  registerAgentSkills,
  registerAgentTools,
  type AgentLike,
  type WorkspaceRegistryLike,
} from './materialize'
import { globalPaths, workspacePaths, type ScopePaths } from './paths'
import { loadSections } from './sections'
import { CsmmService, type SkillRegistryLike, type WorkspaceBinding } from './service'
import { SkillsRefresher } from './skillsRefresh'
import { AppError } from '../shared/lib/errors'
import { hostLogger } from './logger'
import { loadStore } from './store'
import {
  listPresetCatalogs,
  listRegisteredPrompts,
  type PresetCatalogApi,
  type SystemPromptAssembler,
} from './prompts'
import type { McpRuntimeDoc } from './mcp/types'
import type { McpRuntime } from './mcp/runtime'
import { readServerSecrets } from './secretsWriter'

export const name = 'dsh-csmm'
export const inject: string[] = [
  'webServer',
  'workspaceRegistry',
  'sessions',
  'systemPrompt',
  'skills',
]

export const RPC_ROUTE = '/dsh-csmm/rpc'

interface HostContext {
  get?: (name: string) => unknown
  effect?: (fn: () => () => void) => void
  emit?: (event: string, payload?: unknown) => void
  on?: (event: string, listener: (payload: { agent: AgentLike }) => unknown) => (() => void) | void
}

interface SessionStoreLike {
  get?: (id: string) => { header?: { cwd?: string } } | undefined
}

interface AgentRowLike {
  id?: string
  session?: { id?: string }
  model?: { current?: () => unknown }
}

interface AgentsApi {
  list?: () => AgentRowLike[]
}

interface RouteServer {
  register?: (route: { kind: 'exact'; path: string; handler: unknown }) => (() => void) | void
}

interface WorkspaceRegistryApi extends WorkspaceRegistryLike {
  list?: () => Promise<Array<{ id?: string; title?: string; path?: string }>>
}

export function apply(ctx: HostContext): void {
  const webServer = lookup<RouteServer>(ctx, 'webServer')
  if (!webServer?.register) return

  const home = process.env.DSH_HOME ?? path.join(os.homedir(), '.dsh')
  const workspaceRegistry = lookup<WorkspaceRegistryApi>(ctx, 'workspaceRegistry')
  const sessions = lookup<SessionStoreLike>(ctx, 'sessions')

  /** 停用技能影子未验证：只有宿主日志出口，字段见 docs/LOGGING.md。 */
  const reportSkillShadowUnverified =
    (trigger: string) =>
    (message: string): void => {
      hostLogger.warn('agent.skill_shadow_unverified', message, { trigger })
    }

  const skillsRefresher = new SkillsRefresher({
    home,
    ...(workspaceRegistry === undefined ? {} : { workspaceRegistry }),
    cwdOf: (agent) => {
      try {
        return sessions?.get?.(String(agent.id))?.header?.cwd
      } catch {
        return undefined
      }
    },
    // 刷新路径同样必须上报：否则“停用未验证”只在新建 agent 时可见。
    register: (agent, options) =>
      registerAgentSkills(agent, {
        ...options,
        onSkillShadowUnverified: reportSkillShadowUnverified('skill.refresh'),
      }),
  })

  // 在主动探测给出结论前，每个 MCP 服务器都视为 unknown。
  const emptySnapshot: McpHealthSnapshot = { health: {}, revision: 0 }
  let mcpRuntime: McpRuntime | undefined
  let mcpRuntimePromise: Promise<McpRuntime> | undefined
  let mcpRuntimeFailureLogged = false

  // 运行时位于独立 bundle（dist/mcp-runtime.js）：延迟导入可避免 SDK 客户端图进入
  // dist/index.js。所有面向 MCP 的逻辑都等待同一个 promise。
  const ensureRuntime = (): Promise<McpRuntime> => {
    if (mcpRuntime) return Promise.resolve(mcpRuntime)
    if (!mcpRuntimePromise) {
      mcpRuntimePromise = (async () => {
        const mod = await import('./mcp/entry')
        const instance = mod.createMcpRuntime({
          deps: {
            loadDocs: () => loadMcpDocs(ctx),
            loadSecrets: (server) => readServerSecretsFor(ctx, home, server),
          },
        })
        mcpRuntime = instance
        return instance
      })().catch((error: unknown) => {
        mcpRuntimePromise = undefined
        throw error
      })
    }
    return mcpRuntimePromise
  }

  const runtimeApi: McpRuntimeApi = {
    snapshot: () => mcpRuntime?.snapshot() ?? emptySnapshot,
    probe: async (serverName, scope) => {
      try {
        return await (await ensureRuntime()).probe(serverName, scope)
      } catch (error) {
        if (mcpRuntimeFailureLogged) throw error
        mcpRuntimeFailureLogged = true
        hostLogger.error('mcp.runtime_unavailable', 'MCP 运行时不可用', { error })
        throw error
      }
    },
    handleCommand: async (command) => (await ensureRuntime()).handleCommand(command),
  }
  const registerAgentListener = (): (() => void) | void => {
    if (typeof ctx.on !== 'function') return undefined
    return ctx.on('agent/created', ({ agent }) => {
      void (async () => {
        try {
          const cwd = sessions?.get?.(String(agent.id))?.header?.cwd
          const options = {
            home,
            cwd,
            workspaceRegistry,
            onToolRestrictionFailure: (message: string) =>
              hostLogger.error('agent.tool_restriction_failed', message),
            onToolNamesUnavailable: (message: string) =>
              hostLogger.warn('agent.tool_names_unavailable', message),
            onSkillShadowUnverified: reportSkillShadowUnverified('agent/created'),
          }
          const disposers = await Promise.all([
            registerAgentPrompts(agent, options).catch(() => undefined),
            registerAgentSkills(agent, options).catch(() => undefined),
            registerAgentPromptFilter(agent, options).catch(() => undefined),
            registerAgentTools(agent, options).catch(() => undefined),
          ])
          // 保持 agent 的技能注册可刷新：已提交的策略或配置集写入会重新注册，
          // 无需新建会话。
          skillsRefresher.add(agent, disposers[1])
          return () => {
            for (const dispose of disposers) {
              if (typeof dispose === 'function') dispose()
            }
          }
        } catch (error) {
          hostLogger.error('agent.register_failed', 'agent 注册失败', { error })
          return undefined
        }
      })()
    })
  }

  if (typeof ctx.effect === 'function') {
    ctx.effect(() => {
      const dispose = registerAgentListener()
      return () => {
        if (typeof dispose === 'function') dispose()
      }
    })
  } else {
    registerAgentListener()
  }

  // 浏览器的技能选择器按会话缓存目录，只在 Host 转发 `plugin-manager/changed`
  // 时丢弃缓存；DSH 不转发技能专用事件，因此已提交的 store 写入会广播该事件，
  // 所有已缓存的选择器在下次打开时重新拉取。
  const notifyStoreChanged = (): void => {
    skillsRefresher.schedule()
    try {
      ctx.emit?.('plugin-manager/changed', { reason: 'dsh-csmm:store' })
    } catch {
      // 客户端不在线或事件总线不可用时忽略：刷新只影响下一次技能菜单的缓存。
    }
  }

  const handleCommand = (command?: Command): void => {
    notifyStoreChanged()
    if (!command) return
    // 只有 MCP 配置写入会改变运行时的记录集；配置集编辑可以等到下一次显式
    // 探测，不得强制重载 store。
    if (!command.type.startsWith('mcp.')) return
    void runtimeApi.handleCommand(command).catch((error: unknown) => {
      hostLogger.error('mcp.command_failed', 'MCP 运行时命令失败', { error })
    })
  }

  const handler = createRpcHandler({
    service: (workspaceRoot, skillScope) =>
      openService(ctx, workspaceRoot, skillScope, notifyStoreChanged, () => runtimeApi.snapshot()),
    skillScope: () => acquireSkillScope(ctx),
    runtime: runtimeApi,
    onChanged: handleCommand,
    promptList: async (sessionId, presetId) => {
      const systemPrompt = lookup<SystemPromptAssembler>(ctx, 'systemPrompt')
      // 没有 systemPrompt 服务就是读不到目录；空数组会被配置集编辑器当成
      // “没有工具可放行”，进而写出空白名单。
      if (!systemPrompt) {
        throw new AppError('E_STATE', '宿主未提供 systemPrompt 服务，无法读取提示词目录')
      }
      const agents = lookup<AgentsApi>(ctx, 'agents')
      let agent: AgentRowLike | undefined
      try {
        const rows = agents?.list?.() ?? []
        agent = sessionId
          ? rows.find((row) => row.id === sessionId || row.session?.id === sessionId)
          : undefined
      } catch {
        agent = undefined
      }
      if (agent) {
        const context: Record<string, unknown> = {
          agent,
          scope: agent,
          modelSelection: agent.model?.current?.(),
        }
        return listRegisteredPrompts(systemPrompt, context)
      }
      // 没有活动 agent：配置集编辑器需要一份跨预设的工具目录。
      // 指定 presetId 时只读该预设；否则合并所有预设的工具定义。
      const presets = lookup<PresetCatalogApi>(ctx, 'agentPresets')
      return listPresetCatalogs(systemPrompt, presets, presetId)
    },
  })
  const registerRoute = (): (() => void) | void =>
    webServer.register!({ kind: 'exact', path: RPC_ROUTE, handler })

  if (typeof ctx.effect === 'function') {
    ctx.effect(() => {
      const dispose = registerRoute()
      return () => {
        if (typeof dispose === 'function') dispose()
        void ensureRuntime()
          .then((instance) => instance.dispose())
          .catch(() => undefined)
      }
    })
  } else {
    registerRoute()
  }
}

async function openService(
  ctx: HostContext,
  workspaceRoot?: string,
  skillScope?: unknown,
  onStoreChanged?: () => void,
  runtime?: () => McpHealthSnapshot,
): Promise<CsmmService> {
  const home = process.env.DSH_HOME ?? path.join(os.homedir(), '.dsh')
  const global: ScopePaths = globalPaths(home)
  let workspace: WorkspaceBinding | undefined
  let workspaces: WorkspaceRecord[] | undefined

  const registry = lookup<WorkspaceRegistryApi>(ctx, 'workspaceRegistry')
  // 两个发现来源：mcpManager 覆盖 DSH 配置与插件注册；Loader 覆盖直接以
  // @deepseek-ai/dsh-mcp-client 条目挂载、mcpManager 看不到的服务器。
  const mcpManager = lookup<McpManagerLike>(ctx, 'mcpManager')
  const loader = lookup<LoaderLike>(ctx, 'loader')
  let currentId: string | undefined
  if (workspaceRoot) {
    try {
      currentId = (await registry?.resolveByPath?.(workspaceRoot))?.id
    } catch {
      currentId = undefined
    }
    if (currentId) {
      workspace = { id: currentId, paths: workspacePaths(workspaceRoot, currentId) }
    }
  }

  const trusted = new Set<string>()
  try {
    for (const record of loadStore(global).workspaces) {
      if (record.trusted === true) trusted.add(record.id)
    }
  } catch {
    // 全局 store 不可读时，由 service 在首次使用时报告
  }

  let listed: Array<{ id?: string; title?: string; path?: string }> = []
  try {
    listed = (await registry?.list?.()) ?? []
  } catch {
    listed = []
  }
  if (listed.length) {
    workspaces = listed
      .filter((w): w is { id: string; title?: string; path: string } => Boolean(w.id && w.path))
      .map((w) => ({
        id: w.id,
        title: w.title || path.basename(w.path) || w.id,
        path: w.path,
        trusted: trusted.has(w.id),
        current: w.id === currentId,
      }))
  } else if (currentId && workspaceRoot) {
    workspaces = [
      {
        id: currentId,
        title: path.basename(workspaceRoot) || currentId,
        path: workspaceRoot,
        trusted: trusted.has(currentId),
        current: true,
      },
    ]
  }

  return new CsmmService({
    global,
    workspace,
    workspaces,
    registry: lookup<SkillRegistryLike>(ctx, 'skills'),
    ...(skillScope === undefined ? {} : { skillScope }),
    ...(workspaceRoot ? { workspaceRoot } : {}),
    sections: loadSections(home),
    contextWindow: () => lastContextWindow(ctx, workspaceRoot),
    ...(onStoreChanged === undefined ? {} : { onStoreChanged }),
    ...(runtime === undefined ? {} : { runtime }),
    ...(mcpManager === undefined && loader === undefined
      ? {}
      : { dshMcpServers: () => collectHostMcpServers(mcpManager, loader) }),
  })
}

async function acquireSkillScope(
  ctx: HostContext,
): Promise<{ key: unknown; dispose: () => Promise<void> } | undefined> {
  const presets = lookup<PresetCatalogApi>(ctx, 'agentPresets')
  let scope: { key: unknown; [Symbol.asyncDispose]?: () => Promise<void> } | undefined
  try {
    const listed = await presets?.remoteExportList?.()
    const id = listed?.presets.find((row) => row.isDefault)?.id ?? listed?.presets[0]?.id
    if (!id) return undefined
    scope = await presets?.acquireScope?.(id)
  } catch {
    return undefined
  }
  if (!scope) return undefined
  return {
    key: scope.key,
    dispose: async () => {
      try {
        await scope?.[Symbol.asyncDispose]?.()
      } catch {
        // 释放只读预设作用域不得让读取失败
      }
    },
  }
}

function lastContextWindow(ctx: HostContext, workspaceRoot?: string): number | undefined {
  const sessions = lookup<{ list(): Array<{ header?: { cwd?: string } }> }>(ctx, 'sessions')
  const meter = lookup<{ contextPressure(session: unknown): { contextWindow?: number } }>(
    ctx,
    'tokenMeter',
  )
  if (!sessions || !meter) return undefined
  let list = sessions.list()
  if (workspaceRoot) {
    const root = path.resolve(workspaceRoot).toLowerCase()
    list = list.filter((s) => s.header?.cwd && path.resolve(s.header.cwd).toLowerCase() === root)
  }
  const session = list[list.length - 1]
  if (!session) return undefined
  try {
    return meter.contextPressure(session).contextWindow
  } catch {
    return undefined
  }
}

/** 已知且带根目录的工作区，按 id 排序；运行时在每次 reconcile 时重载。 */
async function listWorkspaces(ctx: HostContext): Promise<Array<{ id: string; path: string }>> {
  const registry = lookup<WorkspaceRegistryApi>(ctx, 'workspaceRegistry')
  let rows: Array<{ id?: string; title?: string; path?: string }> = []
  try {
    rows = (await registry?.list?.()) ?? []
  } catch {
    rows = []
  }
  const seen = new Set<string>()
  const listed: Array<{ id: string; path: string }> = []
  for (const row of rows) {
    if (!row.id || !row.path || seen.has(row.id)) continue
    seen.add(row.id)
    listed.push({ id: row.id, path: row.path })
  }
  return listed.sort((left, right) => left.id.localeCompare(right.id))
}

/** 全局 store 加上所有已知工作区 store，每次 reconcile 都从磁盘重新读取。 */
async function loadMcpDocs(ctx: HostContext): Promise<McpRuntimeDoc[]> {
  const home = process.env.DSH_HOME ?? path.join(os.homedir(), '.dsh')
  const docs: McpRuntimeDoc[] = [{ scope: { kind: 'global' }, doc: loadStore(globalPaths(home)) }]
  for (const workspace of await listWorkspaces(ctx)) {
    try {
      docs.push({
        scope: { kind: 'workspace', id: workspace.id },
        workspaceRoot: workspace.path,
        doc: loadStore(workspacePaths(workspace.path, workspace.id)),
      })
    } catch (error) {
      hostLogger.error('mcp.docs_load_failed', '读取工作区 MCP 配置失败', {
        error,
        workspace: workspace.id,
      })
    }
  }
  return docs
}

async function serverSecretsPath(
  ctx: HostContext,
  home: string,
  server: Pick<McpServerRecord, 'name' | 'scope' | 'wsId'>,
): Promise<string> {
  if (server.scope === 'global') return globalPaths(home).secrets
  if (!server.wsId) throw new Error('workspace MCP server is missing wsId')
  const workspace = (await listWorkspaces(ctx)).find((row) => row.id === server.wsId)
  if (!workspace) throw new Error(`workspace not found: ${server.wsId}`)
  return workspacePaths(workspace.path, workspace.id).secrets
}

async function readServerSecretsFor(
  ctx: HostContext,
  home: string,
  server: Pick<McpServerRecord, 'name' | 'scope' | 'wsId'>,
): Promise<ServerSecrets> {
  return readServerSecrets(await serverSecretsPath(ctx, home, server), server.name)
}

function lookup<T>(ctx: HostContext, name: string): T | undefined {
  if (typeof ctx.get === 'function') {
    try {
      return ctx.get(name) as T | undefined
    } catch {
      return undefined
    }
  }
  return undefined
}
