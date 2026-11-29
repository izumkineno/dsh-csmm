import { useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent } from 'react'
import { useAppViewModel } from '../../viewmodel/useAppViewModel'

export default function ScopeRail() {
  const { state, actions } = useAppViewModel()
  const [revokeFor, setRevokeFor] = useState<string | null>(null)
  const [revoking, setRevoking] = useState<string | null>(null)
  const { workspaces } = state.meta
  const countOf = (kind: 'global' | 'workspace', id?: string): number =>
    state.groups.filter((g) => g.scope.kind === kind && (id === undefined || g.scope.id === id)).length +
    state.customs.filter((c) => c.scope.kind === kind && (id === undefined || c.scope.id === id)).length
  const openTrust = (e: ReactMouseEvent, wsId: string) => {
    e.stopPropagation()
    actions.openModal({ type: 'workspaceTrust', wsId })
  }
  return (
    <>
      <button className={'scope-item' + (state.scope.kind === 'global' ? ' active' : '')}
        data-scope="global" aria-current={state.scope.kind === 'global' ? 'true' : undefined}
        onClick={() => actions.setScope({ kind: 'global', id: null })}>
        <span className="ico">◍</span><span className="label">全局<small>所有工作区都生效</small></span>
        <span className="badge">{countOf('global')}</span>
      </button>
      <div className="rail-sec">工作区 <span className="count">{workspaces.length}</span></div>
      {workspaces.map((w) => {
        const wActive = state.scope.kind === 'workspace' && state.scope.id === w.id
        const untrusted = w.trusted === false
        const open = () => actions.setScope({ kind: 'workspace', id: w.id })
        return (
          <div key={w.id} className={'scope-item' + (wActive ? ' active' : '')}
            data-scope="workspace" data-id={w.id} title={w.path}
            role="button" tabIndex={0}
            aria-current={wActive ? 'true' : undefined}
            onClick={open}
            onKeyDown={(e: ReactKeyboardEvent) => {
              if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open() }
            }}>
            <span className="ico">▤</span><span className="label">{w.title}<small>{w.path}</small></span>
            {w.current && <span className="tag tag-current" title="当前工作目录">当前</span>}
            {untrusted && <span className="tag tag-warn" title="尚未信任此工作区">未信任</span>}
            {untrusted && (
              <button type="button" className="btn tiny" data-trust-open
                title="打开信任确认，不切换当前作用域"
                onClick={(e) => openTrust(e, w.id)}>信任</button>
            )}
            {!untrusted && revokeFor === w.id && (
              <span className="source-confirm" data-trust-revoke-box
                onClick={(e) => e.stopPropagation()}>
                <span>撤销后此工作区进入受限模式。</span>
                <button type="button" className="btn tiny danger" data-trust-revoke-confirm
                  disabled={revoking === w.id}
                  onClick={(e) => {
                    e.stopPropagation()
                    setRevoking(w.id)
                    void actions.revokeWorkspaceTrust(w.id).then(
                      (ok) => { setRevoking(null); if (ok) setRevokeFor(null) },
                      () => setRevoking(null),
                    )
                  }}>{revoking === w.id ? '撤销中…' : '确认撤销'}</button>
                <button type="button" className="btn tiny" data-trust-revoke-cancel
                  disabled={revoking === w.id}
                  onClick={(e) => { e.stopPropagation(); setRevokeFor(null) }}>取消</button>
              </span>
            )}
            {w.trusted === true && revokeFor !== w.id && (
              <button type="button" className="btn tiny" data-trust-revoke
                title="撤销信任不删除数据；该工作区将进入受限模式"
                onClick={(e) => { e.stopPropagation(); setRevokeFor(w.id) }}>撤销信任</button>
            )}
            <span className="badge">{countOf('workspace', w.id)}</span>
          </div>
        )
      })}
    </>
  )
}
