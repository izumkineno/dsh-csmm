import { Fragment, useEffect, useRef, useState, type ChangeEvent, type InputHTMLAttributes, type ReactNode } from 'react'
import type {
  DshPolicyConfirmModal,
  DshSourceSaveModal,
  GroupActivateModal,
  MigrateModal,
  RawModal,
  ServerFormModal,
  SkillGlobalSaveModal,
  StoreLockInspection,
  StoreLocksState,
  WorkspaceTrustModal,
} from '../../contracts'
import { useAppViewModel } from '../../viewmodel/useAppViewModel'
import { findGroup } from '../../viewmodel/helpers'
import { activationImpact, buildActivationGroup } from '../../../shared/group'
import { sourceDiffSummary } from '../../model/sourceDiff'
import { DSH_POLICY_NOTE } from './SkillPane'
import { ServerForm } from './modals/ServerForm'

function SkillAdd() {
  const { state, actions, selectors } = useAppViewModel()
  const fileRef = useRef<HTMLInputElement>(null)
  const dirRef = useRef<HTMLInputElement>(null)
  const pick = (fromFolder: boolean) => {
    const ref = fromFolder ? dirRef : fileRef
    if (ref.current) ref.current.click()
  }
  const onChange = (e: ChangeEvent<HTMLInputElement>, fromFolder: boolean) => {
    const files = e.target.files
    actions.closeModal()
    void actions.addSkillsFromFiles(files, fromFolder).catch((err: unknown) => {
      actions.toast('导入技能失败：' + (err instanceof Error ? err.message : String(err)))
    })
  }
  const dirProps = { webkitdirectory: '' } as unknown as InputHTMLAttributes<HTMLInputElement>
  return (
    <>
      <div className="hint">导入到 {selectors.scopeCrumb(state.scope, state.meta)}。文件会被解析为 SKILL.md；名称冲突会自动生成唯一 ASCII 名，已存在相同显示名的技能会跳过。</div>
      <div className="pick-row">
        <button className="btn" data-skpick="file" onClick={() => pick(false)}>选择 .md / .markdown 文件</button>
        <button className="btn" data-skpick="dir" onClick={() => pick(true)}>选择技能目录</button>
      </div>
      <input ref={fileRef} id="skillFileInput" type="file" multiple accept=".md,.markdown,text/markdown" hidden
        onChange={(e) => onChange(e, false)} />
      <input ref={dirRef} id="skillDirInput" type="file" multiple hidden
        {...dirProps} onChange={(e) => onChange(e, true)} />
    </>
  )
}

function Migrate({ m }: { m: MigrateModal }) {
  const { state, actions, selectors } = useAppViewModel()
  const workspaces = state.meta.workspaces
  const ws = selectors.currentWsId(state.scope, state.meta)
  const targets = workspaces.filter((w) => w.id !== ws)
  const list = selectors.visibleSkills(state)
  const toggle = (name: string) => {
    const i = m.checked.indexOf(name)
    const checked = i < 0 ? m.checked.concat([name]) : m.checked.filter((x) => x !== name)
    actions.updateModal({ checked })
  }
  return (
    <>
      <div className="f-row"><label>源作用域</label><span>{selectors.scopeCrumb(state.scope, state.meta)}</span></div>
      <div className="f-row"><label htmlFor="migTarget">目标工作区</label>
        <select id="migTarget" value={m.target} onChange={(e) => actions.updateModal({ target: e.target.value })}>
          <option value="">— 选择 —</option>
          {targets.map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}
        </select>
      </div>
      <div className="f-row"><label>说明</label><span className="muted">复制到目标工作区；全局定义保留，目标已有同名技能时跳过。</span></div>
      <div className="f-row col"><label>技能</label>
        <div className="mig-list">
          {list.length === 0 && <div className="sub-empty">当前作用域没有技能</div>}
          {list.map((s) => (
            <label key={s.name} className="mig-check">
              <input type="checkbox" data-migskill checked={m.checked.indexOf(s.name) >= 0} onChange={() => toggle(s.name)} />
              <span>{s.label || s.name}</span><span className="muted">/ {s.name} · {selectors.formatKB(s.bytes)} KB</span>
            </label>
          ))}
        </div>
      </div>
      <div className="modal-foot">
        <button className="btn" onClick={() => actions.closeModal()}>取消</button>
        <button className="btn primary" data-migrun onClick={() => actions.runMigrate()}>执行复制</button>
      </div>
    </>
  )
}

