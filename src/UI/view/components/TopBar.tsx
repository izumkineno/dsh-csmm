import { useAppViewModel } from '../../viewmodel/useAppViewModel'

export default function TopBar() {
  const { state, actions } = useAppViewModel()
  return (
    <header className="topbar">
      <h1>提示词、技能与 MCP</h1>
      <span className="tag-draft">{state.copy.appTag}</span>
      <span className="spacer"></span>
      <button className="btn" data-store-locks onClick={() => actions.openStoreLocks()}>存储锁</button>
      <span className="hint">{state.copy.scopeHint}</span>
    </header>
  )
}
