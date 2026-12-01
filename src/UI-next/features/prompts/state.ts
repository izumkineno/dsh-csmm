import type { SectionKind } from '../../../shared/types'

export type PromptDetailKind = Exclude<SectionKind, 'mcp-section'>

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
  draft: CustomDraft | null
  /** 宿主快照里的停用提示词段；预览与列表共用。 */
  disabled: string[]
}

export function createInitialPromptsState(): PromptsState {
  return { selected: null, query: '', draft: null, disabled: [] }
}
