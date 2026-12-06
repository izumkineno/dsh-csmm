/** 自定义提示词校验、ID 与编辑辅助。 */

import type { CustomPromptRecord, Scope } from '../../../shared/types'

export const CUSTOM_TITLE_MAX = 80
export const CUSTOM_FALLBACK_TITLE = '未命名自定义'

/** 时间戳 + 随机后缀，避免同一毫秒内连续新建时撞 id。 */
export function customPromptId(now: number = Date.now()): string {
  return 'custom-' + now.toString(36) + '-' + Math.random().toString(36).slice(2, 8)
}

export function defaultCustomTitle(existing: CustomPromptRecord[], scope: Scope): string {
  const count = existing.filter(
    (entry) => entry.scope.kind === scope.kind && (entry.scope.id ?? null) === (scope.id ?? null),
  ).length
  return '自定义 ' + (count + 1)
}

export interface CustomPromptInput {
  title: string
  text: string
}

/** 返回中文错误；空数组表示可保存。 */
export function validateCustomPrompt(
  input: CustomPromptInput,
  existing: CustomPromptRecord[],
  currentId?: string,
): string[] {
  const errors: string[] = []
  const title = input.title.trim()
  if (!title) errors.push('请填写标题')
  else if (title.length > CUSTOM_TITLE_MAX)
    errors.push('标题不能超过 ' + CUSTOM_TITLE_MAX + ' 个字符')
  else if (
    existing.some(
      (entry) => entry.id !== currentId && entry.title.trim().toLowerCase() === title.toLowerCase(),
    )
  ) {
    errors.push('同作用域已有同名自定义提示词')
  }
  return errors
}

export function buildCustomPrompt(
  scope: Scope,
  input: CustomPromptInput,
  id: string = customPromptId(),
): CustomPromptRecord {
  return {
    id,
    title: input.title.trim() || CUSTOM_FALLBACK_TITLE,
    scope: { ...scope },
    text: input.text,
  }
}

/** 编辑只改标题与正文；id、作用域与启用状态保持原值。 */
export function updateCustomPrompt(
  base: CustomPromptRecord,
  input: CustomPromptInput,
): CustomPromptRecord {
  return {
    ...base,
    scope: { ...base.scope },
    title: input.title.trim() || CUSTOM_FALLBACK_TITLE,
    text: input.text,
  }
}
