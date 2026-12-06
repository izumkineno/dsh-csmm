/** 只暴露状态的上下文，配合选择器使用。 */

import { createContext, useContext, useMemo, type ReactNode } from 'react'
import type { AppState, CatalogState, SessionState, UiState, WriteState } from './types'
import type { GroupsState } from '../../features/groups/state'
import type { McpState } from '../../features/mcp/state'
import type { PreviewState } from '../../features/preview/state'
import type { PromptsState } from '../../features/prompts/state'
import type { SkillsState } from '../../features/skills/state'

const SessionContext = createContext<SessionState | null>(null)
const CatalogContext = createContext<CatalogState | null>(null)
const PromptsContext = createContext<PromptsState | null>(null)
const SkillsContext = createContext<SkillsState | null>(null)
const McpContext = createContext<McpState | null>(null)
const GroupsContext = createContext<GroupsState | null>(null)
const PreviewContext = createContext<PreviewState | null>(null)
const UiContext = createContext<UiState | null>(null)
const WriteContext = createContext<WriteState | null>(null)

function required<T>(value: T | null, name: string): T {
  if (!value) throw new Error(`${name} 必须在 StateProvider 内使用`)
  return value
}

export function StateProvider({ state, children }: { state: AppState; children: ReactNode }) {
  return (
    <SessionContext.Provider value={state.session}>
      <CatalogContext.Provider value={state.catalog}>
        <PromptsContext.Provider value={state.prompts}>
          <SkillsContext.Provider value={state.skills}>
            <McpContext.Provider value={state.mcp}>
              <GroupsContext.Provider value={state.groups}>
                <PreviewContext.Provider value={state.preview}>
                  <UiContext.Provider value={state.ui}>
                    <WriteContext.Provider value={state.write}>{children}</WriteContext.Provider>
                  </UiContext.Provider>
                </PreviewContext.Provider>
              </GroupsContext.Provider>
            </McpContext.Provider>
          </SkillsContext.Provider>
        </PromptsContext.Provider>
      </CatalogContext.Provider>
    </SessionContext.Provider>
  )
}

export function useSession(): SessionState {
  return required(useContext(SessionContext), 'useSession')
}

export function useCatalog(): CatalogState {
  return required(useContext(CatalogContext), 'useCatalog')
}

export function usePrompts(): PromptsState {
  return required(useContext(PromptsContext), 'usePrompts')
}

export function useSkills(): SkillsState {
  return required(useContext(SkillsContext), 'useSkills')
}

export function useMcp(): McpState {
  return required(useContext(McpContext), 'useMcp')
}

export function useGroups(): GroupsState {
  return required(useContext(GroupsContext), 'useGroups')
}

export function usePreview(): PreviewState {
  return required(useContext(PreviewContext), 'usePreview')
}

export function useUi(): UiState {
  return required(useContext(UiContext), 'useUi')
}

export function useWrite(): WriteState {
  return required(useContext(WriteContext), 'useWrite')
}

export function useSessionSelector<T>(selector: (state: SessionState) => T): T {
  const value = useSession()
  return useMemo(() => selector(value), [selector, value])
}

export function useCatalogSelector<T>(selector: (state: CatalogState) => T): T {
  const value = useCatalog()
  return useMemo(() => selector(value), [selector, value])
}

export function usePromptsSelector<T>(selector: (state: PromptsState) => T): T {
  const value = usePrompts()
  return useMemo(() => selector(value), [selector, value])
}

export function useSkillsSelector<T>(selector: (state: SkillsState) => T): T {
  const value = useSkills()
  return useMemo(() => selector(value), [selector, value])
}

export function useMcpSelector<T>(selector: (state: McpState) => T): T {
  const value = useMcp()
  return useMemo(() => selector(value), [selector, value])
}

export function useGroupsSelector<T>(selector: (state: GroupsState) => T): T {
  const value = useGroups()
  return useMemo(() => selector(value), [selector, value])
}

export function usePreviewSelector<T>(selector: (state: PreviewState) => T): T {
  const value = usePreview()
  return useMemo(() => selector(value), [selector, value])
}

export function useUiSelector<T>(selector: (state: UiState) => T): T {
  const value = useUi()
  return useMemo(() => selector(value), [selector, value])
}

export function useWriteSelector<T>(selector: (state: WriteState) => T): T {
  const value = useWrite()
  return useMemo(() => selector(value), [selector, value])
}
