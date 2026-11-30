import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createElement } from 'react'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Actions, AppState, Bootstrap, CopyStrings, DshSkill, DshSkillDetail, Group, HostPort, SkillDraft, SkillSourceState } from '../../../src/UI/contracts'
import SkillEditor from '../../../src/UI/view/components/SkillEditor'
import SkillSourceEditor from '../../../src/UI/view/components/SkillSourceEditor'
import GroupEditor, { DshSkillRow, SectionGroup } from '../../../src/UI/view/components/GroupEditor'
import { DshBulkBar, SkillList } from '../../../src/UI/view/components/ItemList'
import TopBar from '../../../src/UI/view/components/TopBar'
import { AppViewModelProvider } from '../../../src/UI/viewmodel/useAppViewModel'
import { makeInitialState } from '../../../src/UI/viewmodel/state'
import { selectors } from '../../../src/UI/model/selectors'
import { DSH_POLICY_NOTE, DshPolicyActions, DshShadowDiagnosis, SkillCopyMeta, SkillCopyNote, SkillForkNote, SkillSnapshotNote, SkillTextStatusNote } from '../../../src/UI/view/components/SkillPane'
import { ItemRow, buildEffectiveText } from '../../../src/UI/view/components/preview/inspector'
import { DshPolicyConfirmBody, SkillGlobalSaveBody, StoreLocksBody } from '../../../src/UI/view/components/Modals'
import type { DshPolicyConfirmModal, DshSourceSaveModal, SkillGlobalSaveModal, StoreLockInspection, StoreLocksState } from '../../../src/UI/contracts'
import { DshSourceSaveBody } from '../../../src/UI/view/components/Modals'

const draft: SkillDraft = {
  label: '演示技能',
  desc: '用于测试',
  text: '# 标题\n\n正文',
  model: true,
  user: false,
}

const detail: DshSkillDetail = {
  name: 'demo',
  description: '演示',
  source: 'project-dsh',
  provider: 'test',
  path: 'E:/repo/.dsh/skills/demo/SKILL.md',
  model: true,
  user: true,
  origin: 'workspace',
  content: '正文',
  raw: '---\nname: demo\n---\n\n正文',
  sha256: 'a'.repeat(64),
}

test('SkillEditor 静态渲染包含全部字段、脏标记与操作锚点', () => {
  const html = renderToStaticMarkup(createElement(SkillEditor, {
    name: 'demo',
    draft,
    dirty: true,
    onChange: () => {},
    onSave: () => {},
    onRevert: () => {},
  }))
  for (const field of ['name', 'label', 'desc', 'text', 'model', 'user']) {
    assert.match(html, new RegExp('data-skill-field="' + field + '"'))
  }
  assert.match(html, /data-skill-dirty="true"/)
  assert.match(html, /data-skill-save(?! [^>]*disabled)/)
  assert.match(html, /data-skill-revert(?! [^>]*disabled)/)
  assert.match(html, /readonly=""/)
  assert.match(html, /宿主即时重注册存活 agent/)
  assert.doesNotMatch(html, /重开会话生效/)
})

test('SkillEditor 在未修改时禁用保存与还原', () => {
  const html = renderToStaticMarkup(createElement(SkillEditor, {
    name: 'demo',
    draft,
    dirty: false,
    onChange: () => {},
    onSave: () => {},
    onRevert: () => {},
  }))
  assert.match(html, /data-skill-dirty="false"/)
  assert.match(html, /data-skill-save[^>]*disabled/)
  assert.match(html, /data-skill-revert[^>]*disabled/)
})

test('SkillSourceEditor 渲染源工具栏、状态、文本与固定说明', () => {
  const state: SkillSourceState = { status: 'ready', name: 'demo', raw: detail.raw, sha256: detail.sha256 }
  const html = renderToStaticMarkup(createElement(SkillSourceEditor, {
    detail,
    state,
    onChange: () => {},
    onSave: () => {},
    onReload: () => {},
  }))
  assert.match(html, /data-dshsource-pane/)
  assert.match(html, /data-dshsource-status="ready"/)
  assert.match(html, /data-dshsource-reload/)
  assert.match(html, /data-dshsource-note/)
  assert.match(html, /保存后当前会话已加载的正文不会自动刷新/)
  assert.match(html, /重开会话后读取新正文/)
  assert.match(html, /data-dshsource-save[^>]*disabled/)
  assert.doesNotMatch(html, /data-dshsource-conflict/)
})

test('SkillSourceEditor 渲染历史版本列表与恢复入口', () => {
  const state: SkillSourceState = { status: 'ready', name: 'demo', raw: detail.raw, sha256: detail.sha256 }
  const backupState = {
    status: 'ready' as const,
    backups: [{
      file: 'demo-aaaaaaaa-bbbbbbbb-2026-01-02.md',
      bytes: 123,
      modifiedAt: '2026-01-02T03:04:05.000Z',
      contentSha256Prefix: 'abcdef12',
    }],
    error: null,
  }
  const html = renderToStaticMarkup(createElement(SkillSourceEditor, {
    detail,
    state,
    onChange: () => {},
    onSave: () => {},
    onReload: () => {},
    backupState,
    onLoadBackups: () => {},
    onAskRestore: () => {},
  }))
  assert.match(html, /data-dshsource-history/)
  assert.match(html, /data-dshsource-history-refresh/)
  assert.match(html, /data-dshsource-backup="demo-aaaaaaaa-bbbbbbbb-2026-01-02.md"/)
  assert.match(html, /data-dshsource-restore="demo-aaaaaaaa-bbbbbbbb-2026-01-02.md"/)
  assert.match(html, /123 B · abcdef12…/)
})