function TrustPrompt({ m }: { m: WorkspaceTrustModal }) {
  const { state, actions } = useAppViewModel()
  const ws = state.meta.workspaces.find((w) => w.id === m.wsId)
  return (
    <>
      <div className="hint">首次打开这个工作区。它的 <code>.dsh</code> 配置可能包含 MCP 启动命令与本地技能，是否信任并加载？</div>
      <dl className="meta-grid">
        <dt>工作区</dt><dd>{ws ? ws.title : m.wsId}</dd>
        <dt>路径</dt><dd>{ws ? ws.path : '—'}</dd>
      </dl>
      <div className="hint">信任只影响是否加载该工作区的配置，不会改变全局配置。关闭后也可随时点击左栏该工作区的「信任」重新打开。</div>
      <div className="modal-foot">
        <button className="btn" data-trust="decline" onClick={() => actions.declineTrust(m.wsId)}>暂不信任</button>
        <button className="btn primary" data-trust="accept" onClick={() => { void actions.trustWorkspace(m.wsId) }}>信任并加载</button>
      </div>
    </>
  )
}

export function DshPolicyConfirmBody(props: {
  m: DshPolicyConfirmModal
  scopeKind: 'global' | 'workspace'
  pending?: boolean
  error?: string | null
  onConfirm: () => void
  onCancel: () => void
}) {
  const { m, scopeKind } = props
  const label = m.next === 'on' ? '启用' : m.next === 'off' ? '停用' : scopeKind === 'workspace' ? '继承全局' : '恢复默认'
  return (
    <>
      <div className="hint">即将{label}技能「{m.name}」（来源 {m.source}）。</div>
      <dl className="meta-grid">
        <dt>写入作用域</dt>
        <dd data-dsh-policy-scope>{scopeKind === 'global' ? '全局：影响所有工作区（各工作区本层覆盖除外）' : '当前工作区：仅当前工作区'}</dd>
        <dt>生效方式</dt>
        <dd data-dsh-policy-effective>宿主即时重注册存活 agent，模型下一轮按新策略生效；已装配的当前轮次不会重写，已加载的正文不会被撤回。</dd>
        {m.next === 'inherit' && (
          <><dt>策略变化</dt><dd>{scopeKind === 'workspace' ? '删除当前工作区的本层覆盖，回到全局策略。' : '删除全局的本层覆盖，回到默认策略。'}</dd></>
        )}
      </dl>
      {m.next === 'off' && (
        <div className="note" data-dsh-policy-shadow>
          停用依赖宿主注册一个同名的不可调用影子技能。若重开会话并刷新技能目录后仍能调用，说明宿主没有生成影子——本插件不保证该技能绝对不可调用。
        </div>
      )}
      {props.error && <div className="note" data-dsh-policy-error>{props.error}</div>}
      <div className="modal-foot">
        <button className="btn" onClick={props.onCancel}>取消</button>
        <button className="btn primary" data-dsh-policy-confirm disabled={props.pending} onClick={props.onConfirm}>
          {props.pending ? '保存中…' : '确认' + label}
        </button>
      </div>
    </>
  )
}

function DshPolicyConfirm({ m }: { m: DshPolicyConfirmModal }) {
  const { state, actions } = useAppViewModel()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const confirm = async () => {
    setPending(true)
    setError(null)
    const ok = await actions.setDshSkillPolicy(m.name, m.source, m.next)
    setPending(false)
    if (!ok) {
      setError('保存失败，策略没有写入；宿主返回了错误（见右下角提示），请重试或取消。')
      return
    }
    actions.closeModal()
    actions.toast(DSH_POLICY_NOTE)
  }
  return (
    <DshPolicyConfirmBody
      m={m}
      scopeKind={state.scope.kind}
      pending={pending}
      error={error}
      onConfirm={() => { void confirm() }}
      onCancel={() => actions.closeModal()}
    />
  )
}

