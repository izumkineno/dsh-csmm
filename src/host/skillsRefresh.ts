/** DSH 技能注册表刷新与影子策略。 */

import type { AgentLike, MaterializeOptions, WorkspaceRegistryLike } from './materialize'

export interface SkillsRefreshOptions {
  home?: string
  workspaceRegistry?: WorkspaceRegistryLike
  /** agent 会话的 cwd，在注册时解析。 */
  cwdOf: (agent: AgentLike) => string | undefined
  /** 注册 agent 作用域技能并返回其释放器。 */
  register: (agent: AgentLike, options: MaterializeOptions) => Promise<(() => void) | undefined>
}

interface Tracked {
  ref: WeakRef<AgentLike>
  dispose?: () => void
}

/**
 * 让活动 agent 的技能注册与已提交 store 写入保持同步。
 *
 * 注册按活动 agent 进行，因此没有这个控制器时，策略或配置集写入要等会话的
 * agent 重建后才可见。每次成功写入调用 `schedule()`；突发提交按 agent 合并为
 * 一次重新注册，且各次执行不重叠。
 */
export class SkillsRefresher {
  private readonly tracked = new Map<string, Tracked>()
  private pending = false
  private running = false
  private sequence = 0

  constructor(private readonly options: SkillsRefreshOptions) {}

  /** 跟踪一个 agent 及其当前注册的释放器。 */
  add(agent: AgentLike, dispose?: () => void): void {
    const key = agent.id === undefined ? `#${++this.sequence}` : String(agent.id)
    this.tracked.set(key, { ref: new WeakRef(agent), ...(typeof dispose === 'function' ? { dispose } : {}) })
  }

  /** 对每个被跟踪 agent 重新注册一次，合并突发写入。 */
  schedule(): void {
    this.pending = true
    if (this.running) return
    this.running = true
    void this.run()
  }

  /** 立即执行一次；用于测试和显式刷新路径。 */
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
        // 已释放的注册不得中断本轮执行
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
          // 刷新是尽力而为；下一次已提交写入会重试
        }
      }
    } finally {
      this.running = false
    }
  }
}
