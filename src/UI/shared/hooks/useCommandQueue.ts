/** 取当前作用域/工作区的写命令入口。 */

import { useCallback, useMemo } from 'react'
import type { CommandInput, Scope } from '../../../shared/types'
import type { CommandResult } from '../../app/state/types'
import { useCommandQueueContext } from '../../app/CommandQueueProvider'
import { useSession, useWriteSelector } from '../../app/state/StateContext'
import { selectWritePending } from '../../app/state/selectors'

export interface RunCommandOptions {
  scope?: Scope
  workspaceRoot?: string
  continueOnError?: boolean
}

export interface CommandQueueApi {
  run(commands: CommandInput[], options?: RunCommandOptions): Promise<CommandResult>
  pending: boolean
}

/** 写命令入口：默认使用当前作用域与当前工作区路径，调用点仍可显式覆盖。 */
export function useCommandQueue(): CommandQueueApi {
  const queue = useCommandQueueContext()
  const session = useSession()
  const pendingCount = useWriteSelector(selectWritePending)
  const scope = session.scope
  const workspaces = session.workspaces

  const run = useCallback(
    (commands: CommandInput[], options: RunCommandOptions = {}) => {
      const targetScope = options.scope ?? scope
      const workspaceRoot =
        options.workspaceRoot ??
        (targetScope.kind === 'workspace'
          ? workspaces.find((workspace) => workspace.id === targetScope.id)?.path
          : undefined)
      return queue.run(
        commands,
        { scope: targetScope, workspaceRoot },
        { continueOnError: options.continueOnError },
      )
    },
    [queue, scope, workspaces],
  )

  return useMemo(() => ({ run, pending: pendingCount > 0 }), [run, pendingCount])
}