export function DshSourceSaveBody(props: {
  m: DshSourceSaveModal
  pending?: boolean
  error?: string | null
  onConfirm: () => void
  onCancel: () => void
}) {
  const diff = sourceDiffSummary(props.m.before, props.m.after)
  const delta = diff.byteDelta === 0
    ? '字节数不变'
    : diff.byteDelta > 0
      ? '增加 ' + diff.byteDelta + ' 字节'
      : '减少 ' + (-diff.byteDelta) + ' 字节'
  return (
    <>
      <div className="hint">即将把编辑内容写入这个工作区的 DSH 技能源文件。这是插件唯一会直接改写项目文件的操作。</div>
      <dl className="meta-grid">
        <dt>目标文件</dt>
        <dd data-dshsource-save-path>{props.m.path ?? 'DSH 注册表未提供路径'}</dd>
        <dt>行变化</dt>
        <dd data-dshsource-save-lines>新增 {diff.added} 行，删除 {diff.removed} 行</dd>
        <dt>字节变化</dt>
        <dd data-dshsource-save-bytes>{diff.bytesBefore} → {diff.bytesAfter} 字节（{delta}）</dd>
      </dl>
      <div className="note">保存前会做并发校验，并把当前文件写成新的历史版本；当前会话已加载的正文不会自动刷新。</div>
      {props.error && <div className="note" data-dshsource-save-error>{props.error}</div>}
      <div className="modal-foot">
        <button className="btn" data-dshsource-save-cancel onClick={props.onCancel}>取消</button>
        <button className="btn primary" data-dshsource-save-confirm disabled={props.pending} onClick={props.onConfirm}>
          {props.pending ? '保存中…' : '确认保存'}
        </button>
      </div>
    </>
  )
}

function DshSourceSave({ m }: { m: DshSourceSaveModal }) {
  const { actions } = useAppViewModel()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const confirm = async () => {
    setPending(true)
    setError(null)
    let ok = false
    try {
      ok = await actions.saveDshSkillSource(m.name, m.after)
    } catch {
      ok = false
    }
    setPending(false)
    if (!ok) {
      setError('保存失败，源文件没有写入；请查看错误提示后重试或取消。')
      return
    }
    actions.closeModal()
  }
  return (
    <DshSourceSaveBody
      m={m}
      pending={pending}
      error={error}
      onConfirm={() => { void confirm() }}
      onCancel={() => actions.closeModal()}
    />
  )
}

export function SkillGlobalSaveBody(props: {
  m: SkillGlobalSaveModal
  pending?: boolean
  error?: string | null
  onConfirm: () => void
  onCancel: () => void
}) {
  return (
    <>
      <div className="hint">即将把当前编辑器里的技能「{props.m.name}」写入全局定义。全局改动会影响所有工作区；各工作区已有的本层覆盖保持不变。</div>
      <dl className="meta-grid">
        <dt>写入作用域</dt>
        <dd data-skill-global-save-scope>全局（scope=global）：影响所有工作区（各工作区本层覆盖除外）</dd>
        <dt>保存内容</dt>
        <dd>当前草稿中的名称、描述、正文与调用策略</dd>
      </dl>
      <div className="note" data-skill-global-save-note>保存不会自动备份旧正文，也无法从本插件撤销；需要保留旧内容时请先复制到工作区。</div>
      {props.error && <div className="note" data-skill-global-save-error>{props.error}</div>}
      <div className="modal-foot">
        <button className="btn" data-skill-global-save-cancel onClick={props.onCancel}>取消</button>
        <button className="btn primary" data-skill-global-save-confirm disabled={props.pending} onClick={props.onConfirm}>
          {props.pending ? '保存中…' : '确认写入全局'}
        </button>
      </div>
    </>
  )
}

function SkillGlobalSave({ m }: { m: SkillGlobalSaveModal }) {
  const { actions } = useAppViewModel()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const confirm = async () => {
    setPending(true)
    setError(null)
    let ok = false
    try {
      ok = await actions.saveSkill(m.name, 'global')
    } catch {
      ok = false
    }
    setPending(false)
    if (!ok) {
      setError('保存失败，全局技能没有写入；请查看错误提示后重试或取消。')
      return
    }
    actions.closeModal()
  }
  return (
    <SkillGlobalSaveBody
      m={m}
      pending={pending}
      error={error}
      onConfirm={() => { void confirm() }}
      onCancel={() => actions.closeModal()}
    />
  )
}

function storeLockKey(lock: StoreLockInspection): string {
  return lock.kind + ':' + (lock.id ?? '')
}

function storeLockScope(lock: StoreLockInspection): string {
  return lock.kind === 'global' ? '全局' : '工作区 ' + (lock.id ?? '—')
}

const STORE_LOCK_STATUS: Record<StoreLockInspection['status'], string> = {
  absent: '无锁文件',
  held: '持有中',
  stale: '残留',
  corrupt: '损坏',
}

function formatLockTime(ms: number): string {
  if (!ms) return '—'
  const date = new Date(ms)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('zh-CN')
}

