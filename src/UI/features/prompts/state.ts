/** 提示词页局部状态。 */

import type { SectionKind } from '../../../shared/types'

export type PromptFilter = 'all' | 'custom' | 'section' | 'context' | 'tool'

export type PromptDetailKind = Exclude<SectionKind, 'mcp-section'> | 'tool'

export type PromptSelection =
  | { kind: PromptDetailKind; name: string }
  | { kind: 'custom'; id: string }

export interface CustomDraft {
  name: string
  text: string
}

export interface PromptsState {
  selected: PromptSelection | null
  query: string
  filter: PromptFilter
  draft: CustomDraft | null
  /** 宿主快照里的停用提示词段；预览与列表共用。 */
  disabled: string[]
}

export function createInitialPromptsState(): PromptsState {
  return { selected: null, query: '', filter: 'all', draft: null, disabled: [] }
}
