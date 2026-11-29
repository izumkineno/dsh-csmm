import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { DSH_SOURCE_LABEL, dshSkillLockedLabel, type CopiedSkillOrigin, type DshSkill, type DshSkillDetail, type Meta, type Scope, type Skill, type SkillCatalogState, type SkillDraft, type SkillTextState } from '../../contracts'
import { sameScope, scopeCrumb, skillStorageLocation } from '../../model/selectors'
import { formatHostError } from '../../model/hostErrors'
import { useAppViewModel } from '../../viewmodel/useAppViewModel'
import Markdown from './Markdown'
import GroupStatus from './GroupStatus'
import SkillEditor from './SkillEditor'
import SkillSourceEditor, { type SkillBackupListState } from './SkillSourceEditor'

function formatCopiedAt(at: string): string {
  const date = new Date(at)
  return Number.isNaN(date.getTime()) ? at : date.toLocaleString()
}

/** 复制副本的来源行；放在 meta-grid 的 dl 内。 */
export function SkillCopyMeta({ copiedFrom }: { copiedFrom: CopiedSkillOrigin }) {
  return (
    <>
      <dt>复制来源</dt>
      <dd data-skill-copied-from>
        复制自 {copiedFrom.from === 'global' ? '全局' : '工作区'} DSH 技能 {copiedFrom.name}
        <span className="muted"> · {formatCopiedAt(copiedFrom.at)}</span>
        {copiedFrom.source ? <span className="muted"> · 源 {copiedFrom.source}</span> : null}
        {copiedFrom.sha256 ? <span className="muted"> · 上游 SHA-256 {copiedFrom.sha256.slice(0, 12)}…</span> : null}
      </dd>
    </>
  )
}

/** 复制副本不是实时跟随上游；常驻在插件技能详情。 */
export function SkillCopyNote() {
  return (
    <div className="note" data-skill-copy-note>
      副本是复制时的快照，不随上游更新；上面的上游 SHA-256 只用于核对复制时的源版本，副本不保留后续校验链。
    </div>
  )
}

/** DSH 策略提交后的真实生效语义：宿主即时重注册，不需要重开会话。 */
export const DSH_POLICY_NOTE = '策略已保存；宿主重注册存活 agent，模型下一轮按新策略；已加载正文不撤回；无需刷新页面。'

/** 插件技能正文按需读取；快照只有元数据与 token 估算。 */
export function SkillSnapshotNote() {
  return (
    <div className="note" data-skill-snapshot-note>
      技能正文不随 bootstrap 快照下发；打开详情或复制生效内容时才按需读取。仍不要把密钥/内部凭据写进技能正文。
    </div>
  )
}

/** 插件技能正文的加载/失败状态；加载失败必须显式重试，不能渲染成空正文。 */
export function SkillTextStatusNote({ status, onRetry }: { status?: SkillTextState; onRetry: () => void }) {
  if (status?.status === 'error') {
    return (
      <div className="note" data-skill-text-error>
        读取技能正文失败：{status.error || '未知错误'}
        <button className="btn small" data-skill-text-retry onClick={onRetry}>重试</button>
      </div>
    )
  }
  return <div className="note" data-skill-text-loading>正在读取技能正文…</div>
}

/** 编辑继承来的全局定义时，保存落点是当前工作区覆盖，而不是全局。 */
export function SkillForkNote(props: { onSaveGlobal?: () => void }) {
  return (
    <div className="note" data-skill-fork-note>
      这是继承自全局定义的技能；保存会在当前工作区创建覆盖，全局与其他工作区不变。
      {props.onSaveGlobal
        ? <>要改全局可直接点<button className="btn small" data-skill-fork-global onClick={props.onSaveGlobal}>改为全局保存</button>，或切到全局作用域后保存。</>
        : '要改全局请切到全局作用域。'}
    </div>
  )
}

