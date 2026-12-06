/** 提示词写命令：自定义条目保存、启停与删除。 */

import type { CommandInput, CustomPromptRecord, Scope } from '../../../shared/types'

/** custom.save 只带记录本身；scope 单独给，宿主按它落盘。 */
export function saveCustomCommand(scope: Scope, custom: CustomPromptRecord): CommandInput {
  return {
    type: 'custom.save',
    scope: { ...scope },
    custom: { ...custom, scope: { ...custom.scope } },
  }
}

export function toggleCustomCommand(scope: Scope, id: string): CommandInput {
  return { type: 'custom.toggle', scope: { ...scope }, id }
}

export function deleteCustomCommand(scope: Scope, id: string): CommandInput {
  return { type: 'custom.delete', scope: { ...scope }, id }
}