test('SkillSourceEditor 渲染空历史、确认恢复与恢复失败', () => {
  const state: SkillSourceState = { status: 'ready', name: 'demo', raw: detail.raw, sha256: detail.sha256 }
  const base = {
    detail,
    state,
    onChange: () => {},
    onSave: () => {},
    onReload: () => {},
  }
  const empty = renderToStaticMarkup(createElement(SkillSourceEditor, {
    ...base,
    backupState: { status: 'ready' as const, backups: [], error: null },
  }))
  assert.match(empty, /data-dshsource-history-empty/)
  assert.match(empty, /还没有历史版本/)

  const confirm = renderToStaticMarkup(createElement(SkillSourceEditor, {
    ...base,
    backupState: { status: 'ready' as const, backups: [], error: null },
    pendingRestore: 'demo-a-b.md',
    restoreError: '磁盘已满',
  }))
  assert.match(confirm, /data-dshsource-restore-confirm="demo-a-b.md"/)
  assert.match(confirm, /将用历史版本 demo-a-b.md 覆盖当前源文件/)
  assert.match(confirm, /若内容不同，当前内容会先写成新的历史版本/)
  assert.match(confirm, /data-dshsource-restore-cancel/)
  assert.match(confirm, /data-dshsource-restore-ok/)
  assert.match(confirm, /data-dshsource-restore-error/)
  assert.match(confirm, /磁盘已满/)
})
test('DshSourceSaveBody 显示真实路径、行级变化与字节变化', () => {
  const m: DshSourceSaveModal = {
    type: 'dshSourceSave',
    name: 'demo',
    path: detail.path,
    before: 'a\nb\n',
    after: 'a\nB\n',
  }
  const html = renderToStaticMarkup(createElement(DshSourceSaveBody, { m, onConfirm: () => {}, onCancel: () => {} }))
  assert.match(html, /data-dshsource-save-path/)
  assert.match(html, /E:\/repo\/.dsh\/skills\/demo\/SKILL\.md/)
  assert.match(html, /data-dshsource-save-lines[^>]*>新增 1 行，删除 1 行/)
  assert.match(html, /data-dshsource-save-bytes[^>]*>4 → 4 字节（字节数不变）/)
  assert.match(html, /data-dshsource-save-cancel/)
  assert.match(html, /data-dshsource-save-confirm/)
  assert.match(html, /并发校验/)
  assert.doesNotMatch(html, /data-dshsource-save-error/)
})

test('DshSourceSaveBody 在注册表没有路径时明确说明而不是伪造路径', () => {
  const m: DshSourceSaveModal = {
    type: 'dshSourceSave',
    name: 'demo',
    before: '',
    after: '技能',
  }
  const html = renderToStaticMarkup(createElement(DshSourceSaveBody, { m, error: '源文件已变更', onConfirm: () => {}, onCancel: () => {} }))
  assert.match(html, /DSH 注册表未提供路径/)
  assert.match(html, /data-dshsource-save-error[^>]*>源文件已变更/)
  assert.match(html, /data-dshsource-save-bytes[^>]*>0 → 6 字节（增加 6 字节）/)
})

test('全局保存确认说明作用域、无自动备份与失败态', () => {
  const m: SkillGlobalSaveModal = { type: 'skillGlobalSave', name: 'demo' }
  const html = renderToStaticMarkup(createElement(SkillGlobalSaveBody, {
    m, pending: false, error: null, onConfirm: () => {}, onCancel: () => {},
  }))
  assert.match(html, /data-skill-global-save-scope[^>]*>全局（scope=global）：影响所有工作区（各工作区本层覆盖除外）/)
  assert.match(html, /保存不会自动备份旧正文/)
  assert.match(html, /也无法从本插件撤销/)
  assert.match(html, /data-skill-global-save-confirm/)
  assert.match(html, /确认写入全局/)
  assert.match(html, /data-skill-global-save-cancel/)
  assert.doesNotMatch(html, /data-skill-global-save-error/)

  const failed = renderToStaticMarkup(createElement(SkillGlobalSaveBody, {
    m, pending: true, error: '宿主拒绝了本次写入', onConfirm: () => {}, onCancel: () => {},
  }))
  assert.match(failed, /data-skill-global-save-error[^>]*>宿主拒绝了本次写入/)
  assert.match(failed, /保存中…/)
})

test('SkillSourceEditor 冲突时提供复制本地版本与二次确认的重新载入', () => {
  const state: SkillSourceState = { status: 'conflict', name: 'demo', raw: '本地编辑', sha256: detail.sha256, conflictSha: 'ffffffff' }
  const html = renderToStaticMarkup(createElement(SkillSourceEditor, {
    detail,
    state,
    onChange: () => {},
    onSave: () => {},
    onReload: () => {},
    onAskReload: () => {},
    reloadReview: true,
    onCancelReload: () => {},
    onConfirmReload: () => {},
  }))
  assert.match(html, /data-dshsource-conflict-copy/)
  assert.match(html, /data-dshsource-conflict-reload/)
  assert.match(html, /data-dshsource-reload-review/)
  assert.match(html, /丢弃编辑器中尚未保存的内容/)
  assert.match(html, /建议先复制我的版本/)
  assert.match(html, /data-dshsource-reload-cancel/)
  assert.match(html, /data-dshsource-reload-ok/)
})

const dshSkill = (patch: Partial<DshSkill> = {}): DshSkill => ({
  name: 'demo',
  description: '演示技能',
  source: 'user-dsh',
  provider: 'test',
  model: true,
  user: true,
  origin: 'global',
  rootPriority: 4,
  rootLabel: '用户 .dsh',
  canDisable: true,
  policy: 'on',
  policyFrom: 'default',
  disabled: false,
  ...patch,
})

test('DshShadowDiagnosis 按目录区分停用影子 present/missing/unknown', () => {
  const dsh = dshSkill({ name: 'demo', source: 'user-dsh', policy: 'off', disabled: true })
  const ready = (shadows: Array<{ name: string; source: string }>): AppState['catalog'] => ({
    status: 'ready',
    result: { scannedAt: '2026-01-02T03:04:05.000Z', skills: [], errors: [], shadows },
    error: null,
  })
  const present = renderToStaticMarkup(createElement(DshShadowDiagnosis, {
    dsh, catalog: ready([{ name: 'demo', source: 'dsh-csmm:off' }]),
  }))
  assert.match(present, /data-dsh-shadow-state="present"/)
  assert.match(present, /已确认宿主生成停用影子；模型不可调用/)

  const missing = renderToStaticMarkup(createElement(DshShadowDiagnosis, { dsh, catalog: ready([]) }))
  assert.match(missing, /data-dsh-shadow-state="missing"/)
  assert.match(missing, /本次刷新未检测到停用影子：停用可能不生效/)
  assert.match(missing, /本插件不保证绝对不可调用/)

  const unknown = renderToStaticMarkup(createElement(DshShadowDiagnosis, {
    dsh, catalog: { status: 'loading' },
  }))
  assert.match(unknown, /data-dsh-shadow-state="unknown"/)
  assert.match(unknown, /刷新技能目录后可核对/)

  const enabled = renderToStaticMarkup(createElement(DshShadowDiagnosis, {
    dsh: dshSkill({ policy: 'on' }), catalog: ready([{ name: 'demo', source: 'user-dsh' }]),
  }))
  assert.equal(enabled, '')
})

