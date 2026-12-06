/** 配置集列表行：成员统计、空组与生效标记。 */

import { Space, Tag } from 'antd'
import type { GroupRecord } from '../../../shared/types'
import { EntityRow } from '../../shared/ui/EntityRow'
import { StatusTag } from '../../shared/ui/StatusTag'
import type { GroupCounts } from './selectors'

export interface GroupListRow {
  group: GroupRecord
  counts: GroupCounts
  summary: string
  status: string
  selected: boolean
  active: boolean
  inherited: boolean
}

export interface GroupRowProps {
  row: GroupListRow
  onSelect(id: string): void
}

/** 配置集列表行：成员统计、空组标记与生效状态。 */
export function GroupRow({ row, onSelect }: GroupRowProps) {
  return (
    <EntityRow
      title={row.group.name}
      description={row.summary}
      meta={
        <Space size={[6, 4]} wrap>
          {row.counts.items === 0 ? <Tag>空</Tag> : null}
          {row.inherited ? <Tag>全局继承</Tag> : null}
        </Space>
      }
      status={
        <StatusTag tone={row.active ? 'success' : row.inherited ? 'default' : 'processing'}>
          {row.status}
        </StatusTag>
      }
      selected={row.selected}
      onSelect={() => onSelect(row.group.id)}
    />
  )
}
