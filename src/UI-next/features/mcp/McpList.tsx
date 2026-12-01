import type { ReactNode } from 'react'
import type { McpServerRecord, Scope } from '../../../shared/types'
import { EntityRow } from '../../shared/ui/EntityRow'
import { StatusTag } from '../../shared/ui/StatusTag'
import { selectServerAddress, statusLabel, statusTone } from './selectors'

export interface McpRowProps {
  server: McpServerRecord
  scope: Scope
  selected: boolean
  onSelect(name: string): void
  actions: ReactNode
}

function inherited(server: McpServerRecord, scope: Scope): boolean {
  return scope.kind !== 'global' && server.scope === 'global'
}

export function McpRow({ server, scope, selected, onSelect, actions }: McpRowProps) {
  const onCount = server.tools.filter((tool) => tool.on).length
  return (
    <EntityRow
      selected={selected}
      onSelect={() => onSelect(server.name)}
      title={server.label || server.name}
      description={selectServerAddress(server)}
      meta={
        <span className="csmm-mcp-row-meta">
          {server.transport.toUpperCase()} · {server.tokens} tokens · {onCount}/
          {server.tools.length} 工具
          {inherited(server, scope) ? ' · 继承' : ''}
        </span>
      }
      status={<StatusTag tone={statusTone(server.status)}>{statusLabel(server.status)}</StatusTag>}
      actions={actions}
    />
  )
}