const renderDshRow = (
  skill: DshSkill,
  scopeKind: 'global' | 'workspace' = 'workspace',
  pending = false,
  shadowed = false,
  disabled = false,
): string =>
  renderToStaticMarkup(createElement(DshSkillRow, {
    skill,
    scopeKind,
    pending,
    shadowed,
    disabled,
    onPolicy: () => {},
    onDetails: () => {},
  }))

test('DshSkillRow 在插件同名时标注被遮蔽但仍保留条目', () => {
  const html = renderDshRow(dshSkill(), 'workspace', false, true)
  assert.match(html, /data-gdsh-shadowed/)
  assert.match(html, /被插件遮蔽/)
  assert.match(html, /data-manage="dsh-skill"/)
})

test('DSH 策略说明不再声称需要重开会话', () => {
  assert.match(DSH_POLICY_NOTE, /重注册存活 agent/)
  assert.match(DSH_POLICY_NOTE, /无需刷新页面/)
  assert.doesNotMatch(DSH_POLICY_NOTE, /重开会话生效/)
})

test('DshSkillRow 使用资源行与开关展示继承来的停用策略', () => {
  const html = renderDshRow(dshSkill({ policy: 'off', policyFrom: 'global', disabled: true }))
  assert.match(html, /class="res-row"/)
  assert.doesNotMatch(html, /class="[^"]*gdsh-/)
  assert.match(html, /data-gdshitem/)
  assert.match(html, /data-gdsh-policy-state="off"/)
  assert.match(html, /data-gdsh-policy-from="global"/)
  assert.doesNotMatch(html, /data-gdsh-shadowed/)
  assert.match(html, /class="tag off">已停用/)
  assert.match(html, /继承全局/)
  assert.match(html, /role="switch"/)
  assert.doesNotMatch(html, /role="switch"[^>]*checked/)
  assert.match(html, /data-manage="dsh-skill"/)
})

test('DshSkillRow 对本层启用使用已打开的开关', () => {
  const html = renderDshRow(dshSkill({ policyFrom: 'workspace' }))
  assert.match(html, /本层覆盖/)
  assert.match(html, /role="switch"[^>]*checked/)
  assert.doesNotMatch(html, /role="switch"[^>]*disabled/)
})

test('DshSkillRow 在全局作用域只保留策略来源', () => {
  const html = renderDshRow(dshSkill(), 'global')
  assert.match(html, /默认/)
  assert.match(html, /role="switch"[^>]*checked/)
  assert.doesNotMatch(html, /data-gdsh-policy-locked/)
  assert.doesNotMatch(html, /用户 \.dsh/)
  assert.doesNotMatch(html, /test/)
  assert.doesNotMatch(html, /·/)
})

test('DshSkillRow 对模型与用户都不可调用的技能显示仅人工', () => {
  const html = renderDshRow(dshSkill({ model: false, user: false }))
  assert.match(html, /class="r-main"/)
  assert.match(html, />仅人工</)
  assert.match(html, /模型不会自动调用/)
  assert.doesNotMatch(html, /info-icon/)
  assert.doesNotMatch(html, /◆/)
  assert.doesNotMatch(html, /仅用户/)
  assert.doesNotMatch(html, /不可调用/)
})

test('DshSkillRow 将仅模型标签收拢在名称右侧', () => {
  const html = renderDshRow(dshSkill({ model: true, user: false }))
  assert.match(html, /class="r-main"><span class="c-label">demo<\/span><span class="tag"[^>]*>仅模型<\/span>/)
  assert.doesNotMatch(html, /◆/)
})

test('DshSkillRow 对项目技能显示禁用的开关与 Git 管理说明', () => {
  const html = renderDshRow(dshSkill({
    source: 'project-agents',
    origin: 'workspace',
    rootPriority: 2,
    rootLabel: '项目 .agents',
    canDisable: false,
  }))
  assert.match(html, /data-gdsh-policy-locked/)
  assert.match(html, /项目 \.agents · Git 管理只读 · 不可停用/)
  assert.match(html, /role="switch"[^>]*disabled/)
  assert.match(html, /data-manage="dsh-skill"/)
})

test('DshSkillRow 标记未保存的技能策略草稿', () => {
  const html = renderDshRow(dshSkill(), 'workspace', true)
  assert.match(html, /data-gdsh-pending="1"/)
  assert.match(html, /data-gdsh-policy-pending/)
  assert.match(html, />未保存</)
})

test('SectionGroup 只读策略组仍提供全选和清空', () => {
  const html = renderToStaticMarkup(createElement(SectionGroup, {
    title: '用户级 agents',
    selected: 1,
    total: 2,
    readonly: true,
    countText: '1/2',
    showActions: true,
    onAll: () => {},
    onClear: () => {},
    children: null,
  }))
  assert.match(html, /data-readonly="1"/)
  assert.match(html, /class="count">1\/2</)
  assert.match(html, /全选/)
  assert.match(html, /清空/)
})

test('SectionGroup 在策略组无可停用技能时禁用批量按钮', () => {
  const html = renderToStaticMarkup(createElement(SectionGroup, {
    title: 'Git 组',
    selected: 0,
    total: 1,
    readonly: true,
    showActions: true,
    actionsDisabled: true,
    onAll: () => {},
    onClear: () => {},
    children: null,
  }))
  assert.match(html, /<button[^>]*disabled=""[^>]*>全选<\/button>/)
  assert.match(html, /<button[^>]*disabled=""[^>]*>清空<\/button>/)
})