/** 停用策略是否真的在 DSH 注册表里生成了不可调用的停用影子。 */
export function DshShadowDiagnosis({ dsh, catalog }: { dsh: DshSkill; catalog: SkillCatalogState }) {
  if (dsh.policy !== 'off') return null
  const shadowState = catalog.status !== 'ready'
    ? 'unknown'
    : catalog.result?.shadows?.some((shadow) => shadow.name === dsh.name)
      ? 'present'
      : 'missing'
  const message = shadowState === 'present'
    ? '已确认宿主生成停用影子；模型不可调用。'
    : shadowState === 'missing'
      ? '本次刷新未检测到停用影子：停用可能不生效，请刷新技能目录/重开会话后复查；本插件不保证绝对不可调用。'
      : '刷新技能目录后可核对停用影子是否存在；本插件不保证该技能绝对不可调用。'
  return <div className="note" data-dsh-shadow-diagnosis data-dsh-shadow-state={shadowState}>{message}</div>
}

export function DshPolicyActions(props: {
  dsh: DshSkill
  currentScope: Scope
  policyScope?: Scope
  meta: Meta
  onOpen: (next: 'on' | 'off' | 'inherit') => void
  onSwitchScope: (scope: Scope) => void
  children?: ReactNode
}) {
  const { dsh, currentScope, policyScope, meta, onOpen, onSwitchScope, children } = props
  const guard = policyScope && !sameScope(policyScope, currentScope) ? policyScope : null
  return (
    <>
      {guard && (
        <div className="note" data-dsh-policy-scope-guard>
          详情来自 {scopeCrumb(guard, meta)}，当前是 {scopeCrumb(currentScope, meta)}。DSH 策略只能写回详情所属作用域；请先切换作用域再修改。
          <button className="btn small" data-dsh-policy-scope-switch onClick={() => onSwitchScope(guard)}>切换作用域</button>
        </div>
      )}
      <div className="detail-actions" data-dsh-policy-actions data-dsh-policy-scope-guard-disabled={guard ? 'true' : undefined}>
        {dsh.canDisable ? (
          <>
            {currentScope.kind === 'workspace' && (
              <button className="btn small" data-dsh-policy="inherit" disabled={Boolean(guard)} onClick={() => onOpen('inherit')}>继承全局</button>
            )}
            <button className="btn small" data-dsh-policy="on" disabled={Boolean(guard)} onClick={() => onOpen('on')}>启用</button>
            <button className="btn small" data-dsh-policy="off" disabled={Boolean(guard)} onClick={() => onOpen('off')}>停用</button>
            {currentScope.kind === 'global' && dsh.policyFrom === 'global' && (
              <button className="btn small" data-dsh-policy="inherit" disabled={Boolean(guard)} onClick={() => onOpen('inherit')}>恢复默认</button>
            )}
          </>
        ) : (
          <span className="hint" data-dsh-policy-locked>{dshSkillLockedLabel(dsh.source)}</span>
        )}
        {children}
      </div>
    </>
  )
}

function skillFile(sk: Skill): string {
  const lines = ['---', `name: ${sk.name}`, `description: ${sk.desc}`]
  if (sk.model || sk.user) lines.push(`invocation: ${[sk.model ? 'model' : '', sk.user ? 'user' : ''].filter(Boolean).join(', ')}`)
  lines.push('---', '', `# ${sk.label || sk.name}`, '', sk.text ?? '')
  return lines.join('\n')
}

function dshSkillFile(sk: DshSkillDetail): string {
  const lines = ['---', `name: ${sk.name}`, `description: ${sk.description}`]
  if (sk.whenToUse) lines.push(`when-to-use: ${sk.whenToUse}`)
  if (!sk.model) lines.push('disable-model-invocation: true')
  if (!sk.user) lines.push('user-invocable: false')
  lines.push('---', '', sk.content || '（正文为空）')
  return lines.join('\n')
}

const draftOf = (sk: Skill): SkillDraft => ({
  label: sk.label,
  desc: sk.desc,
  text: sk.text ?? '',
  model: sk.model,
  user: sk.user,
})