export function StoreLocksBody(props: {
  state: StoreLocksState
  confirmKey?: string | null
  onAskClear: (lock: StoreLockInspection) => void
  onConfirmClear: (lock: StoreLockInspection) => void
  onCancelClear: () => void
  onRefresh: () => void
  onClose: () => void
}) {
  const { state } = props
  return (
    <>
      <div className="hint">
        这里只诊断存储写锁。清理只会删除 pid 已退出、或锁文件损坏且超过 30 秒的残留锁；活进程持有的锁和其他无法确认的情况会保留。
      </div>
      {state.status === 'loading' && <div className="note" data-store-lock-loading>正在检查存储锁…</div>}
      {state.status === 'error' && (
        <div className="note" data-store-lock-error>{state.error || '读取存储锁失败'}</div>
      )}
      {state.status === 'ready' && (
        state.locks.length === 0
          ? <div className="sub-empty">没有可显示的存储锁。</div>
          : (
            <div className="lock-list">
              {state.locks.map((lock) => {
                const key = storeLockKey(lock)
                const clearing = state.clearingKey === key
                return (
                  <div className="lock-row" data-store-lock={key} data-lock-status={lock.status} key={key}>
                    <div className="lock-head">
                      <strong>{storeLockScope(lock)}</strong>
                      <span className={'tag ' + (lock.removable ? 'tag-warn' : '')} data-store-lock-status>
                        {STORE_LOCK_STATUS[lock.status]}
                      </span>
                      <code className="lock-path">{lock.path}</code>
                    </div>
                    <div className="lock-meta">
                      <span>pid {lock.pid ?? '—'}</span>
                      <span>创建 {lock.createdAt ?? '—'}</span>
                      <span>mtime {formatLockTime(lock.mtimeMs)}</span>
                      <span>{lock.size} B</span>
                    </div>
                    <div className="lock-reason" data-store-lock-reason>{lock.reason}</div>
                    {lock.removable && (
                      props.confirmKey === key
                        ? (
                          <div className="source-confirm" data-store-lock-confirm-box>
                            <span>确认删除这个残留锁？删除后下一次保存会重新获取锁。</span>
                            <button className="btn" data-store-lock-cancel onClick={props.onCancelClear}>取消</button>
                            <button
                              className="btn primary"
                              data-store-lock-confirm
                              disabled={clearing}
                              onClick={() => props.onConfirmClear(lock)}
                            >
                              {clearing ? '清理中…' : '确认删除'}
                            </button>
                          </div>
                        )
                        : (
                          <button
                            className="btn"
                            data-store-lock-clear
                            disabled={clearing}
                            onClick={() => props.onAskClear(lock)}
                          >
                            {clearing ? '清理中…' : '清理残留锁'}
                          </button>
                        )
                    )}
                  </div>
                )
              })}
            </div>
          )
      )}
      <div className="modal-foot">
        <button className="btn" data-store-lock-refresh disabled={state.status === 'loading'} onClick={props.onRefresh}>
          {state.status === 'loading' ? '检查中…' : '刷新'}
        </button>
        <button className="btn" onClick={props.onClose}>关闭</button>
      </div>
    </>
  )
}

function StoreLocks() {
  const { state, actions } = useAppViewModel()
  const [confirmKey, setConfirmKey] = useState<string | null>(null)
  const confirm = async (lock: StoreLockInspection) => {
    const ok = await actions.clearStoreLock(lock)
    if (ok) setConfirmKey(null)
  }
  return (
    <StoreLocksBody
      state={state.storeLocks}
      confirmKey={confirmKey}
      onAskClear={(lock) => setConfirmKey(storeLockKey(lock))}
      onConfirmClear={(lock) => { void confirm(lock) }}
      onCancelClear={() => setConfirmKey(null)}
      onRefresh={() => { void actions.refreshStoreLocks() }}
      onClose={() => actions.closeModal()}
    />
  )
}