test('SkillSourceEditor 在文本变化时允许保存', () => {
  const state: SkillSourceState = { status: 'ready', name: 'demo', raw: detail.raw + '\n修改', sha256: detail.sha256 }
  const html = renderToStaticMarkup(createElement(SkillSourceEditor, {
    detail,
    state,
    onChange: () => {},
    onSave: () => {},
    onReload: () => {},
  }))
  assert.match(html, /data-dshsource-save(?! [^>]*disabled)/)
})

test('SkillSourceEditor 冲突时显示 SHA 并禁止保存', () => {
  const state: SkillSourceState = {
    status: 'conflict',
    name: 'demo',
    raw: detail.raw,
    sha256: detail.sha256,
    conflictSha: 'b'.repeat(64),
    error: '源文件已变更',
  }
  const html = renderToStaticMarkup(createElement(SkillSourceEditor, {
    detail,
    state,
    onChange: () => {},
    onSave: () => {},
    onReload: () => {},
  }))
  assert.match(html, /data-dshsource-status="conflict"/)
  assert.match(html, new RegExp('data-dshsource-conflict="' + 'b'.repeat(64) + '"'))
  assert.match(html, /data-dshsource-save[^>]*disabled/)
})
test('DshSkillRow 按来源区分 project-dsh / project-agents / runtime 的不可停用说明', () => {
  const projectDsh = renderDshRow(dshSkill({
    source: 'project-dsh',
    origin: 'workspace',
    rootPriority: 1,
    rootLabel: '项目 .dsh',
    canDisable: false,
  }))
  assert.match(projectDsh, /项目 \.dsh · 可受控编辑源文件 · 运行时不可停用/)
  assert.doesNotMatch(projectDsh, /Git 管理/)

  const projectAgents = renderDshRow(dshSkill({
    source: 'project-agents',
    origin: 'workspace',
    rootPriority: 2,
    rootLabel: '项目 .agents',
    canDisable: false,
  }))
  assert.match(projectAgents, /项目 \.agents · Git 管理只读 · 不可停用/)

  const runtime = renderDshRow(dshSkill({ source: 'runtime', canDisable: false }))
  assert.match(runtime, /插件运行时 · 不可停用/)

  const unknown = renderDshRow(dshSkill({ source: 'custom-source', canDisable: false }))
  assert.match(unknown, /custom-source/)
  assert.doesNotMatch(unknown, /Git 管理/)
})

test('DshSkillRow 在跨作用域保护下禁用停用/启用开关', () => {
  const html = renderDshRow(dshSkill(), 'workspace', false, false, true)
  assert.match(html, /role="switch"[^>]*disabled/)
})

test('GroupEditor 在配置集跨作用域时显示横幅与切换入口', () => {
  const group: Group = {
    id: 'g1',
    name: '工作区组',
    scope: { kind: 'workspace', id: 'ws-1' },
    enabled: true,
    items: [],
  }
  const bootstrap: Bootstrap = {
    workspaces: [{ id: 'ws-1', title: 'repo', path: 'E:/repo', trusted: true, current: true }],
    sections: [],
    skills: [],
    servers: [],
    groups: [group],
    customs: [],
    activeGroup: {},
    disabledPrompts: [],
    copy: {} as CopyStrings,
  }
  const host: HostPort = {
    bootstrap: () => bootstrap,
    testConnection: async () => ({ status: 'connected', tools: [], message: '', toast: '' }),
  }
  const html = renderToStaticMarkup(createElement(AppViewModelProvider, { host },
    createElement(GroupEditor, { g: group })))
  assert.match(html, /data-gdsh-cross-scope/)
  assert.match(html, /data-gdsh-switch-scope/)
  assert.match(html, /当前配置集属于 工作区 · repo/)
  assert.match(html, /data-gdsh-summary/)
  assert.match(html, /DSH 0\/0 已启用/)
  assert.match(html, /仅名称\/描述元数据，不含正文/)
})
test('ItemList 显示技能筛选、DSH 来源筛选与结果计数', () => {
  const bootstrap: Bootstrap = {
    workspaces: [{ id: 'ws-1', title: 'repo', path: 'E:/repo', trusted: true, current: true }],
    sections: [],
    skills: [{
      name: 'alpha', label: 'Alpha', scope: 'global', bytes: 12,
      model: true, user: false, desc: '演示', text: 'x',
      copiedFrom: { from: 'global', name: 'global-demo', source: 'oh-my-dsh', sha256: 'a'.repeat(64), at: '2026-01-02T03:04:05.000Z' },
    }],
    servers: [], groups: [], customs: [], activeGroup: {}, disabledPrompts: [],
    copy: {} as CopyStrings,
  }
  const host: HostPort = {
    bootstrap: () => bootstrap,
    testConnection: async () => ({ status: 'connected', tools: [], message: '', toast: '' }),
  }
  const html = renderToStaticMarkup(createElement(AppViewModelProvider, { host }, createElement(SkillList)))
  assert.match(html, /data-skfilter/)
  assert.match(html, /data-dshsourcefilter/)
  assert.match(html, /<option value="all"[^>]*>全部<\/option>/)
  assert.match(html, /<option value="disabled">已停用<\/option>/)
  assert.match(html, /<option value="override">本层覆盖<\/option>/)
  assert.match(html, /data-skill-filter-count/)
  assert.match(html, /结果：插件\s*1\s*\/\s*DSH\s*0/)
  assert.match(html, /data-skill-copied-from/)
  assert.match(html, /复制自全局/)
})

test('SkillCopyMeta 标明复制来源与上游 SHA，SkillCopyNote 说明不跟随上游', () => {
  const meta = renderToStaticMarkup(createElement('dl', null, createElement(SkillCopyMeta, {
    copiedFrom: {
      from: 'global' as const,
      name: 'global-demo',
      source: 'oh-my-dsh',
      sha256: 'a'.repeat(64),
      at: '2026-01-02T03:04:05.000Z',
    },
  })))
  assert.match(meta, /data-skill-copied-from/)
  assert.match(meta, /复制自 全局 DSH 技能 global-demo/)
  assert.match(meta, /上游 SHA-256 aaaaaaaaaaaa/)
  const note = renderToStaticMarkup(createElement(SkillCopyNote))
  assert.match(note, /data-skill-copy-note/)
  assert.match(note, /副本是复制时的快照，不随上游更新/)
  assert.match(note, /不保留后续校验链/)
})

