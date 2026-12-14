/** 串行写命令队列：单飞、错误归一与 revision 注入。 */

import type { Bootstrap, CommandInput, Scope, Snapshot } from '../../shared/types'
import { formatHostError } from '../../shared/lib/errors'
import { scopeKey } from '../shared/lib/scope'
import type { CommandResult } from './state/types'

export interface CommandQueueHost {
  send(command: CommandInput, workspaceRoot?: string): Promise<void>
  load(scope: Scope, workspaceRoot?: string): Promise<Bootstrap>
  snapshot(): Promise<Snapshot>
}

export interface CommandQueueRuntime {
  host: CommandQueueHost
  /** 创建队列时的作用域键；之后由 provider 在作用域变化时调用 setScopeKey。 */
  initialScopeKey: string
  onStarted?: () => void
  onFinished?: (result: CommandResult) => void
  onSnapshot?: (snapshot: Snapshot, scope: Scope) => void
  onRefreshError?: (message: string) => void
  onError?: (message: string) => void
}

export interface CommandRunContext {
  scope: Scope
  workspaceRoot?: string
}

export interface CommandRunOptions {
  continueOnError?: boolean
}

export interface CommandQueue {
  run(
    commands: CommandInput[],
    context: CommandRunContext,
    options?: CommandRunOptions,
  ): Promise<CommandResult>
  /** 队列持有当前作用域键；异步完成后用它判断作用域是否已经切换。 */
  setScopeKey(key: string): void
  /** 宿主适配器固定时可不调用；开发热替换或测试替身可随时更新。 */
  setHost(host: CommandQueueHost): void
}

/** 失败命令统一用共享目录文案并保留错误码。 */
function describeCommandError(error: unknown): string {
  return formatHostError(error)
}

/**
 * 单一串行写队列：同一 App 内所有写命令按调用顺序执行，后一条在前一条结束（成功或失败）后
 * 才开始。全部命令结束后，只在作用域未变时重新读取快照；作用域切换后的迟到刷新被丢弃。
 */
export function createCommandQueue(runtime: CommandQueueRuntime): CommandQueue {
  let tail: Promise<unknown> = Promise.resolve()
  let host = runtime.host
  let currentScopeKey = runtime.initialScopeKey

  async function execute(
    commands: CommandInput[],
    context: CommandRunContext,
    options: CommandRunOptions,
  ): Promise<CommandResult> {
    const result: CommandResult = { applied: 0, failed: [], scopeChanged: false }
    // 每次 run 只允许一个终态回调：onFinished 与 onError 都会让父级把 write/pending
    // 减一，两个都调用会把并发 run 的 pending 提前减掉。超时与异常路径也必须落到
    // 其中一个回调上，否则 pending 永远不回零。
    let settled = false
    const finish = (): void => {
      if (settled) return
      settled = true
      runtime.onFinished?.(result)
    }
    const fail = (message: string): void => {
      if (settled) return
      settled = true
      runtime.onError?.(message)
    }

    try {
      const key = scopeKey(context.scope)

      for (let index = 0; index < commands.length; index += 1) {
        const command = commands[index]
        try {
          await host.send(command, context.workspaceRoot)
          result.applied += 1
        } catch (error) {
          result.failed.push({ index, command, error: describeCommandError(error) })
          if (!options.continueOnError) break
        }
      }

      if (currentScopeKey !== key) {
        result.scopeChanged = true
        return result
      }

      try {
        await host.load(context.scope, context.workspaceRoot)
        const snapshot = await host.snapshot()
        if (currentScopeKey !== key) {
          result.scopeChanged = true
          return result
        }
        runtime.onSnapshot?.(snapshot, context.scope)
      } catch (error) {
        runtime.onRefreshError?.(formatHostError(error))
      }

      return result
    } catch (error) {
      fail(formatHostError(error))
      throw error
    } finally {
      finish()
    }
  }

  return {
    run(commands, context, options = {}) {
      runtime.onStarted?.()
      const task = () => execute(commands, context, options)
      const next = tail.then(task, task)
      tail = next.then(
        () => undefined,
        () => undefined,
      )
      return next
    },
    setScopeKey(key) {
      currentScopeKey = key
    },
    setHost(nextHost) {
      host = nextHost
    },
  }
}
