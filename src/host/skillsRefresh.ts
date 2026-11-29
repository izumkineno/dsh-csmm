import type { AgentLike, MaterializeOptions, WorkspaceRegistryLike } from './materialize'

export interface SkillsRefreshOptions {
  home?: string
  workspaceRegistry?: WorkspaceRegistryLike
  /** cwd of the agent's session, resolved at registration time. */
  cwdOf: (agent: AgentLike) => string | undefined
  /** Registers the agent-scoped skills and returns its disposer. */
  register: (agent: AgentLike, options: MaterializeOptions) => Promise<(() => void) | undefined>
}

interface Tracked {
  ref: WeakRef<AgentLike>
  dispose?: () => void
}

/**
 * Keeps live agents' skill registrations in step with committed store writes.
 *
 * Registration happens per live agent, so without this controller a policy or
 * group write stays invisible until the session's agent is recreated. Every
 * successful write calls `schedule()`; a burst of commits coalesces into one
 * re-registration pass per agent, and passes never overlap.
 */
export class SkillsRefresher {
  private readonly tracked = new Map<string, Tracked>()
  private pending = false
  private running = false
  private sequence = 0

  constructor(private readonly options: SkillsRefreshOptions) {}

  /** Track an agent and the disposer of its current registrations. */
  add(agent: AgentLike, dispose?: () => void): void {
    const key = agent.id === undefined ? `#${++this.sequence}` : String(agent.id)
    this.tracked.set(key, { ref: new WeakRef(agent), ...(typeof dispose === 'function' ? { dispose } : {}) })
  }

  /** Re-register every tracked agent once, coalescing bursts of writes. */
  schedule(): void {
    this.pending = true
    if (this.running) return
    this.running = true
    void this.run()
  }

  /** One immediate pass; exposed for tests and explicit refresh paths. */
  async refreshAll(): Promise<void> {
    for (const [key, entry] of [...this.tracked]) {
      const agent = entry.ref.deref()
      if (!agent) {
        this.tracked.delete(key)
        continue
      }
      try {
        if (typeof entry.dispose === 'function') entry.dispose()
      } catch {
        // an already-disposed registration must not stop the pass
      }
      entry.dispose = undefined
      let dispose: (() => void) | undefined
      try {
        const cwd = this.options.cwdOf(agent)
        dispose = await this.options.register(agent, {
          ...(this.options.home === undefined ? {} : { home: this.options.home }),
          ...(this.options.workspaceRegistry === undefined ? {} : { workspaceRegistry: this.options.workspaceRegistry }),
          ...(cwd === undefined ? {} : { cwd }),
        })
      } catch {
        dispose = undefined
      }
      entry.dispose = typeof dispose === 'function' ? dispose : undefined
    }
  }

  private async run(): Promise<void> {
    try {
      while (this.pending) {
        this.pending = false
        try {
          await this.refreshAll()
        } catch {
          // refresh is best-effort; the next committed write retries
        }
      }
    } finally {
      this.running = false
    }
  }
}
