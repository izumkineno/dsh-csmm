/** 技能列表行：启停、来源/作用域与体积。 */

import { Space, Tag } from 'antd'
import { EntityRow } from '../../shared/ui/EntityRow'
import { StatusTag } from '../../shared/ui/StatusTag'
import type { SkillRow as SkillRowModel } from './selectors'
import type { SkillSelection as SkillSelectionType } from './state'

export interface SkillRowProps {
  row: SkillRowModel
  selected: boolean
  onSelect: (selection: SkillSelectionType) => void
}

/** 技能列表行：启用状态、来源/作用域标签与体积。 */
export function SkillRow({ row, selected, onSelect }: SkillRowProps) {
  return (
    <EntityRow
      title={row.title}
      description={row.description}
      meta={
        <Space size={[6, 4]} wrap>
          <span className="csmm-skills-row-meta">{row.meta}</span>
          {row.tags.map((tag) => (
            <Tag key={tag}>{tag}</Tag>
          ))}
        </Space>
      }
      status={
        <StatusTag tone={row.enabled ? 'success' : 'default'}>
          {row.enabled ? '启用' : '已停用'}
        </StatusTag>
      }
      selected={selected}
      onSelect={() => onSelect(row.selection)}
    />
  )
}
