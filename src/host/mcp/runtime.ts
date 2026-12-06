/** MCP 运行时：配置、健康快照与探测单飞。 */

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
import { probeServer, untrustedProbeOutcome } from './probe'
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
 * 用于配置管理与按需探测的 MCP 运行时。
 * 它从不保留活动客户端：每次探测都连接、初始化、列出工具并关闭。
 */
export class McpRuntime {
  private readonly deps: McpRuntimeDeps
  private readonly backend: McpBackend
  private readonly now: () => number
  private readonly entries = new Map<string, Entry>()
  private readonly pending = new Map<string, Promise<McpProbeOutcome>>()
  private readonly pendingEpoch = new Map<string, number>()
  private readonly epochs = new Map<string, number>()
  private docs: McpRuntimeDoc[] = []
  private revision = 0
  private loading: Promise<void> | null = null

  constructor(options: McpRuntimeOptions) {
    this.deps = options.deps
    this.backend = options.backend ?? createSdkBackend()
    this.now = options.now ?? Date.now
  }

  /** 加载当前文档；探测按需触发。 */
  async start(): Promise<void> {
    await this.refreshDocs()
  }

  stop(): void {
    this.entries.clear()
    this.docs = []
    this.pending.clear()
    this.pendingEpoch.clear()
    this.epochs.clear()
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
   * 响应 store 写入：刷新文档，然后使受影响服务器的缓存健康信息失效。
   * 探测仍按需进行，因此这里不会建立连接。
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

  /** 探测一个已配置服务器；同一服务器同时只允许一次探测。 */
  async probe(name: string, scope?: Scope): Promise<McpProbeOutcome> {
    await this.refreshDocs()
    const server = this.findRecord(name, scope)
    if (!server) {
      throw new McpRuntimeError('E_MCP_NOT_FOUND', '未找到 MCP 服务器：' + name)
    }
    const key = serverKey(server, server.name)
    const epoch = this.epochOf(key)
    const running = this.pending.get(key)
    if (running && this.pendingEpoch.get(key) === epoch) return running
    const current = this.entries.get(key)
    this.setHealth(key, {
      ...(current?.health ?? { toolCount: 0 }),
      health: 'probing',
    })
    const task = this.runProbe(key, server, this.isTrusted(server), epoch)
    this.pending.set(key, task)
    this.pendingEpoch.set(key, epoch)
    try {
      return await task
    } finally {
      if (this.pending.get(key) === task) {
        this.pending.delete(key)
        this.pendingEpoch.delete(key)
      }
    }
  }

  private async runProbe(
    key: string,
    server: McpServerRecord,
    trusted: boolean,
    epoch: number,
  ): Promise<McpProbeOutcome> {
    const at = this.now()
    if (!trusted) {
      const outcome = untrustedProbeOutcome(server)
      this.recordFailure(key, new McpRuntimeError(outcome.code!, outcome.message), at, epoch)
      return outcome
    }
    let secrets: ServerSecrets
    try {
      secrets = await this.deps.loadSecrets(server)
    } catch (error) {
      // 抛出的错误可能包含密钥材料；绝不把其细节回显到运行时错误中。
      const wrapped = new McpRuntimeError('E_MCP_SECRET', '读取 MCP 密钥失败', { cause: error })
      this.recordFailure(key, wrapped, at, epoch)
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
      if (this.epochOf(key) === epoch) {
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
      }
      return outcome
    } catch (error) {
      const runtimeError = toMcpRuntimeError(
        error,
        'E_MCP_TRANSPORT',
        '连接 MCP 服务器失败',
      )
      this.recordFailure(key, runtimeError, at, epoch)
      throw runtimeError
    }
  }

  private recordFailure(
    key: string,
    error: McpRuntimeError,
    at: number,
    epoch: number,
  ): void {
    if (this.epochOf(key) !== epoch) return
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
      this.bumpEpoch(key)
      this.entries.delete(key)
      changed = true
    }
    if (changed) this.revision += 1
  }

  private resetMatching(name: string, scope: Scope): void {
    for (const [key, entry] of this.entries) {
      if (entry.server.name !== name) continue
      if (!sameScope(serverScopeOf(entry.server), scope)) continue
      this.bumpEpoch(key)
      this.setHealth(key, {
        health: entry.server.enabled === false ? 'disabled' : 'unknown',
        toolCount: 0,
      })
    }
  }

  private epochOf(key: string): number {
    return this.epochs.get(key) ?? 0
  }

  private bumpEpoch(key: string): void {
    this.epochs.set(key, this.epochOf(key) + 1)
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
