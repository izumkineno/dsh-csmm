import type {
  Command,
  McpHealthSnapshot,
  McpHealthState,
  McpProbeOutcome,
  McpServerRecord,
  Scope,
  ServerSecrets,
} from '../../shared/types'
import { serverKey } from '../../shared/types'
import { isTrustedWorkspace, sameScope } from '../../shared/resolve'
import { McpRuntimeError, toMcpRuntimeError } from './errors'
import { probeServer } from './probe'
import type { McpBackend, McpRuntimeDeps, McpRuntimeDoc } from './types'
import { createSdkBackend } from './backends/sdk'

export interface McpRuntimeOptions {
  deps: McpRuntimeDeps
  backend?: McpBackend
  now?: () => number
}

interface Entry {
  key: string
  server: McpServerRecord
  doc: McpRuntimeDoc
  health: McpHealthState
}

/**
 * MCP runtime for configuration management plus on-demand probing.
 * It never keeps a live client: every probe connects, initializes, lists tools, and closes.
 */
export class McpRuntime {
  private readonly deps: McpRuntimeDeps
  private readonly backend: McpBackend
  private readonly now: () => number
  private readonly entries = new Map<string, Entry>()
  private readonly pending = new Map<string, Promise<McpProbeOutcome>>()
  private docs: McpRuntimeDoc[] = []
  private revision = 0
  private loading: Promise<void> | null = null

  constructor(options: McpRuntimeOptions) {
    this.deps = options.deps
    this.backend = options.backend ?? createSdkBackend()
    this.now = options.now ?? Date.now
  }

  /** Load the current documents; probes are triggered on demand. */
  async start(): Promise<void> {
    await this.refreshDocs()
  }

  stop(): void {
    this.entries.clear()
    this.docs = []
    this.pending.clear()
    this.revision += 1
  }

  dispose(): void {
    this.stop()
  }

  snapshot(): McpHealthSnapshot {
    const health: Record<string, McpHealthState> = {}
    for (const [key, entry] of this.entries) {
      health[key] = copyHealth(entry.health)
    }
    return { health, revision: this.revision }
  }

  /**
   * React to a store write: refresh documents, then invalidate cached health for the
   * affected server. Probing stays on demand, so nothing connects here.
   */
  async handleCommand(command: Command): Promise<void> {
    if (!command.type.startsWith('mcp.')) return
    await this.refreshDocs()
    if (command.type === 'mcp.tools') return
    if (command.type === 'mcp.delete') {
      this.deleteMatching(command.name, command.scope)
      return
    }
    if (command.type === 'mcp.save' || command.type === 'mcp.toggle') {
      const name = command.type === 'mcp.save' ? command.server.name : command.name
      this.resetMatching(name, command.scope)
    }
  }

  /** Probe one configured server; the same server is single-flight. */
  async probe(name: string, scope?: Scope): Promise<McpProbeOutcome> {
    await this.refreshDocs()
    const server = this.findRecord(name, scope)
    if (!server) {
      throw new McpRuntimeError('E_MCP_NOT_FOUND', '未找到 MCP 服务器：' + name)
    }
    const key = serverKey(server, server.name)
    const running = this.pending.get(key)
    if (running) return running
    const current = this.entries.get(key)
    this.setHealth(key, {
      ...(current?.health ?? { toolCount: 0 }),
      health: 'probing',
    })
    const task = this.runProbe(key, server, this.isTrusted(server))
    this.pending.set(key, task)
    try {
      return await task
    } finally {
      this.pending.delete(key)
    }
  }

  private async runProbe(
    key: string,
    server: McpServerRecord,
    trusted: boolean,
  ): Promise<McpProbeOutcome> {
    const at = this.now()
    let secrets: ServerSecrets
    try {
      secrets = await this.deps.loadSecrets(server)
    } catch (error) {
      // The thrown error may embed secret material; never echo its detail into the runtime error.
      const wrapped = new McpRuntimeError('E_MCP_SECRET', '读取 MCP 密钥失败', { cause: error })
      this.recordFailure(key, wrapped, at)
      throw wrapped
    }
    try {
      const outcome = await probeServer({
        server,
        secrets,
        trusted,
        backend: this.backend,
        now: this.now,
      })
      const disabled = server.enabled === false
      if (outcome.status === 'connected') {
        this.setHealth(key, {
          health: disabled ? 'disabled' : 'ready',
          lastProbeAt: at,
          toolCount: outcome.toolCount,
        })
      } else {
        this.setHealth(key, {
          health: disabled ? 'disabled' : 'error',
          lastProbeAt: at,
          toolCount: outcome.toolCount,
          lastError: {
            code: outcome.code ?? 'E_MCP_TRANSPORT',
            message: outcome.message,
            at,
          },
        })
      }
      return outcome
    } catch (error) {
      const runtimeError = toMcpRuntimeError(
        error,
        'E_MCP_TRANSPORT',
        '连接 MCP 服务器失败',
      )
      this.recordFailure(key, runtimeError, at)
      throw runtimeError
    }
  }