test('DshBulkBar 只在有选中项时显示批量复制入口', () => {
  const empty = renderToStaticMarkup(createElement(DshBulkBar, {
    selected: [], onCopy: () => {}, onClear: () => {},
  }))
  assert.equal(empty, '')
  const html = renderToStaticMarkup(createElement(DshBulkBar, {
    selected: ['alpha', 'beta'], onCopy: () => {}, onClear: () => {},
  }))
  assert.match(html, /data-dshbulk/)
  assert.match(html, /data-dshsel="true">已选 2 个 DSH 技能/)
  assert.match(html, /data-dshbulk-note[^>]*>勾选用于批量复制到当前工作区；不会加入生效配置集，也不会改变 DSH 策略。配置集成员请到配置集页勾选。/)
  assert.match(html, /data-dshbulk-copy[^>]*>复制所选到工作区/)
  assert.match(html, /data-dshbulk-clear/)
})


test('SkillTextStatusNote 显示加载态，失败时保留正文错误与重试入口', () => {
  const loading = renderToStaticMarkup(createElement(SkillTextStatusNote, {
    status: { status: 'loading' },
    onRetry: () => {},
  }))
  assert.match(loading, /data-skill-text-loading/)
  assert.match(loading, /正在读取技能正文/)
  assert.doesNotMatch(loading, /data-skill-text-retry/)

  const failed = renderToStaticMarkup(createElement(SkillTextStatusNote, {
    status: { status: 'error', error: 'boom' },
    onRetry: () => {},
  }))
  assert.match(failed, /data-skill-text-error/)
  assert.match(failed, /读取技能正文失败：boom/)
  assert.match(failed, /data-skill-text-retry/)
})

test('SkillSnapshotNote 说明正文按需读取并警告不要写入凭据', () => {
  const html = renderToStaticMarkup(createElement(SkillSnapshotNote))
  assert.match(html, /data-skill-snapshot-note/)
  assert.match(html, /技能正文不随 bootstrap 快照下发/)
  assert.match(html, /按需读取/)
  assert.match(html, /不要把密钥\/内部凭据写进技能正文/)
})


