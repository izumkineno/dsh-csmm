/** MCP 服务器列表行与分组。 */

import type { ReactNode } from 'react'
import type { McpServerEntry, Scope } from '../../../shared/types'
import { EntityRow } from '../../shared/ui/EntityRow'
import { StatusTag } from '../../shared/ui/StatusTag'
import { healthBadge, healthState, selectServerAddress } from './selectors'
import { isInheritedEntry, sourceBadge } from './scope'
import type { ProbeEntry } from './state'

interface McpRowProps {
  entry: McpServerEntry
  scope: Scope
  probe?: ProbeEntry
  testing?: boolean
  selected: boolean
  onSelect(key: string): void
  actions: ReactNode
}

export function McpRow({
  entry,
  scope,
  probe,
  testing = false,
  selected,
  onSelect,
  actions,
}: McpRowProps) {
  const onCount = entry.tools.filter((tool) => tool.on).length
  const state = healthState(entry, probe, testing)
  const badge = healthBadge(state)
  const inherited = isInheritedEntry(entry, scope)
  const errorCode = state.lastError?.code
  return (
    <EntityRow
      selected={selected}
      onSelect={() => onSelect(entry.serverKey)}
      title={entry.label || entry.name}
      description={selectServerAddress(entry)}
      meta={
        <span className="csmm-mcp-row-meta">
          {entry.transport.toUpperCase()} · {entry.tokens} tokens · {onCount}/{entry.tools.length}{' '}
          工具 · <span className="csmm-mcp-source-badge">{sourceBadge(entry)}</span>
          {inherited ? ' · 继承' : ''}
          {errorCode ? <span className="csmm-mcp-row-error"> · {errorCode}</span> : null}
        </span>
      }
      status={<StatusTag tone={badge.tone}>{badge.label}</StatusTag>}
      actions={actions}
    />
  )
}
