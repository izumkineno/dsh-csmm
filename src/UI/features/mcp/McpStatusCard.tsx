/** MCP 健康状态卡：健康态、最近探测、工具数与错误。 */

import { Alert, Descriptions, Space, Tag, Typography } from 'antd'
import type { McpServerEntry } from '../../../shared/types'
import { formatNumber } from '../../shared/lib/format'
import { describeMcpError, findMcpErrorCode } from './errors'
import { healthBadge, healthState } from './selectors'
import type { ProbeEntry } from './state'

interface McpStatusCardProps {
  entry: McpServerEntry
  probe?: ProbeEntry
  testing?: boolean
}

/** 配置管理器状态卡：健康状态、最近探测、工具数与最近错误。 */
export function McpStatusCard({ entry, probe, testing = false }: McpStatusCardProps) {
  const state = healthState(entry, probe, testing)
  const badge = healthBadge(state)
  const lastError = state.lastError
  return (
    <section className="csmm-mcp-status-card" aria-label="连接状态">
      <div className="csmm-mcp-status-head">
        <Space size="small" wrap>
          <Typography.Text strong>连接状态</Typography.Text>
          <Tag
            color={
              badge.tone === 'success'
                ? 'green'
                : badge.tone === 'error'
                  ? 'red'
                  : badge.tone === 'processing'
                    ? 'blue'
                    : undefined
            }
          >
            {badge.label}
          </Tag>
        </Space>
      </div>
      <Descriptions
        size="small"
        column={1}
        className="csmm-mcp-status-grid"
        items={[
          { key: 'health', label: '健康状态', children: badge.label },
          {
            key: 'probe',
            label: '最近探测',
            children: state.lastProbeAt ? new Date(state.lastProbeAt).toLocaleString() : '—',
          },
          { key: 'tools', label: '探测到的工具', children: formatNumber(state.toolCount) },
          { key: 'transport', label: '传输', children: entry.transport.toUpperCase() },
        ]}
      />
      {lastError ? (
        <Alert
          type="error"
          showIcon
          title={describeMcpError(findMcpErrorCode(lastError.code), lastError.message)}
          description={'发生时间：' + new Date(lastError.at).toLocaleString()}
        />
      ) : null}
    </section>
  )
}