function ActivateGroup({ m }: { m: GroupActivateModal }) {
  const { state, actions, selectors } = useAppViewModel()
  const group = findGroup(state, m.groupId)
  if (!group) return <div className="hint">这个配置集已不存在，可能已在别处删除。</div>
  const draft = state.drafts[selectors.draftId(group)]
  const items = Array.isArray(draft) ? draft : group.items
  const name = (m.name ?? group.name).trim() || '未命名配置集'
  const next = buildActivationGroup({ ...group, name }, items)
  const impact = activationImpact(next)
  return (
    <>
      <div className="hint">把「{name}」设为生效后，当前作用域的提示词段与工具会按它过滤；运行上下文与插件自身提示词始终保留。</div>
      <dl className="meta-grid">
        <dt>配置集</dt><dd>{name}（{items.length} 项）</dd>
        <dt>提示词段</dt><dd>{impact.sections} 个</dd>
        <dt>工具</dt><dd>{impact.tools === 0 ? '0 个（会拒绝所有工具）' : impact.tools + ' 个（只放行勾选的）'}</dd>
      </dl>
      {impact.emptyGroup && <div className="note" data-impact="empty">这个配置集没有任何成员。设为生效后，除运行上下文和插件自身段外，其余提示词段都会被过滤，所有工具也会被拒绝。</div>}
      {!impact.emptyGroup && impact.noSections && <div className="note" data-impact="no-sections">这个配置集没有提示词段。设为生效后，其余提示词段都会被过滤。</div>}
      {!impact.emptyGroup && impact.noTools && <div className="note" data-impact="empty-tools">这个配置集没有工具。设为生效后，所有工具都会被拒绝。至少勾选一个工具后再设为生效。</div>}
      <div className="modal-foot">
        <button className="btn" onClick={() => actions.closeModal()}>取消</button>
        <button className="btn primary" data-confirm-activate onClick={() => actions.confirmActivateGroup(m.groupId)}>仍然设为生效</button>
      </div>
    </>
  )
}

function Raw({ m }: { m: RawModal }) {
  const { actions } = useAppViewModel()
  return (
    <>
      <div className="hint">服务器 {m.serverName} 的宿主原始配置，仅供查看；编辑请使用「编辑配置」。修改会由宿主校验并写回。</div>
      <textarea id="fRaw" className="raw-text" value={m.text} readOnly />
      <div className="modal-foot">
        <button className="btn" onClick={() => actions.closeModal()}>关闭</button>
      </div>
    </>
  )
}

export default function Modals() {
  const { state, actions } = useAppViewModel()
  const m = state.modal
  const mType = m ? m.type : null
  const modalRef = useRef<HTMLDivElement>(null)
  const prevFocus = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (!mType) return
    prevFocus.current = document.activeElement as HTMLElement | null
    const node = modalRef.current
    const first = node && (
      node.querySelector<HTMLElement>('.modal-body button, .modal-body input:not([hidden]), .modal-body select, .modal-body textarea')
      || node.querySelector<HTMLElement>('button')
    )
    if (first) first.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { actions.closeModal(); return }
      if (e.key === 'Tab' && node) {
        const items = Array.from(node.querySelectorAll<HTMLElement>('button, input:not([hidden]), select, textarea'))
          .filter((el) => !(el as HTMLButtonElement).disabled)
        if (!items.length) return
        const head = items[0]
        const last = items[items.length - 1]
        if (e.shiftKey && document.activeElement === head) { e.preventDefault(); last.focus() }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); head.focus() }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      if (prevFocus.current) prevFocus.current.focus()
    }
  }, [mType])

  if (!m) return null
  const titles: Record<string, string> = {
    skillAdd: '添加技能',
    migrate: '复制技能到工作区',
    serverForm: m.type === 'serverForm' && m.editing ? '编辑 MCP 服务器' : '添加 MCP 服务器',
    raw: '原始配置',
    groupActivate: '设为生效？',
    dshPolicyConfirm: '确认技能策略',
    dshSourceSave: '确认保存源文件',
    skillGlobalSave: '确认写入全局技能',
    storeLocks: '存储锁',
    workspaceTrust: '信任此工作区？',
  }
  return (
    <div className="modal-mask" data-modalclose onMouseDown={(e) => { if (e.target === e.currentTarget) actions.closeModal() }}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="modalTitle" ref={modalRef}>
        <div className="modal-head"><strong id="modalTitle">{titles[m.type] || '编辑'}</strong>
          <button className="icon-btn" onClick={() => actions.closeModal()} aria-label="关闭">×</button></div>
        <div className="modal-body">
          {m.type === 'skillAdd' && <SkillAdd />}
          {m.type === 'migrate' && <Migrate m={m} />}
          {m.type === 'serverForm' && <ServerForm m={m} />}
          {m.type === 'raw' && <Raw m={m} />}
          {m.type === 'groupActivate' && <ActivateGroup m={m} />}
          {m.type === 'dshPolicyConfirm' && <DshPolicyConfirm m={m} />}
          {m.type === 'dshSourceSave' && <DshSourceSave m={m} />}
          {m.type === 'skillGlobalSave' && <SkillGlobalSave m={m} />}
          {m.type === 'storeLocks' && <StoreLocks />}
          {m.type === 'workspaceTrust' && <TrustPrompt m={m} />}
        </div>
      </div>
    </div>
  )
}