test('ItemRow 对未加载正文的技能给出加载入口，预览文本拒绝半份内容', () => {
  const state = makeInitialState({
    workspaces: [],
    sections: [],
    skills: [{
      name: 'alpha', label: 'Alpha', scope: 'global', bytes: 4,
      model: true, user: false, desc: 'd', text: undefined, tokens: 2,
    }],
    servers: [],
    groups: [{
      id: 'g1', name: '组一', scope: { kind: 'global' }, enabled: true,
      items: [{ kind: 'skill', name: 'alpha' }],
    }],
    customs: [],
    activeGroup: { 'global:': 'g1' },
    disabledPrompts: [],
    copy: {} as CopyStrings,
  })
  const html = renderToStaticMarkup(createElement(ItemRow, {
    it: { kind: 'skill', name: 'alpha' },
    state,
    selectors,
    expanded: false,
    onToggle: () => {},
    onLoadSkill: () => {},
  }))
  assert.match(html, /data-skill-text-row/)
  assert.match(html, /data-skill-text-load/)
  assert.match(html, /加载正文/)
  assert.doesNotMatch(html, /（空）/)
  assert.equal(buildEffectiveText(state, selectors), null)

  const loaded = { ...state, skills: state.skills.map((skill) => ({ ...skill, text: 'BODY' })) }
  const loadedHtml = renderToStaticMarkup(createElement(ItemRow, {
    it: { kind: 'skill', name: 'alpha' },
    state: loaded,
    selectors,
    expanded: false,
    onToggle: () => {},
    onLoadSkill: () => {},
  }))
  assert.match(loadedHtml, /BODY/)
  assert.doesNotMatch(loadedHtml, /data-skill-text-load/)
  assert.match(buildEffectiveText(loaded, selectors) ?? '', /## 技能：alpha/)
})

// SSR 不能点击 GroupEditor 内部的筛选按钮；用最小 hook 调度器渲染两次：
// 第一次拿到真实按钮并触发其 onClick，第二次按更新后的筛选状态渲染，避免改动行为源码。
function renderGroupEditorWithFilter(filter: 'selected' | 'unselected', g: Group, dshSkills?: DshSkill[]): string {
  const dsh: DshSkill = {
    name: 'alpha', description: '演示技能', source: 'user-dsh', provider: 'user',
    model: true, user: true, origin: 'global', rootPriority: 2, rootLabel: '用户 .dsh',
    canDisable: true, policy: 'on', policyFrom: 'default', disabled: false,
  }
  const skills = dshSkills ?? [dsh]
  const bootstrap: Bootstrap = {
    workspaces: [{ id: 'ws-1', title: 'repo', path: 'E:/repo', trusted: true, current: true }],
    sections: [], skills: [], servers: [], groups: [g], customs: [], activeGroup: {},
    disabledPrompts: [], copy: {} as CopyStrings,
  }
  const state = makeInitialState(bootstrap)
  state.scope = { kind: 'workspace', id: 'ws-1' }
  state.groups = [g]
  state.catalog = {
    status: 'ready',
    result: { scannedAt: '2026-01-02T03:04:05.000Z', skills, errors: [] },
    error: null,
  }
  const internals = React as unknown as {
    __SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED: {
      ReactCurrentDispatcher: { current: unknown }
    }
  }
  const dispatcherBox = internals.__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED.ReactCurrentDispatcher
  const realDispatcher = dispatcherBox.current
  const cells: unknown[] = []
  const refs: Array<{ current: unknown }> = []
  let index = 0
  const dispatcher = {
    useState(initial: unknown) {
      const at = index++
      if (!(at in cells)) cells[at] = typeof initial === 'function' ? (initial as () => unknown)() : initial
      return [cells[at], (next: unknown) => {
        cells[at] = typeof next === 'function' ? (next as (prev: unknown) => unknown)(cells[at]) : next
      }]
    },
    useEffect() {},
    useMemo(factory: () => unknown) { return factory() },
    useCallback(fn: unknown) { return fn },
    useRef(initial: unknown) {
      const at = index++
      if (!(at in refs)) refs[at] = { current: initial }
      return refs[at]
    },
    useContext() { return { state, actions: {}, selectors } },
  }
  const renderOnce = () => {
    index = 0
    return (GroupEditor as unknown as (props: { g: Group }) => ReturnType<typeof createElement>)({ g })
  }
  const findButton = (node: unknown, label: string): { props: { onClick: () => void } } | null => {
    if (!node || typeof node !== 'object') return null
    const element = node as { props?: { children?: unknown; onClick?: () => void } }
    if (element.props?.children === label && element.props.onClick) {
      return element as { props: { onClick: () => void } }
    }
    const children = element.props?.children
    for (const child of Array.isArray(children) ? children : [children]) {
      const found = findButton(child, label)
      if (found) return found
    }
    return null
  }
  dispatcherBox.current = dispatcher
  try {
    const first = renderOnce()
    const button = findButton(first, filter === 'selected' ? '已包含' : '未包含')
    assert.ok(button, '过滤按钮应存在')
    button.props.onClick()
    return renderToStaticMarkup(renderOnce())
  } finally {
    dispatcherBox.current = realDispatcher
  }
}

test('GroupEditor 在已包含/未包含筛选下仍显示 DSH 行并解释筛选边界', () => {
  const g: Group = {
    id: 'g-filter', name: '筛选组', scope: { kind: 'workspace', id: 'ws-1' },
    enabled: true, items: [],
  }
  for (const filter of ['selected', 'unselected'] as const) {
    const html = renderGroupEditorWithFilter(filter, g)
    assert.match(html, /data-gdshitem[^>]*data-name="alpha"/)
    assert.match(html, /data-gdsh-filter-note/)
    assert.match(html, new RegExp('「' + (filter === 'selected' ? '已包含' : '未包含') + '」只筛本配置集的勾选'))
    assert.match(html, /DSH 技能开关不属于组条目/)
    assert.match(html, /下面仍显示全部匹配搜索的 DSH 技能/)
    assert.match(html, new RegExp('<button[^>]*aria-pressed="true"[^>]*>' + (filter === 'selected' ? '已包含' : '未包含') + '<\\/button>'))
  }
})

test('GroupEditor 区分插件技能计数与 DSH 启用计数', () => {
  const g: Group = {
    id: 'g-count', name: '计数组', scope: { kind: 'workspace', id: 'ws-1' },
    enabled: true, items: [],
  }
  const dshSkills: DshSkill[] = [
    dshSkill({ name: 'alpha', source: 'user-dsh', policy: 'on', disabled: false }),
    dshSkill({ name: 'beta', source: 'user-dsh', policy: 'off', disabled: true }),
    dshSkill({ name: 'gamma', source: 'oh-my-dsh', provider: 'runtime', policy: 'on', disabled: false }),
  ]
  const html = renderGroupEditorWithFilter('selected', g, dshSkills)
  assert.match(html, /插件技能/)
  assert.match(html, /class="count"[^>]*data-gdshcount[^>]*>DSH 2\/3 启用/)
  assert.match(html, /class="muted"[^>]*data-gdsh-tokens[^>]*>\s*\d+ t/)
  assert.match(html, /各组相加等于上方 DSH 总数/)
  assert.match(html, /1\/2 启用/)
  assert.match(html, /1\/1 启用/)
})

function skillListState(catalog: AppState['catalog']): AppState {
  const bootstrap: Bootstrap = {
    workspaces: [{ id: 'ws-1', title: 'repo', path: 'E:/repo', trusted: true, current: true }],
    sections: [], skills: [], servers: [], groups: [], customs: [], activeGroup: {},
    disabledPrompts: [], copy: {} as CopyStrings,
  }
  const state = makeInitialState(bootstrap)
  state.scope = { kind: 'global', id: null }
  state.catalog = catalog
  return state
}

function renderSkillList(state: AppState, actions: Actions): { tree: ReturnType<typeof createElement>; html: string } {
  const internals = React as unknown as {
    __SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED: {
      ReactCurrentDispatcher: { current: unknown }
    }
  }
  const dispatcherBox = internals.__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED.ReactCurrentDispatcher
  const realDispatcher = dispatcherBox.current
  const cells: unknown[] = []
  let index = 0
  dispatcherBox.current = {
    useContext() { return { state, actions, selectors } },
    useState(initial: unknown) {
      const at = index++
      if (!(at in cells)) cells[at] = typeof initial === 'function' ? (initial as () => unknown)() : initial
      return [cells[at], (next: unknown) => { cells[at] = typeof next === 'function' ? (next as (prev: unknown) => unknown)(cells[at]) : next }]
    },
    useEffect() {},
    useMemo(factory: () => unknown) { return factory() },
    useCallback(fn: unknown) { return fn },
    useRef(initial: unknown) { return { current: initial } },
  }
  try {
    index = 0
    const tree = (SkillList as unknown as () => ReturnType<typeof createElement>)()
    return { tree, html: renderToStaticMarkup(tree) }
  } finally {
    dispatcherBox.current = realDispatcher
  }
}

function findElementByProp(node: unknown, prop: string, seen = new Set<unknown>()): { props: Record<string, () => void> } | null {
  if (!node || typeof node !== 'object' || seen.has(node)) return null
  seen.add(node)
  const element = node as { props?: Record<string, unknown> }
  if (element.props && prop in element.props) return element as { props: Record<string, () => void> }
  for (const value of Object.values(element.props ?? {})) {
    if (Array.isArray(value)) {
      for (const child of value) {
        const found = findElementByProp(child, prop, seen)
        if (found) return found
      }
    } else {
      const found = findElementByProp(value, prop, seen)
      if (found) return found
    }
  }
  return null
}

test('SkillList 在 DSH 目录失败时提供重试，加载中禁用', () => {
  let retries = 0
  const errorState = skillListState({ status: 'error', error: '注册表不可读' })
  const errorView = renderSkillList(errorState, {
    loadDshSkills: () => { retries += 1 }, openSkillAdd: () => {},
  } as unknown as Actions)
  assert.match(errorView.html, /DSH 技能读取失败：注册表不可读/)
  const retry = findElementByProp(errorView.tree, 'data-dshretry')
  assert.ok(retry, '错误态应提供重试按钮')
  retry.props.onClick()
  assert.equal(retries, 1)

  const loadingView = renderSkillList(skillListState({ status: 'loading' }), {} as Actions)
  assert.match(loadingView.html, /正在读取 DSH 技能注册表/)
  assert.match(loadingView.html, /data-dshretry/)
  assert.match(loadingView.html, /<button[^>]*data-dshretry[^>]*disabled=""/)
})

test('SkillList 插件技能为空时给出添加入口，并重命名来源开关', () => {
  let opened = 0
  const view = renderSkillList(skillListState({ status: 'ready', result: { scannedAt: '', skills: [], errors: [] }, error: null }), {
    openSkillAdd: () => { opened += 1 },
  } as unknown as Actions)
  assert.match(view.html, /data-skill-empty-add/)
  assert.match(view.html, /添加技能/)
  const add = findElementByProp(view.tree, 'data-skill-empty-add')
  assert.ok(add)
  add.props.onClick()
  assert.equal(opened, 1)
  assert.match(view.html, /显示内置来源技能/)
  assert.match(view.html, /同时隐藏本插件 bundled 技能与 DSH source=bundled 技能/)
  assert.doesNotMatch(view.html, /显示插件自带技能/)
})

test('TopBar 与 index.html 标题覆盖提示词、技能与 MCP', () => {
  const bootstrap: Bootstrap = {
    workspaces: [], sections: [], skills: [], servers: [], groups: [], customs: [], activeGroup: {},
    disabledPrompts: [], copy: {} as CopyStrings,
  }
  const host: HostPort = {
    bootstrap: () => bootstrap,
    testConnection: async () => ({ status: 'connected', tools: [], message: '', toast: '' }),
  }
  const html = renderToStaticMarkup(createElement(AppViewModelProvider, { host }, createElement(TopBar)))
  assert.match(html, /<h1>提示词、技能与 MCP<\/h1>/)
  assert.match(html, /data-store-locks/)
  assert.match(html, />存储锁</)
  assert.doesNotMatch(html, /系统提示词/)

  const indexHtml = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8')
  const title = /<title>([^<]*)<\/title>/i.exec(indexHtml)?.[1] ?? ''
  assert.match(title, /提示词、技能与 MCP/)
  assert.doesNotMatch(title, /系统提示词/)
  assert.doesNotMatch(title, /布局稿/)
})

test('index.html 标题覆盖提示词、技能与 MCP', () => {
  const indexHtml = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8')
  const title = /<title>([^<]*)<\/title>/i.exec(indexHtml)?.[1] ?? ''
  assert.match(title, /提示词、技能与 MCP/)
  assert.doesNotMatch(title, /系统提示词/)
  assert.doesNotMatch(title, /布局稿/)
})

test('StoreLocksBody 显示状态与可清理入口，并只对可清理锁二次确认', () => {
  const base = {
    path: 'E:/state/store.lock',
    mtimeMs: 1,
    size: 12,
    fingerprint: '1:12:3',
    reason: '进程 123 已退出，锁是残留',
  }
  const stale = { ...base, kind: 'global' as const, status: 'stale' as const, pid: 123, createdAt: '2026-01-01T00:00:00.000Z', removable: true }
  const held = { ...base, kind: 'workspace' as const, id: 'ws-1', status: 'held' as const, pid: 456, removable: false, reason: '锁由存活进程 456 持有' }
  const state: StoreLocksState = { status: 'ready', locks: [stale, held], error: null, clearingKey: null }
  const render = (overrides: Partial<StoreLocksState> = {}, confirmKey: string | null = null) =>
    renderToStaticMarkup(createElement(StoreLocksBody, {
      state: { ...state, ...overrides },
      confirmKey,
      onAskClear: () => {},
      onConfirmClear: () => {},
      onCancelClear: () => {},
      onRefresh: () => {},
      onClose: () => {},
    }))

  const html = render()
  assert.match(html, /data-store-lock="global:"/)
  assert.match(html, /data-store-lock="workspace:ws-1"/)
  assert.match(html, /残留/)
  assert.match(html, /持有中/)
  assert.match(html, /pid 123/)
  assert.match(html, /data-store-lock-clear/)
  assert.match(html, /data-store-lock-refresh/)
  assert.equal((html.match(/data-store-lock-clear/g) ?? []).length, 1)
  assert.doesNotMatch(html, /data-store-lock-confirm/)

  const confirm = render({}, 'global:')
  assert.match(confirm, /data-store-lock-confirm-box/)
  assert.match(confirm, /data-store-lock-confirm/)
  assert.match(confirm, /data-store-lock-cancel/)
  assert.match(confirm, /确认删除这个残留锁/)
  assert.equal((confirm.match(/data-store-lock-clear/g) ?? []).length, 0)

  const absent = render({ locks: [{ ...base, kind: 'global', status: 'absent', removable: false, reason: '无锁文件' }] })
  assert.match(absent, /无锁文件/)

  const failed = render({ status: 'error', locks: [], error: 'E_LOCKED: 读取失败' })
  assert.match(failed, /data-store-lock-error/)
  assert.match(failed, /E_LOCKED: 读取失败/)
  assert.match(failed, /data-store-lock-refresh/)
})

test('SectionGroup 在批量按钮旁显示操作影响范围', () => {
  const html = renderToStaticMarkup(createElement(SectionGroup, {
    title: '用户 .dsh',
    selected: 1,
    total: 2,
    showActions: true,
    actionsImpact: '将影响 1/1 项（1 项不可停用）',
    onAll: () => {},
    onClear: () => {},
  }, null))
  assert.match(html, /data-group-impact/)
  assert.match(html, /将影响 1\/1 项（1 项不可停用）/)
  assert.match(html, /全选/)
  assert.match(html, /清空/)
})

test('GroupEditor 在批量组头显示本插件与 DSH 影响范围', () => {
  const g: Group = {
    id: 'g-impact', name: '影响组', scope: { kind: 'workspace', id: 'ws-1' },
    enabled: true, items: [],
  }
  const html = renderGroupEditorWithFilter('selected', g, [
    dshSkill(),
    dshSkill({ name: 'locked-beta', canDisable: false }),
  ])
  assert.match(html, /data-group-impact="true">将影响 0\/0 项/)
  assert.match(html, /data-group-impact="true">将影响 1\/2 项（1 项不可停用）/)
})

test('GroupEditor 跨作用域时组头只提示先切换，不声称会写入', () => {
  const g: Group = {
    id: 'g-impact-global', name: '全局组', scope: { kind: 'global', id: null },
    enabled: true, items: [],
  }
  const html = renderGroupEditorWithFilter('selected', g)
  assert.match(html, /data-group-impact="true">跨作用域不可修改，请先切换/)
  assert.doesNotMatch(html, /data-group-impact="true">将影响 1\/1 项/)
})

test('DSH 策略确认弹窗按 next 说明作用域、即时重注册与影子限制', () => {
  const modal = (next: 'on' | 'off' | 'inherit'): DshPolicyConfirmModal => ({
    type: 'dshPolicyConfirm', name: 'demo', source: 'user-dsh', next,
  })
  const render = (next: 'on' | 'off' | 'inherit', scopeKind: 'global' | 'workspace' = 'workspace', error: string | null = null) =>
    renderToStaticMarkup(createElement(DshPolicyConfirmBody, {
      m: modal(next), scopeKind, pending: false, error, onConfirm: () => {}, onCancel: () => {},
    }))

  for (const next of ['on', 'off', 'inherit'] as const) {
    const html = render(next)
    assert.match(html, /data-dsh-policy-confirm/)
    assert.match(html, /当前工作区：仅当前工作区/)
    assert.match(html, /宿主即时重注册存活 agent/)
    assert.match(html, /模型下一轮按新策略生效/)
    assert.match(html, /已装配的当前轮次不会重写/)
    assert.match(html, /已加载的正文不会被撤回/)
  }

  const off = render('off')
  assert.match(off, /data-dsh-policy-shadow/)
  assert.match(off, /宿主没有生成影子/)
  assert.match(off, /不保证该技能绝对不可调用/)
  assert.doesNotMatch(render('on'), /data-dsh-policy-shadow/)

  const inheritWs = render('inherit')
  assert.match(inheritWs, /确认继承全局/)
  assert.match(inheritWs, /删除当前工作区的本层覆盖/)
  const inheritGlobal = render('inherit', 'global')
  assert.match(inheritGlobal, /全局：影响所有工作区/)
  assert.match(inheritGlobal, /确认恢复默认/)

  const failed = render('on', 'workspace', '宿主拒绝了本次写入')
  assert.match(failed, /data-dsh-policy-error/)
  assert.match(failed, /宿主拒绝了本次写入/)
  assert.match(failed, /取消/)
})

test('继承全局技能的编辑说明工作区覆盖与改全局入口', () => {
  const html = renderToStaticMarkup(createElement(SkillForkNote))
  assert.match(html, /data-skill-fork-note/)
  assert.match(html, /全局定义/)
  assert.match(html, /保存会在当前工作区创建覆盖/)
  assert.match(html, /全局与其他工作区不变/)
  assert.match(html, /要改全局请切到全局作用域/)

  const actionable = renderToStaticMarkup(createElement(SkillForkNote, { onSaveGlobal: () => undefined }))
  assert.match(actionable, /data-skill-fork-global/)
  assert.match(actionable, /改为全局保存/)
  assert.match(actionable, /要改全局可直接点/)
})
const policyMeta = makeInitialState({
  workspaces: [{ id: 'ws-1', title: 'repo', path: 'E:/repo', trusted: true, current: true }],
  sections: [], skills: [], servers: [], groups: [], customs: [],
  activeGroup: {}, disabledPrompts: [], copy: {} as CopyStrings,
}).meta

test('DshPolicyActions 跨作用域时禁止写策略并提供切换入口', () => {
  const html = renderToStaticMarkup(createElement(DshPolicyActions, {
    dsh: dshSkill(),
    currentScope: { kind: 'workspace', id: 'ws-1' },
    policyScope: { kind: 'global', id: null },
    meta: policyMeta,
    onOpen: () => {},
    onSwitchScope: () => {},
  }))
  assert.match(html, /data-dsh-policy-scope-guard/)
  assert.match(html, /详情来自 全局/)
  assert.match(html, /当前是 工作区 · repo/)
  assert.match(html, /data-dsh-policy-scope-switch/)
  assert.match(html, /data-dsh-policy-scope-guard-disabled="true"/)
  assert.match(html, /data-dsh-policy="off" disabled=""/)
  assert.match(html, /data-dsh-policy="on" disabled=""/)
})

test('DshPolicyActions 同作用域或无绑定作用域时不拦截', () => {
  const local = renderToStaticMarkup(createElement(DshPolicyActions, {
    dsh: dshSkill(),
    currentScope: { kind: 'workspace', id: 'ws-1' },
    policyScope: { kind: 'workspace', id: 'ws-1' },
    meta: policyMeta,
    onOpen: () => {},
    onSwitchScope: () => {},
  }))
  assert.doesNotMatch(local, /data-dsh-policy-scope-guard/)
  assert.doesNotMatch(local, /data-dsh-policy="off" disabled=""/)

  const unbound = renderToStaticMarkup(createElement(DshPolicyActions, {
    dsh: dshSkill(),
    currentScope: { kind: 'workspace', id: 'ws-1' },
    meta: policyMeta,
    onOpen: () => {},
    onSwitchScope: () => {},
  }))
  assert.doesNotMatch(unbound, /data-dsh-policy-scope-guard/)
  assert.doesNotMatch(unbound, /data-dsh-policy="off" disabled=""/)
})
