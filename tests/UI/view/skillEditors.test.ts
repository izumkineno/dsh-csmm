import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { DshSkill, DshSkillDetail, SkillDraft, SkillSourceState } from '../../../src/UI/contracts'
import SkillEditor from '../../../src/UI/view/components/SkillEditor'
import SkillSourceEditor from '../../../src/UI/view/components/SkillSourceEditor'
import { DshSkillRow, SectionGroup } from '../../../src/UI/view/components/GroupEditor'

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
  assert.match(html, /保存后重开会话生效/)
  assert.match(html, /data-dshsource-save[^>]*disabled/)
  assert.doesNotMatch(html, /data-dshsource-conflict/)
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

const renderDshRow = (skill: DshSkill, scopeKind: 'global' | 'workspace' = 'workspace', pending = false): string =>
  renderToStaticMarkup(createElement(DshSkillRow, {
    skill,
    scopeKind,
    pending,
    onPolicy: () => {},
    onDetails: () => {},
  }))

test('DshSkillRow 使用资源行与开关展示继承来的停用策略', () => {
  const html = renderDshRow(dshSkill({ policy: 'off', policyFrom: 'global', disabled: true }))
  assert.match(html, /class="res-row"/)
  assert.doesNotMatch(html, /class="[^"]*gdsh-/)
  assert.match(html, /data-gdshitem/)
  assert.match(html, /data-gdsh-policy-state="off"/)
  assert.match(html, /data-gdsh-policy-from="global"/)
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
  assert.match(html, /Git 管理 · 不可停用/)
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
