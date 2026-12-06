/** 提示词详情：元信息、正文与自定义条目操作。 */

import { CopyOutlined, DeleteOutlined, EditOutlined } from '@ant-design/icons'
import { Alert, Button, Descriptions, Space, Tag, Typography } from 'antd'
import type { CustomPromptRecord, GroupRecord } from '../../../shared/types'
import { DetailHeader } from '../../shared/ui/DetailHeader'
import { EmptyState } from '../../shared/ui/EmptyState'
import { IconButton } from '../../shared/ui/IconButton'
import { MarkdownView } from '../../shared/ui/MarkdownView'
import type { PromptDetailView } from './selectors'

export type PromptGate =
  | { kind: 'local'; name: string }
  | { kind: 'inherited'; name: string }
  | { kind: 'none' }

export interface PromptDetailProps {
  detail: PromptDetailView
  custom: CustomPromptRecord | null
  groups: GroupRecord[]
  gate: PromptGate
  onCopy: () => void
  onEdit: () => void
  onDelete: () => void
  onConfigure: () => void
  onOpenGroups: () => void
}

function groupLabel(
  groups: GroupRecord[],
  readOnly: boolean,
  kind: string,
  gate: PromptGate,
): string {
  if (groups.length > 0) return groups.map((group) => group.name).join('、')
  if (kind === 'context') return '始终注入，不参与配置集'
  if (kind === 'custom') {
    if (gate.kind === 'local') return '随生效配置集「' + gate.name + '」自动注入'
    if (gate.kind === 'inherited') return '上层配置集「' + gate.name + '」不注入本层自定义'
    return '尚未生效：本层没有生效配置集'
  }
  return readOnly ? '未加入生效配置集' : '—'
}

/** 提示词详情：元信息、Markdown 正文与自定义条目操作。 */
export function PromptDetail({
  detail,
  custom,
  groups,
  gate,
  onCopy,
  onEdit,
  onDelete,
  onConfigure,
  onOpenGroups,
}: PromptDetailProps) {
  const isCustom = detail.selection.kind === 'custom'
  const disabled = isCustom && custom?.enabled === false
  return (
    <div className="csmm-prompts-detail">
      <DetailHeader
        title={detail.title}
        meta={
          <Space size={[6, 4]} wrap>
            <Tag>{detail.kindLabel}</Tag>
            {detail.readOnly ? <Tag>只读</Tag> : null}
            {disabled ? <Tag color="warning">已停用</Tag> : null}
          </Space>
        }
        actions={
          <Space size={4}>
            <IconButton label="复制全文" icon={<CopyOutlined />} onClick={onCopy} />
            {isCustom ? (
              <>
                <IconButton label="编辑自定义提示词" icon={<EditOutlined />} onClick={onEdit} />
                <IconButton label="删除自定义提示词" icon={<DeleteOutlined />} onClick={onDelete} />
              </>
            ) : null}
          </Space>
        }
      />

      <Descriptions className="csmm-prompts-facts" size="small" column={1} bordered>
        <Descriptions.Item label="来源">{detail.source}</Descriptions.Item>
        <Descriptions.Item label="体积">
          {detail.tokens} tokens · {detail.text.length} 字
        </Descriptions.Item>
        <Descriptions.Item label="配置集">
          {groupLabel(groups, detail.readOnly, detail.selection.kind, gate)}
        </Descriptions.Item>
      </Descriptions>

      {isCustom && gate.kind !== 'local' ? (
        <Alert
          className="csmm-prompts-gate-alert"
          type="warning"
          showIcon
          title={
            gate.kind === 'inherited'
              ? '上层生效配置集不会注入本层自定义提示词'
              : '还差一步：没有生效配置集'
          }
          description={
            gate.kind === 'inherited'
              ? '当前只继承上层装配；本层自定义提示词要进入 agent，必须在本层启用一个配置集。'
              : '自定义提示词保存后只会写入本层；先启用一个配置集，它才会随装配进入 agent。'
          }
          action={
            <Button size="small" onClick={onOpenGroups}>
              去配置集启用
            </Button>
          }
        />
      ) : null}

      {detail.text.trim() ? (
        <MarkdownView
          className="csmm-prompts-body"
          source={detail.text}
          ariaLabel={`${detail.title} 正文`}
        />
      ) : (
        <EmptyState title="正文为空" description="该提示词没有可显示的内容。" />
      )}

      <div className="csmm-prompts-footnote">
        {detail.selection.kind === 'context' ? (
          <Typography.Text type="secondary">
            运行上下文由宿主在每轮装配时注入，只读且不参与配置集。
          </Typography.Text>
        ) : detail.readOnly ? (
          <Button onClick={onConfigure}>在配置集中编辑</Button>
        ) : (
          <Typography.Text type="secondary">
            {gate.kind === 'local'
              ? '当前生效配置集「' +
                gate.name +
                '」存在：启用状态下，自定义提示词会在下一轮自动拼入装配；停用即移除。'
              : gate.kind === 'inherited'
                ? '上层生效配置集只装配上层的自定义提示词；本层条目要进入 agent，需要在本层启用配置集。'
                : '没有生效配置集时不会注入任何提示词段、工具或自定义提示词。'}
          </Typography.Text>
        )}
      </div>
    </div>
  )
}
