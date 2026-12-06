/** 真实探测面板：结果、错误与脱敏原文。 */

import { Alert, Button, Descriptions, Typography } from 'antd'
import type { McpServerEntry } from '../../../shared/types'
import { formatNumber } from '../../shared/lib/format'
import { describeMcpError } from './errors'
import type { ProbeEntry } from './state'

interface ProbePanelProps {
  entry: McpServerEntry
  probe?: ProbeEntry
  testing: boolean
  onTest(): void
}

/**
 * 探测面板：只展示本次真实探测结果。
 * 成功给协议/服务器信息/工具数/耗时；失败按错误码给出可读原因与重试。
 * 工具名、描述与启停统一放在下方“工具”区。
 */
export function ProbePanel({ probe, testing, onTest }: ProbePanelProps) {
  const outcome = probe?.outcome
  if (testing) {
    return (
      <section className="csmm-mcp-probe" aria-label="连接测试">
        <Typography.Text type="secondary">正在通过宿主探测服务器…</Typography.Text>
      </section>
    )
  }
  if (!outcome) return null

  return (
    <section className="csmm-mcp-probe" aria-label="连接测试">
      {outcome.status === 'connected' ? (
        outcome.toolCount === 0 ? (
          <Alert
            type="warning"
            showIcon
            title="已连接，但服务器没有提供工具"
            description={
              '耗时 ' +
              formatNumber(outcome.latencyMs) +
              ' ms；请确认服务器已启用工具，或检查其启动参数。'
            }
          />
        ) : (
          <Alert
            type="success"
            showIcon
            title="探测成功"
            description={
              '耗时 ' + formatNumber(outcome.latencyMs) + ' ms；工具名与描述见下方“工具”区。'
            }
          />
        )
      ) : (
        <Alert
          type="error"
          showIcon
          title={describeMcpError(outcome.code, outcome.message)}
          description={
            outcome.toast && outcome.toast !== outcome.message ? outcome.toast : undefined
          }
        />
      )}
      <Descriptions
        size="small"
        column={1}
        className="csmm-mcp-probe-facts"
        items={[
          { key: 'protocol', label: '协议版本', children: outcome.protocolVersion ?? '—' },
          {
            key: 'server',
            label: '服务器信息',
            children: outcome.serverInfo
              ? [outcome.serverInfo.name, outcome.serverInfo.version].filter(Boolean).join(' ')
              : '—',
          },
          { key: 'tools', label: '工具数', children: formatNumber(outcome.toolCount) },
          { key: 'latency', label: '耗时', children: formatNumber(outcome.latencyMs) + ' ms' },
        ]}
      />
      {outcome.status !== 'connected' ? (
        <Button size="small" onClick={onTest}>
          重试
        </Button>
      ) : null}
    </section>
  )
}
