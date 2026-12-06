/** 配置集写命令：保存、启停、删除与生效切换。 */

import type { CommandInput, GroupItemRecord, GroupRecord, Scope } from '../../../shared/types'
import { buildActivationGroup } from '../../../shared/group'

export function groupSaveCommand(
  scope: Scope,
  group: GroupRecord,
  name: string,
  items: GroupItemRecord[],
): CommandInput {
  return {
    type: 'group.save',
    scope,
    name,
    group: { ...group, name, items: items.map((item) => ({ kind: item.kind, name: item.name })) },
  }
}

export function groupActivateCommand(
  scope: Scope,
  group: GroupRecord,
  name: string,
  items: GroupItemRecord[],
): CommandInput {
  const named = { ...group, name, items }
  return {
    type: 'group.activate',
    scope,
    name,
    group: buildActivationGroup(named, named.items),
  }
}

export function groupDeleteCommand(scope: Scope, id: string): CommandInput {
  return { type: 'group.delete', scope, id }
}

export function groupInheritCommand(scope: Scope): CommandInput {
  return { type: 'group.inherit', scope }
}

export function groupNoneCommand(scope: Scope): CommandInput {
  return { type: 'group.none', scope }
}

export function skillPolicyCommand(
  scope: Scope,
  entry: { name: string; source: string; state: 'on' | 'off' },
  cwd?: string,
): CommandInput {
  return {
    type: 'skill.policy',
    scope,
    name: entry.name,
    source: entry.source,
    state: entry.state,
    ...(scope.kind === 'workspace' && cwd ? { cwd } : {}),
  }
}
