/** 配置集共享结构与生效后果描述。 */

import type { GroupItemRecord } from './types'

/** UI Group 与宿主 GroupRecord 共用的最小形状。 */
export interface GroupLike {
  items: GroupItemRecord[]
}

/**
 * 构造 group.activate 发送的 GroupRecord。
 * 保留其余字段（id/scope/enabled/name），让激活只替换条目列表；
 * 工具条目本身就是白名单，不需要额外标志。
 */
export function buildActivationGroup<G extends GroupLike>(
  group: G,
  items: GroupItemRecord[],
): G {
  return {
    ...group,
    items: items.map((item) => ({ kind: item.kind, name: item.name })),
  } as G
}

export interface ActivationImpact {
  sections: number
  tools: number
  emptyGroup: boolean
  noSections: boolean
  noTools: boolean
}

/** 描述激活配置集会造成的破坏性影响。 */
export function activationImpact(group: GroupLike): ActivationImpact {
  const sections = group.items.filter((item) => item.kind === 'section').length
  const tools = group.items.filter((item) => item.kind === 'tool').length
  return {
    sections,
    tools,
    emptyGroup: group.items.length === 0,
    noSections: sections === 0,
    noTools: tools === 0,
  }
}
