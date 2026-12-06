/** 提示词详情：元信息、正文与自定义条目操作。 */

import { CopyOutlined, DeleteOutlined, EditOutlined } from '@ant-design/icons'
import { Button, Descriptions, Space, Tag, Typography } from 'antd'
import type { CustomPromptRecord, GroupRecord } from '../../../shared/types'
import { DetailHeader } from '../../shared/ui/DetailHeader'
import { EmptyState } from '../../shared/ui/EmptyState'
import { IconButton } from '../../shared/ui/IconButton'
import { MarkdownView } from '../../shared/ui/MarkdownView'
import type { PromptDetailView } from './selectors'

export interface PromptDetailProps {
  detail: PromptDetailView
  custom: CustomPromptRecord | null
  groups: GroupRecord[]
  onCopy: () => void
  onEdit: () => void
  onDelete: () => void
  onConfigure: () => void
}

function groupLabel(groups: GroupRecord[], readOnly: boolean, kind: string): string {
  if (groups.length > 0) return groups.map((group) => group.name).join('、')
  if (kind === 'context') return '始终注入，不参与配置集'
  if (kind === 'custom') return '本层自定义，保存即生效'
  return readOnly ? '未加入生效配置集' : '—'
}

/** 提示词详情：元信息、Markdown 正文与自定义条目操作。 */
export function PromptDetail({
  detail,
  custom,
  groups,
  onCopy,
  onEdit,
  onDelete,
  onConfigure,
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
          {groupLabel(groups, detail.readOnly, detail.selection.kind)}
        </Descriptions.Item>
      </Descriptions>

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
            自定义提示词按启用状态参与装配；停用后不会进入生效内容。
          </Typography.Text>
        )}
      </div>
    </div>
  )
}
