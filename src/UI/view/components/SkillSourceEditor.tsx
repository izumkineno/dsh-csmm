import type { DshSkillDetail, SkillSourceBackup, SkillSourceState } from '../../contracts'

/** 历史版本列表的展示状态；由 SkillPane 负责加载。 */
export interface SkillBackupListState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  backups: SkillSourceBackup[]
  error?: string | null
}

interface SkillSourceEditorProps {
  detail: DshSkillDetail
  state: SkillSourceState
  onChange: (text: string) => void
  onSave: () => void
  onReload: () => void
  backupState?: SkillBackupListState
  /** 等待二次确认的备份文件名。 */
  pendingRestore?: string | null
  /** 上次恢复失败的可展示原因。 */
  restoreError?: string | null
  onLoadBackups?: () => void
  onAskRestore?: (file: string) => void
  onCancelRestore?: () => void
  onConfirmRestore?: (file: string) => void
  /** 重新载入前是否显示会丢失本地编辑的二次确认。 */
  reloadReview?: boolean
  /** 重新载入入口；未提供时回退到 onReload。 */
  onAskReload?: () => void
  onCancelReload?: () => void
  onConfirmReload?: () => void
  /** 复制结果等轻提示；不改变编辑器状态。 */
  onNotify?: (message: string) => void
}

const STATUS_LABEL: Record<SkillSourceState['status'], string> = {
  idle: '等待读取',
  loading: '正在读取源文件…',
  ready: '已读取源文件',
  saving: '正在保存…',
  saved: '已保存',
  error: '读取或保存失败',
  conflict: '源文件已在磁盘上变化',
}

function backupTime(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}

/** DSH 工作区源文件编辑器：文本唯一来源是视图模型的 sourceState.raw。 */
export default function SkillSourceEditor({
  detail,
  state,
  onChange,
  onSave,
  onReload,
  backupState,
  pendingRestore,
  restoreError,
  onLoadBackups,
  onAskRestore,
  onCancelRestore,
  onConfirmRestore,
  reloadReview,
  onAskReload,
  onCancelReload,
  onConfirmReload,
  onNotify,
}: SkillSourceEditorProps) {
  const raw = state.raw ?? ''
  const dirty = state.raw !== undefined && detail.raw !== undefined && state.raw !== detail.raw
  const busy = state.status === 'saving' || state.status === 'loading'
  const requestReload = onAskReload ?? onReload
  const copyMine = () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
      onNotify?.('复制失败，请手动选中文本复制')
      return
    }
    void navigator.clipboard.writeText(raw).then(
      () => onNotify?.('已复制我的版本'),
      () => onNotify?.('复制失败，请手动选中文本复制'),
    )
  }
  return (
    <div className="skill-source" data-dshsource-pane data-name={detail.name}>
      <div className="source-toolbar">
        <span className="source-path">{detail.path ?? '（源文件路径不可用）'}</span>
        <span className={'chip source-status status-' + state.status} data-dshsource-status={state.status}>
          {STATUS_LABEL[state.status]}
        </span>
        <span className="grow"></span>
        <button className="btn small" data-dshsource-reload disabled={busy} onClick={requestReload}>重新载入</button>
        <button className="btn primary small" data-dshsource-save
          disabled={!dirty || busy || state.status === 'conflict'} onClick={onSave}>保存源文件</button>
      </div>
      {state.status === 'conflict' && (
        <div className="source-conflict" data-dshsource-conflict={state.conflictSha ?? ''}>
          <div>源文件已被其他操作修改{state.conflictSha ? '（当前 ' + state.conflictSha.slice(0, 12) + '…）' : ''}；为避免覆盖，请先重新载入。</div>
          <div>
            <button className="btn small" data-dshsource-conflict-copy onClick={copyMine}>复制我的版本</button>
            <button className="btn small" data-dshsource-conflict-reload onClick={requestReload}>重新载入最新</button>
          </div>
        </div>
      )}
      {reloadReview && (
        <div className="source-confirm" data-dshsource-reload-review>
          重新载入会丢弃编辑器中尚未保存的内容，并读取磁盘上的最新版本；建议先复制我的版本。
          <span className="grow"></span>
          <button className="btn small" data-dshsource-reload-cancel onClick={onCancelReload}>取消</button>
          <button className="btn primary small" data-dshsource-reload-ok onClick={onConfirmReload}>确认重新载入</button>
        </div>
      )}
      {state.status === 'error' && state.error && (
        <div className="source-error">保存失败：{state.error}</div>
      )}
      <textarea className="skill-source-text" value={raw} readOnly={busy}
        aria-label="SKILL.md 源文件" data-dshsource-input
        onChange={(e) => onChange(e.target.value)} />
      <div className="note" data-dshsource-note>保存后当前会话已加载的正文不会自动刷新，重开会话后读取新正文；保存前会做并发校验并备份旧文件。</div>
      {backupState && (
        <div className="source-history" data-dshsource-history>
          <div className="source-history-head">
            <span className="group-label">历史版本</span>
            <span className="grow"></span>
            <button className="btn small" data-dshsource-history-refresh
              disabled={backupState.status === 'loading'} onClick={onLoadBackups}>刷新</button>
          </div>
          {backupState.status === 'loading' && (
            <div className="note" data-dshsource-history-loading>正在读取历史版本…</div>
          )}
          {backupState.status === 'error' && (
            <div className="source-error" data-dshsource-history-error>
              {backupState.error ?? '读取历史版本失败'}
              <button className="btn small" data-dshsource-history-retry onClick={onLoadBackups}>重试</button>
            </div>
          )}
          {backupState.status === 'ready' && backupState.error && (
            <div className="note" data-dshsource-history-warning>部分历史版本不可读：{backupState.error}</div>
          )}
          {backupState.status === 'ready' && backupState.backups.length === 0 && (
            <div className="note" data-dshsource-history-empty>还没有历史版本；保存源文件后旧版本会出现在这里。</div>
          )}
          {backupState.status === 'ready' && backupState.backups.map((backup) => (
            <div className="source-history-row" key={backup.file} data-dshsource-backup={backup.file}>
              <span className="source-history-time">{backupTime(backup.modifiedAt)}</span>
              <span className="source-history-meta">{backup.bytes} B · {backup.contentSha256Prefix}…</span>
              <button className="btn small" data-dshsource-restore={backup.file}
                onClick={() => onAskRestore?.(backup.file)}>恢复</button>
            </div>
          ))}
          {pendingRestore && (
            <div className="source-confirm" data-dshsource-restore-confirm={pendingRestore}>
              将用历史版本 {pendingRestore} 覆盖当前源文件；若内容不同，当前内容会先写成新的历史版本。
              <span className="grow"></span>
              <button className="btn small" data-dshsource-restore-cancel onClick={onCancelRestore}>取消</button>
              <button className="btn primary small" data-dshsource-restore-ok
                onClick={() => onConfirmRestore?.(pendingRestore)}>确认恢复</button>
            </div>
          )}
          {restoreError && (
            <div className="source-error" data-dshsource-restore-error>恢复失败：{restoreError}</div>
          )}
        </div>
      )}
    </div>
  )
}
