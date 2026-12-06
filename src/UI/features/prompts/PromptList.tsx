/** 提示词列表行：只读条目与自定义条目启停。 */

import { Checkbox } from 'antd'
import { EntityRow } from '../../shared/ui/EntityRow'
import { StatusTag } from '../../shared/ui/StatusTag'
import type { PromptEntry } from './selectors'
import type { PromptSelection } from './state'

export interface PromptRowProps {
  entry: PromptEntry
  selected: boolean
  onSelect: (selection: PromptSelection) => void
  onToggleCustom?: (id: string) => void
}

/** 提示词列表行：只读条目点选看详情；自定义条目带启停勾选。 */
export function PromptRow({ entry, selected, onSelect, onToggleCustom }: PromptRowProps) {
  const custom = entry.selection.kind === 'custom'
  const enabled = entry.enabled !== false
  return (
    <EntityRow
      title={entry.title}
      description={entry.source}
      meta={
        <span className="csmm-prompts-row-meta">
          {entry.kindLabel} · {entry.tokens} tokens
        </span>
      }
      status={custom && !enabled ? <StatusTag>已停用</StatusTag> : undefined}
      selected={selected}
      onSelect={() => onSelect(entry.selection)}
      actions={
        custom && onToggleCustom ? (
          <Checkbox
            checked={enabled}
            aria-label={`${enabled ? '停用' : '启用'}自定义提示词 ${entry.title}`}
            onChange={() => onToggleCustom(entry.name)}
          />
        ) : undefined
      }
    />
  )
}
