import { AppShell } from './AppShell'
import { selectUiTab } from './state/selectors'
import { useUiSelector } from './state/StateContext'
import { GroupsPage } from '../features/groups/GroupsPage'
import { McpPage } from '../features/mcp/McpPage'
import { PromptsPage } from '../features/prompts/PromptsPage'
import { SkillsPage } from '../features/skills/SkillsPage'

function CurrentPage() {
  const tab = useUiSelector(selectUiTab)
  switch (tab) {
    case 'prompt':
      return <PromptsPage />
    case 'skill':
      return <SkillsPage />
    case 'mcp':
      return <McpPage />
    case 'manage':
      return <GroupsPage />
  }
}

export function NextApp() {
  return (
    <AppShell>
      <CurrentPage />
    </AppShell>
  )
}
