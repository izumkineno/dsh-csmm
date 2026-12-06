/** 插件技能编辑器：元数据、正文与调用策略。 */

import { Alert, Button, Checkbox, Input, Space, Typography } from 'antd'
import { MAX_SKILL_TEXT_BYTES, byteLengthUtf8 } from '../../../shared/skillMarkdown'
import type { SkillDraft } from './state'

export interface SkillEditorProps {
  name: string
  draft: SkillDraft
  dirty: boolean
  inherited: boolean
  saving: boolean
  error: string | null
  onChange: (patch: Partial<SkillDraft>) => void
  onSave: () => void
  onSaveGlobal: () => void
  onRevert: () => void
}

/** 插件技能编辑器：名称只读，显示名称/描述/正文与调用策略可改。 */
export function SkillEditor({
  name,
  draft,
  dirty,
  inherited,
  saving,
  error,
  onChange,
  onSave,
  onSaveGlobal,
  onRevert,
}: SkillEditorProps) {
  const bytes = byteLengthUtf8(draft.text)
  const tooLarge = bytes > MAX_SKILL_TEXT_BYTES

  return (
    <div className="csmm-skill-editor">
      {inherited ? (
        <Alert
          type="info"
          showIcon
          title="该技能继承自全局定义"
          description="保存会在当前工作区创建覆盖，全局定义保持不变；仍要修改全局定义时使用「改为全局保存」。"
        />
      ) : null}
      {error ? <Alert type="error" showIcon title={error} /> : null}
      <div className="csmm-skill-editor-meta">
        <Typography.Text strong>{name}</Typography.Text>
        <Typography.Text type={tooLarge ? 'danger' : 'secondary'}>
          {dirty ? '未保存更改' : '已保存'} · {draft.text.length.toLocaleString()} 字符 ·{' '}
          {bytes.toLocaleString()} 字节
          {tooLarge ? '（超过 ' + MAX_SKILL_TEXT_BYTES.toLocaleString() + ' 字节上限）' : ''}
        </Typography.Text>
      </div>
      <div className="csmm-skill-field">
        <span>显示名称</span>
        <Input
          aria-label="显示名称"
          value={draft.label}
          onChange={(event) => onChange({ label: event.target.value })}
        />
      </div>
      <div className="csmm-skill-field">
        <span>描述</span>
        <Input.TextArea
          aria-label="描述"
          value={draft.desc}
          rows={2}
          onChange={(event) => onChange({ desc: event.target.value })}
        />
      </div>
      <div className="csmm-skill-field">
        <span>正文</span>
        <Input.TextArea
          aria-label="正文"
          value={draft.text}
          rows={16}
          spellCheck={false}
          onChange={(event) => onChange({ text: event.target.value })}
        />
      </div>
      <Space size={[18, 8]} wrap>
        <Checkbox
          checked={draft.model}
          onChange={(event) => onChange({ model: event.target.checked })}
        >
          模型可调用
        </Checkbox>
        <Checkbox
          checked={draft.user}
          onChange={(event) => onChange({ user: event.target.checked })}
        >
          用户可调用
        </Checkbox>
      </Space>
      <Space wrap>
        <Button type="primary" loading={saving} disabled={!dirty} onClick={onSave}>
          保存
        </Button>
        {inherited ? (
          <Button loading={saving} disabled={!dirty} onClick={onSaveGlobal}>
            改为全局保存
          </Button>
        ) : null}
        <Button disabled={!dirty || saving} onClick={onRevert}>
          还原
        </Button>
      </Space>
      <Typography.Text type="secondary">
        保存后宿主会即时重注册存活 agent；当前作用域的下一次调用按新正文生效，无需刷新页面。
      </Typography.Text>
    </div>
  )
}
