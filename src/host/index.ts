import os from 'node:os'
import path from 'node:path'
import type {
  Command,
  McpHealthSnapshot,
  McpServerRecord,
  ServerSecrets,
  WorkspaceRecord,
} from '../shared/types'
import { createRpcHandler, type McpRuntimeApi } from './http'
import { registerAgentPromptFilter, registerAgentPrompts, registerAgentSkills, registerAgentTools, type AgentLike, type WorkspaceRegistryLike } from './materialize'
import { globalPaths, workspacePaths, type ScopePaths } from './paths'
import { loadSections } from './sections'
import { CsmmService, type SkillRegistryLike, type WorkspaceBinding } from './service'
import { SkillsRefresher } from './skillsRefresh'
import { loadStore } from './store'
import { listRegisteredPrompts, type SystemPromptAssembler } from './prompts'
import type { McpRuntimeDoc } from './mcp/types'
import type { McpRuntime } from './mcp/runtime'
import { readServerSecrets } from './secretsWriter'

export const name = 'dsh-csmm'
export const inject: string[] = ['webServer', 'workspaceRegistry', 'sessions', 'systemPrompt', 'skills']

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

interface AgentPresetsApi {
  remoteExportList?: () => Promise<{ presets: Array<{ id: string; isDefault?: boolean }> }>
  acquireScope?: (id: string) => Promise<{ key: unknown; [Symbol.asyncDispose]?: () => Promise<void> }>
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
    register: registerAgentSkills,
  })

  // Every MCP server reads as unknown until a deliberate probe says otherwise.
  const emptySnapshot: McpHealthSnapshot = { health: {}, revision: 0 }
  let mcpRuntime: McpRuntime | undefined
  let mcpRuntimePromise: Promise<McpRuntime> | undefined
  let mcpRuntimeFailureLogged = false

  // The runtime lives in its own bundle (dist/mcp-runtime.js): importing it lazily keeps the
  // SDK client graph out of dist/index.js. Everything MCP-facing awaits the same promise.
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
        process.stderr.write(`[csmm] MCP runtime unavailable: ${String(error)}\n`)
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
          const options = { home, cwd, workspaceRegistry }
          const disposers = await Promise.all([
            registerAgentPrompts(agent, options).catch(() => undefined),
            registerAgentSkills(agent, options).catch(() => undefined),
            registerAgentPromptFilter(agent, options).catch(() => undefined),
            registerAgentTools(agent, options).catch(() => undefined),
          ])
          // Keep the agent's skill registrations refreshable: a committed
          // policy or group write re-registers them without a new session.
          skillsRefresher.add(agent, disposers[1])
          return () => {
            for (const dispose of disposers) {
              if (typeof dispose === 'function') dispose()
            }
          }
        } catch (error) {
          process.stderr.write(`[csmm] agent/created failed: ${String(error)}\n`)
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

  // The browser skill picker caches its catalog per session and only drops
  // that cache when the Host forwards `plugin-manager/changed`; DSH forwards
  // no skill-specific event, so a committed store write announces this one
  // and every cached picker refetches on its next open.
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
    // Only MCP configuration writes change the runtime's record set; group edits can wait
    // for the next explicit probe and must not force a store reload.
    if (!command.type.startsWith('mcp.')) return
    void runtimeApi.handleCommand(command).catch((error: unknown) => {
      process.stderr.write(`[csmm] MCP runtime command failed: ${String(error)}\n`)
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
      if (!systemPrompt) return []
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
      // No live agent: assemble the default preset scope, which is what a new
      // session would receive (tool instruction sections live there).
      const presets = lookup<AgentPresetsApi>(ctx, 'agentPresets')
      const scope = await (async () => {
        try {
          const listed = await presets?.remoteExportList?.()
          const id =
            presetId ??
            listed?.presets.find((row) => row.isDefault)?.id ??
            listed?.presets[0]?.id
          if (!id) return undefined
          return await presets?.acquireScope?.(id)
        } catch {
          return undefined
        }
      })()
      try {
        return await listRegisteredPrompts(
          systemPrompt,
          scope ? { scope: scope.key } : {},
        )
      } finally {
        try {
          await scope?.[Symbol.asyncDispose]?.()
        } catch {
          // releasing a read-only scope must not fail the read
        }
      }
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
      if (record.trusted) trusted.add(record.id)
    }
  } catch {
    // an unreadable global store is reported by the service on first use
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
  })
}

async function acquireSkillScope(
  ctx: HostContext,
): Promise<{ key: unknown; dispose: () => Promise<void> } | undefined> {
  const presets = lookup<AgentPresetsApi>(ctx, 'agentPresets')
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
        // releasing a read-only preset scope must not fail the read
      }
    },
  }
}

function lastContextWindow(ctx: HostContext, workspaceRoot?: string): number | undefined {
  const sessions = lookup<{ list(): Array<{ header?: { cwd?: string } }> }>(ctx, 'sessions')
  const meter = lookup<{ contextPressure(session: unknown): { contextWindow?: number } }>(ctx, 'tokenMeter')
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

/** Known workspaces with a root, sorted by id; the runtime reloads this on every reconcile. */
async function listWorkspaces(
  ctx: HostContext,
): Promise<Array<{ id: string; path: string }>> {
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

/** Global store plus every known workspace store, re-read from disk on each reconcile. */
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
      process.stderr.write(`[csmm] cannot read workspace MCP store: ${String(error)}\n`)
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
