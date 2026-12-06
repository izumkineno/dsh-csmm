/** 技能策略确认：写入作用域、重注册与影子限制。 */

import { Alert, Descriptions, Modal, Space, Tag, Typography } from 'antd'
import type { DshSkill } from '../../../shared/types'
import type { DshPolicyAction } from './selectors'
import { dshSkillOrigin } from './sourceLabels'

export interface SkillPolicyModalProps {
  skill: DshSkill
  action: DshPolicyAction
  scopeKind: 'global' | 'workspace'
  pending: boolean
  error: string | null
  onCancel: () => void
  onConfirm: () => void
}

/** 技能策略确认：说明写入作用域、宿主即时重注册与停用影子限制。 */
export function SkillPolicyModal({
  skill,
  action,
  scopeKind,
  pending,
  error,
  onCancel,
  onConfirm,
}: SkillPolicyModalProps) {
  const title = '确认技能策略'
  return (
    <Modal
      open
      title={title}
      okText={'确认' + action.label}
      cancelText="取消"
      confirmLoading={pending}
      closable={!pending}
      mask={{ closable: !pending }}
      keyboard={!pending}
      onOk={onConfirm}
      onCancel={onCancel}
      destroyOnHidden
    >
      <Space orientation="vertical" size={12} style={{ width: '100%' }}>
        <Typography.Paragraph style={{ marginBottom: 0 }}>
          即将{action.label}
          <Typography.Text strong>「{skill.name}」</Typography.Text>
          （来源 {dshSkillOrigin(skill)}）。
        </Typography.Paragraph>
        <Descriptions size="small" column={1} bordered>
          <Descriptions.Item label="写入作用域">
            {scopeKind === 'global'
              ? '全局：影响所有工作区（各工作区本层覆盖除外）'
              : '当前工作区：仅当前工作区'}
          </Descriptions.Item>
          <Descriptions.Item label="生效方式">
            宿主即时重注册存活
            agent，模型下一轮按新策略生效；已装配的当前轮次不会重写，已加载的正文不会被撤回。
          </Descriptions.Item>
          {action.value === 'inherit' ? (
            <Descriptions.Item label="继承">
              删除当前作用域的本层覆盖，回到{scopeKind === 'workspace' ? '全局' : '默认'}策略。
            </Descriptions.Item>
          ) : null}
        </Descriptions>
        {action.value === 'off' ? (
          <Alert
            type="warning"
            showIcon
            title="停用依赖同名不可调用影子"
            description="若重开会话并刷新技能目录后仍能调用，说明宿主没有生成影子——本插件不保证该技能绝对不可调用。"
          />
        ) : null}
        {error ? <Alert type="error" showIcon title="保存失败" description={error} /> : null}
        <Typography.Text type="secondary">
          <Tag>提示</Tag>
          {pending ? '保存中…' : '确认后立即写入当前作用域。'}
        </Typography.Text>
      </Space>
    </Modal>
  )
}