  private recordFailure(key: string, error: McpRuntimeError, at: number): void {
    const entry = this.entries.get(key)
    this.setHealth(key, {
      health: entry?.server.enabled === false ? 'disabled' : 'error',
      lastProbeAt: at,
      toolCount: 0,
      lastError: { code: error.code, message: error.message, at },
    })
  }

  private refreshDocs(): Promise<void> {
    if (this.loading) return this.loading
    const task = (async () => {
      const docs = await this.deps.loadDocs()
      this.docs = docs
      const seen = new Set<string>()
      for (const doc of docs) {
        for (const server of doc.doc.servers) {
          const key = serverKey(server, server.name)
          if (seen.has(key)) continue
          seen.add(key)
          const previous = this.entries.get(key)
          this.entries.set(key, {
            key,
            server,
            doc,
            health: nextHealth(previous?.health, server),
          })
        }
      }
      for (const key of [...this.entries.keys()]) {
        if (!seen.has(key)) this.entries.delete(key)
      }
      this.revision += 1
    })()
    this.loading = task
    return task.finally(() => {
      if (this.loading === task) this.loading = null
    })
  }

  private findRecord(name: string, scope?: Scope): McpServerRecord | undefined {
    const matches = [...this.entries.values()].filter((entry) => entry.server.name === name)
    if (scope) {
      return matches.find((entry) => sameScope(serverScopeOf(entry.server), scope))?.server
    }
    return (matches.find((entry) => entry.server.scope === 'global') ?? matches[0])?.server
  }

  private isTrusted(server: McpServerRecord): boolean {
    if (server.scope === 'global') return true
    const globalDoc = this.docs.find((doc) => doc.scope.kind === 'global')
    return globalDoc
      ? isTrustedWorkspace(globalDoc.doc, server.wsId ?? '')
      : false
  }

  private deleteMatching(name: string, scope: Scope): void {
    let changed = false
    for (const [key, entry] of this.entries) {
      if (entry.server.name !== name) continue
      if (!sameScope(serverScopeOf(entry.server), scope)) continue
      this.entries.delete(key)
      changed = true
    }
    if (changed) this.revision += 1
  }

  private resetMatching(name: string, scope: Scope): void {
    for (const [key, entry] of this.entries) {
      if (entry.server.name !== name) continue
      if (!sameScope(serverScopeOf(entry.server), scope)) continue
      this.setHealth(key, {
        health: entry.server.enabled === false ? 'disabled' : 'unknown',
        toolCount: 0,
      })
    }
  }

  private setHealth(key: string, health: McpHealthState): void {
    const entry = this.entries.get(key)
    if (!entry) return
    entry.health = health
    this.revision += 1
  }
}

export function createMcpRuntime(options: McpRuntimeOptions): McpRuntime {
  return new McpRuntime(options)
}

function nextHealth(
  previous: McpHealthState | undefined,
  server: McpServerRecord,
): McpHealthState {
  if (server.enabled === false) {
    return { health: 'disabled', toolCount: previous?.toolCount ?? 0 }
  }
  if (!previous || previous.health === 'disabled') {
    return { health: 'unknown', toolCount: 0 }
  }
  return copyHealth(previous)
}

function copyHealth(health: McpHealthState): McpHealthState {
  return {
    health: health.health,
    toolCount: health.toolCount,
    ...(health.lastProbeAt === undefined ? {} : { lastProbeAt: health.lastProbeAt }),
    ...(health.lastError === undefined
      ? {}
      : { lastError: { ...health.lastError } }),
  }
}

function serverScopeOf(server: McpServerRecord): Scope {
  return server.scope === 'workspace'
    ? { kind: 'workspace', id: server.wsId ?? null }
    : { kind: 'global' }
}