export default function SkillPane() {
  const { state, actions, selectors } = useAppViewModel()
  const [view, setView] = useState<'preview' | 'edit'>('preview')
  const [dshView, setDshView] = useState<'preview' | 'source'>('preview')
  const [copying, setCopying] = useState(false)
  const [backupView, setBackupView] = useState<SkillBackupListState>({ status: 'idle', backups: [] })
  const [pendingRestore, setPendingRestore] = useState<string | null>(null)
  const [restoreError, setRestoreError] = useState<string | null>(null)
  const [reloadReview, setReloadReview] = useState(false)
  const selectedSkill = state.selected.skill
  const dshSide = selectedSkill?.kind === 'skill' && selectedSkill.dsh === true
  const skName = selectedSkill?.kind === 'skill' ? selectedSkill.name : null
  const sk = dshSide ? undefined : selectors.resolvedSkill(state, skName)
  const dsh = skName ? selectors.dshSkill(state, skName) : undefined
  const dshName = dsh?.name
  const dshDoc = dshName && state.dshDoc.name === dshName ? state.dshDoc : undefined
  const sideKey = (dshSide ? 'dsh:' : 'plugin:') + (skName ?? '')
  const currentDshName = useRef<string | null>(dshName ?? null)
  currentDshName.current = dshName ?? null

  const loadBackups = useCallback((name: string): void => {
    setBackupView({ status: 'loading', backups: [] })
    void actions.listDshSkillBackups(name).then((result) => {
      if (currentDshName.current !== name) return
      setBackupView({
        status: 'ready',
        backups: result.backups,
        error: result.errors.length ? result.errors.join('；') : null,
      })
    }).catch((err: unknown) => {
      if (currentDshName.current !== name) return
      setBackupView({ status: 'error', backups: [], error: formatHostError(err) })
    })
  }, [actions])

  useEffect(() => {
    setView('preview')
    setDshView('preview')
    setCopying(false)
    setPendingRestore(null)
    setRestoreError(null)
    setReloadReview(false)
  }, [sideKey])

  useEffect(() => {
    setPendingRestore(null)
    setRestoreError(null)
    setReloadReview(false)
    if (dshView === 'source' && dshName) loadBackups(dshName)
    else setBackupView({ status: 'idle', backups: [] })
  }, [dshView, dshName, loadBackups])

  useEffect(() => {
    if (!dshName) return
    if (state.dshDoc.name === dshName && state.dshDoc.status !== 'idle') return
    actions.loadDshSkill(dshName)
  }, [dshName, state.dshDoc.name, state.dshDoc.status, actions])

  useEffect(() => {
    if (dshSide || !skName) return
    const target = selectors.resolvedSkill(state, skName)
    if (!target || typeof target.text === 'string') return
    const status = state.skillText[skName]?.status
    if (status === 'loading' || status === 'error') return
    void actions.ensureSkillText(skName)
  }, [dshSide, skName, state.skills, state.skillText, actions, selectors])

  if (!sk) {
    if (dsh) {
      const ready = dshDoc?.status === 'ready' && dshDoc.detail ? dshDoc.detail : undefined
      const editableSource = dsh.origin === 'workspace' && dsh.source !== 'project-agents' && ready?.raw !== undefined
      const sourceState = dshDoc?.name === dsh.name ? state.sourceState : { status: 'idle' as const, name: dsh.name }
      const openSourceSave = () => {
        if (!ready) return
        const before = ready.raw ?? ''
        const after = sourceState.raw ?? before
        actions.openModal({ type: 'dshSourceSave', name: dsh.name, path: dsh.path, before, after })
      }
      const askReload = () => {
        const current = sourceState.raw
        if (sourceState.status === 'conflict' || (current !== undefined && ready?.raw !== undefined && current !== ready.raw)) {
          setReloadReview(true)
          return
        }
        void actions.reloadDshSkillSource(dsh.name)
      }
      return (
        <>
          <div className="editor-head">
            <div className="crumbs">
              <span>{selectors.scopeCrumb(state.scope, state.meta)}</span><span className="sep">›</span><span>技能</span>
            </div>
            <div className="title-row"><strong>{dsh.name}</strong><span className="tag">DSH</span>
              {selectors.isDshShadowed(state, dsh.name) && (
                <span className="tag off" data-dsh-shadowed title="本插件同名技能优先；注册表条目仍存在">被插件同名技能遮蔽</span>
              )}
              <span className="tag" title={dsh.origin === 'workspace' ? '当前工作区可见' : '全局可见'}>{dsh.origin === 'workspace' ? '工作区' : '全局'}</span>
            </div>
          </div>
          <div className="editor-body" data-dsh-pane data-name={dsh.name}>
            <dl className="meta-grid">
              <dt>来源</dt><dd data-dsh-source={dsh.source}>{DSH_SOURCE_LABEL[dsh.source] ?? dsh.source}{dsh.provider ? ' · ' + dsh.provider : ''}</dd>
              <dt>根优先级</dt><dd data-dsh-priority>{dsh.rootPriority} · {dsh.rootLabel}</dd>
              <dt>作用域策略</dt><dd data-dsh-policy-state={dsh.policy} data-dsh-policy-from={dsh.policyFrom}>
                {dsh.policy === 'off' ? '停用' : '启用'}
                {' · '}
                {dsh.policyFrom === 'default' ? '默认' : state.scope.kind === 'workspace' && dsh.policyFrom === 'global' ? '继承全局' : '本层覆盖'}
              </dd>
              <dt>位置</dt><dd>{dsh.path ?? 'DSH 注册表未提供路径'}</dd>
              <dt>作用域</dt><dd>{dsh.origin === 'workspace' ? '当前工作区可见' : '全局可见'}</dd>
              <dt>调用策略</dt><dd>{dsh.model ? '模型可调用' : dsh.user ? '仅用户可用' : '不可调用'} · {dsh.user ? '用户可调用' : '不向用户暴露'}</dd>
              <dt>说明</dt><dd>{dsh.description || '无描述'}</dd>
              {dsh.whenToUse && <><dt>何时使用</dt><dd>{dsh.whenToUse}</dd></>}
            </dl>
            <DshShadowDiagnosis dsh={dsh} catalog={state.catalog} />
            {selectors.isDshShadowed(state, dsh.name) && (
              <div className="note" data-dsh-shadow-note>本插件存在同名技能并优先于注册表定义；这里管理的是注册表里的“{dsh.name}”，策略与正文独立。</div>
            )}
            <div className="skilldoc-head">
              <span className="group-label">SKILL.md</span>
              {ready && (
                <div className="seg" role="tablist" aria-label="SKILL.md 显示方式">
                  <button role="tab" aria-selected={dshView === 'preview'} data-dshview="preview"
                    className={'btn small' + (dshView === 'preview' ? ' active' : '')} onClick={() => setDshView('preview')}>预览</button>
                  {editableSource && (
                    <button role="tab" aria-selected={dshView === 'source'} data-dshsource-edit data-dshview="source"
                      className={'btn small' + (dshView === 'source' ? ' active' : '')} onClick={() => setDshView('source')}>编辑源文件</button>
                  )}
                </div>
              )}
            </div>
            {dshDoc?.status === 'error'
              ? (
                <div className="note" data-dsh-doc-error>
                  读取技能正文失败：{dshDoc.error}
                  <button className="btn small" data-dshretry onClick={() => actions.loadDshSkill(dsh.name)}>重试</button>
                </div>
              )
              : dshDoc?.status === 'ready' && dshDoc.detail
                ? (dshView === 'source' && editableSource
                    ? <SkillSourceEditor
                        detail={dshDoc.detail}
                        state={sourceState}
                        backupState={backupView}
                        pendingRestore={pendingRestore}
                        restoreError={restoreError}
                        onChange={(text) => actions.setDshSourceText(text)}
                        onSave={openSourceSave}
                        onReload={() => { void actions.reloadDshSkillSource(dsh.name) }}
                        onAskReload={askReload}
                        reloadReview={reloadReview}
                        onCancelReload={() => setReloadReview(false)}
                        onConfirmReload={() => {
                          setReloadReview(false)
                          void actions.reloadDshSkillSource(dsh.name)
                        }}
                        onNotify={actions.toast}
                        onLoadBackups={() => loadBackups(dsh.name)}
                        onAskRestore={(file) => { setPendingRestore(file); setRestoreError(null) }}
                        onCancelRestore={() => setPendingRestore(null)}
                        onConfirmRestore={(file) => {
                          setPendingRestore(null)
                          setRestoreError(null)
                          void actions.restoreDshSkillBackup(dsh.name, file).then((result) => {
                            if (!result.ok) setRestoreError(result.error ?? '恢复失败')
                            else loadBackups(dsh.name)
                          })
                        }}
                      />
                    : <div className="skilldoc" data-dshpreview><Markdown source={dshSkillFile(dshDoc.detail)} /></div>)
                : <div className="note" data-dsh-doc-loading>正在读取技能正文…</div>}
            <DshPolicyActions
              dsh={dsh}
              currentScope={state.scope}
              policyScope={selectedSkill?.kind === 'skill' ? selectedSkill.policyScope : undefined}
              meta={state.meta}
              onOpen={(next) => actions.openDshPolicyConfirm(dsh.name, dsh.source, next)}
              onSwitchScope={(scope) => actions.setScope(scope)}
            >
              {dsh.path && (
                <button className="btn small" data-dsh-path onClick={() => actions.openSkillDir()}>复制路径</button>
              )}
              {dsh.origin === 'global' && !dsh.disabled && dsh.canDisable && (
                <button className="btn" data-dsh-copy disabled={copying}
                  onClick={() => {
                    setCopying(true)
                    void actions.copyDshSkillToWorkspace(dsh.name).finally(() => setCopying(false))
                  }}>{copying ? '复制中…' : '复制到工作区并编辑'}</button>
              )}
            </DshPolicyActions>
            <div className="note" data-dsh-policy-note>{DSH_POLICY_NOTE}</div>
            <div className="note" data-dsh-note>
              {dsh.source === 'project-agents'
                ? '项目 .agents 技能由 Git 仓库管理，插件不改写源文件，也不能在运行时停用。'
                : dsh.origin === 'workspace'
                  ? '这是当前工作区的项目技能源文件，可在“编辑源文件”中修改；保存后当前会话已加载的正文不会自动刷新，重开会话后读取新正文。'
                  : dsh.disabled
                    ? '该技能在当前作用域已停用；重新启用后宿主立即重注册存活 agent，模型下一轮恢复；已加载正文不撤回，无需刷新页面。'
                    : '全局/用户级技能可在此按作用域启停；策略提交后宿主立即重注册存活 agent，无需刷新页面。'}
            </div>
          </div>
          <div className="editor-foot"><span className="hint">DSH 技能来自当前作用域可见的注册表；顶部刷新按钮会重新读取目录与正文。</span></div>
        </>
      )
    }
    return (
      <>
        <div className="editor-head">
          <div className="crumbs">
            <span>{selectors.scopeCrumb(state.scope, state.meta)}</span><span className="sep">›</span><span>技能</span>
          </div>
        </div>
        <div className="editor-body"><div className="empty">左侧选择一个技能。这里管理技能的启用、作用域、配置集归属与删除。</div></div>
        <div className="editor-foot"></div>
      </>
    )
  }
  const off = !selectors.effSkillEnabled(state, sk.name)
  const local = sk.scope === 'workspace' && state.scope.kind === 'workspace'
  const inherited = sk.scope === 'global' && state.scope.kind === 'workspace'
  const textReady = typeof sk.text === 'string'
  const textState = state.skillText[sk.name]
  const draft = selectors.skillDraft(state, sk.name) ?? draftOf(sk)
  const dirty = selectors.skillDirty(state, sk.name)
  return (
    <>
      <div className="editor-head">
        <div className="crumbs">
          <span>{selectors.scopeCrumb(state.scope, state.meta)}</span><span className="sep">›</span><span>技能</span>
        </div>
        <div className="title-row"><strong>{sk.label || sk.name}</strong><span className="muted">/ {sk.name}</span>
          {sk.bundled && <span className="tag">插件</span>}
          <span className="tag" title={sk.scope === 'global' ? '定义在全局' : '定义在当前工作区'}>{sk.scope === 'global' ? '全局定义' : '工作区定义'}</span>
          {local && <span className="tag" title="本层定义，覆盖同名全局技能">本层覆盖</span>}
          {inherited && <span className="tag" title="继承自全局，本层可停用或复制覆盖">继承自全局</span>}
          {off && <span className="tag">已停用</span>}
        </div>
      </div>
      <div className="editor-body" data-skill-pane data-name={sk.name}>
        <SkillSnapshotNote />
        {dsh && selectors.isDshShadowed(state, sk.name) && (
          <div className="note" data-skill-shadow-note>
            本插件定义与 DSH 注册表技能“{dsh.name}”同名；注入时本插件定义优先，注册表条目仍保留，可单独查看。
            <button className="btn small" data-skill-shadow-dsh
              onClick={() => actions.selectResource({ kind: 'skill', name: dsh.name, dsh: true })}>查看同名 DSH 技能</button>
          </div>
        )}
        <dl className="meta-grid">
          <dt>位置</dt><dd>{skillStorageLocation(state, sk.name)}</dd>
          {sk.copiedFrom && <SkillCopyMeta copiedFrom={sk.copiedFrom} />}
          <dt>体积</dt><dd>{selectors.formatKB(sk.bytes)} KB</dd>
          <dt>状态</dt><dd>{off ? '停用' : '启用'}</dd>
          <dt>配置集</dt><dd><GroupStatus kind="skill" name={sk.name} /></dd>
          <dt>调用策略</dt><dd>{sk.model ? '模型可调用' : sk.user ? '仅用户可用' : '不可调用'} · {sk.user ? '用户可调用' : '不向用户暴露'}</dd>
        </dl>
        {sk.copiedFrom && <SkillCopyNote />}
        {!textReady ? (
          <SkillTextStatusNote status={textState} onRetry={() => { void actions.ensureSkillText(sk.name) }} />
        ) : (
          <>
            <div className="skilldoc-head">
              <span className="group-label">SKILL.md</span>
              <div className="seg" role="tablist" aria-label="SKILL.md 显示方式">
                <button role="tab" aria-selected={view === 'preview'} data-skillview="preview"
                  className={'btn small' + (view === 'preview' ? ' active' : '')} onClick={() => setView('preview')}>预览</button>
                <button role="tab" aria-selected={view === 'edit'} data-skill-edit data-skillview="edit"
                  className={'btn small' + (view === 'edit' ? ' active' : '')} onClick={() => setView('edit')}>编辑</button>
              </div>
            </div>
            {view === 'preview'
              ? <div className="skilldoc"><Markdown source={skillFile(sk)} /></div>
              : <>
                  {inherited && <SkillForkNote onSaveGlobal={() => actions.openSkillGlobalSave(sk.name)} />}
                  <SkillEditor
                    name={sk.name}
                    draft={draft}
                    dirty={dirty}
                    onChange={(patch) => actions.setSkillDraft(sk.name, patch)}
                    onSave={() => { void actions.saveSkill(sk.name) }}
                    onRevert={() => actions.revertSkill(sk.name)}
                  />
                </>}
          </>
        )}
        <div className="detail-actions">
          <button className="btn small" data-sktoggle disabled={!!sk.bundled} onClick={() => actions.toggleSkill(sk.name)}>{off ? '启用' : '停用'}</button>
          {sk.scope === 'global'
            ? (state.scope.kind !== 'global' && <button className="btn small" data-skillmove="workspace" onClick={() => actions.moveSkill(sk.name, 'workspace')}>复制到当前工作区</button>)
            : <button className="btn small" data-skillmove="global" onClick={() => actions.moveSkill(sk.name, 'global')}>复制到全局</button>}
          <button className="btn small" data-editgroup onClick={() => actions.editInGroup('skill', sk.name)}>在配置集中编辑</button>
          <button className="btn small" data-skpath onClick={() => actions.openSkillDir()}>复制路径</button>
          {state.skDelConfirm === sk.name
            ? <><button className="btn danger small" data-skdel="yes" onClick={() => actions.deleteSkill(sk.name)}>{local ? '确认删除' : '确认停用'}</button>
                <button className="btn small" onClick={() => actions.setSkDelConfirm(null)}>取消</button></>
            : <button className="btn small" data-skill-delete data-skdel onClick={() => actions.setSkDelConfirm(sk.name)}>{local ? '删除' : '在本层停用'}</button>}
        </div>
      </div>
      <div className="editor-foot"><span className="hint">技能定义按作用域保存：工作区同名定义覆盖全局，其他工作区不受影响。停用只影响当前作用域；删除工作区定义后恢复继承全局。</span></div>
    </>
  )
}
