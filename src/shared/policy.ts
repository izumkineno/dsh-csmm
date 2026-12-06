/** 空组白名单与资源放行判定。 */

import type { GroupRecord } from './types'

/**
 * 白名单：同时表达过滤是否开启。
 *
 * `active` 是唯一事实来源。调用方不得因为 `names` 为空就推断“关闭”：
 * 已激活的白名单即使没有任何名字，含义也是“全部拒绝”。
 */
export interface Allowlist {
  active: boolean
  names: string[]
}

function namesOf(names: Iterable<string>): string[] {
  return [...new Set([...names].filter((name) => name.length > 0))]
}

/**
 * 提示词段是配置集的白名单。没有生效组时不过滤；
 * 生效组没有任何段条目时，所有段都被拦截。
 */
export function sectionAllowlist(group: GroupRecord | null | undefined): Allowlist {
  if (!group) return { active: false, names: [] }
  return {
    active: true,
    names: namesOf(group.items.filter((item) => item.kind === 'section').map((item) => item.name)),
  }
}

/**
 * 工具定义是配置集的白名单。没有生效组时不过滤；
 * 生效组没有任何工具条目时，拒绝全部工具。
 */
export function toolAllowlist(group: GroupRecord | null | undefined): Allowlist {
  if (!group) return { active: false, names: [] }
  return {
    active: true,
    names: namesOf(
      group.items
        .filter((item) => item.kind === 'tool')
        .map((item) => item.name)
        // `run_code` 由宿主保留，会拒绝限制列表。
        .filter((name) => name.length > 0 && name !== 'run_code'),
    ),
  }
}

/** 判断资源是否通过白名单；未激活的白名单放行全部。 */
export function isAllowed(list: Allowlist, name: string): boolean {
  return !list.active || list.names.includes(name)
}
