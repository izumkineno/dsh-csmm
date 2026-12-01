import { ApiOutlined, DeleteOutlined, EditOutlined, PlayCircleOutlined } from '@ant-design/icons'
import { Alert, Button, Descriptions, Space, Switch, Typography } from 'antd'
import type { McpServerRecord, Scope, ServerStatus, ToolRecord } from '../../../shared/types'
import { formatNumber } from '../../shared/lib/format'
import { DetailHeader } from '../../shared/ui/DetailHeader'
import { EmptyState } from '../../shared/ui/EmptyState'
import { ErrorState } from '../../shared/ui/ErrorState'
import { IconButton } from '../../shared/ui/IconButton'
import { StatusTag } from '../../shared/ui/StatusTag'
import { serverAddress } from './commands'
import { statusLabel, statusTone } from './selectors'

export interface McpDetailProps {
  server: McpServerRecord
  scope: Scope
  tools: ToolRecord[]
  status: ServerStatus
  testing: boolean
  testMessage: string
  onEdit(): void
  onToggle(): void
  onDelete(): void
  onTools(): void
  onTest(): void
}

export function McpDetail({
  server,
  scope,
  tools,
  status,
  testing,
  testMessage,
  onEdit,
  onToggle,
  onDelete,
  onTools,
  onTest,
}: McpDetailProps) {
  const isInherited = scope.kind !== 'global' && server.scope === 'global'
  const enabled = server.enabled ?? true
  const onCount = tools.filter((tool) => tool.on).length
  return (
    <div className="csmm-mcp-detail">
      <DetailHeader
        title={server.label || server.name}
        status={<StatusTag tone={statusTone(status)}>{statusLabel(status)}</StatusTag>}
        meta={
          <Space size="small" wrap>
            <Typography.Text type="secondary">{server.transport.toUpperCase()}</Typography.Text>
            <Typography.Text type="secondary">·</Typography.Text>
            <Typography.Text type="secondary">
              {isInherited ? '继承全局' : '本层定义'}
            </Typography.Text>
            <Typography.Text type="secondary">·</Typography.Text>
            <Typography.Text type="secondary">{formatNumber(server.tokens)} tokens</Typography.Text>
          </Space>
        }
        actions={
          <>
            <Switch
              checked={enabled}
              checkedChildren="启用"
              unCheckedChildren="停用"
              aria-label={enabled ? '停用服务器' : '启用服务器'}
              onChange={onToggle}
            />
            <Button
              size="small"
              icon={<PlayCircleOutlined />}
              aria-label="测试连接"
              loading={testing}
              onClick={onTest}
            >
              测试连接
            </Button>
            <IconButton label="编辑服务器" icon={<EditOutlined />} onClick={onEdit} />
            <IconButton label="删除服务器" icon={<DeleteOutlined />} danger onClick={onDelete} />
          </>
        }
      />

      {isInherited ? (
        <Alert
          type="info"
          showIcon
          title="这是从全局继承的服务器"
          description="在本层保存会创建副本；停用只影响本层。"
        />
      ) : null}

      {testMessage ? (
        <Alert
          type={status === 'connected' ? 'success' : status === 'error' ? 'error' : 'info'}
          showIcon
          title={status === 'connected' ? '连接成功' : status === 'error' ? '连接失败' : '连接结果'}
          description={testMessage}
        />
      ) : null}

      <Descriptions
        size="small"
        column={1}
        className="csmm-mcp-facts"
        items={[
          {
            key: 'address',
            label: '地址',
            children: <Typography.Text code>{serverAddress(server)}</Typography.Text>,
          },
          { key: 'transport', label: '传输', children: server.transport.toUpperCase() },
          {
            key: 'auth',
            label: '认证',
            children: server.auth === 'none' ? '无' : server.auth === 'oauth' ? 'OAuth' : 'Bearer',
          },
          {
            key: 'timeout',
            label: '调用超时',
            children: `${formatNumber(server.toolCallTimeoutMs ?? 60000)} ms`,
          },
          {
            key: 'reconnect',
            label: '自动重连',
            children: server.reconnect?.enabled ? '开启' : '关闭',
          },
          {
            key: 'env',
            label: '环境变量',
            children: server.envKeys?.length ? server.envKeys.join('、') : '—',
          },
          {
            key: 'headers',
            label: '请求头',
            children: server.headerKeys?.length ? server.headerKeys.join('、') : '—',
          },
        ]}
      />

      {server.instructions ? (
        <Typography.Paragraph type="secondary" className="csmm-mcp-instructions">
          {server.instructions}
        </Typography.Paragraph>
      ) : null}

      <section className="csmm-mcp-tools" aria-label="工具">
        <div className="csmm-mcp-section-heading">
          <Typography.Title level={5}>
            工具（{onCount}/{tools.length} 已启用）
          </Typography.Title>
          <Button
            size="small"
            icon={<ApiOutlined />}
            aria-label="选择工具"
            onClick={onTools}
            disabled={!tools.length}
          >
            选择工具
          </Button>
        </div>
        {tools.length ? (
          <ul className="csmm-mcp-tool-names">
            {tools.map((tool) => (
              <li key={tool.name} data-on={tool.on ? 'true' : undefined}>
                <Typography.Text delete={!tool.on}>{tool.name}</Typography.Text>
                {tool.on ? null : <span className="csmm-mcp-tool-off">未启用</span>}
              </li>
            ))}
          </ul>
        ) : status === 'error' ? (
          <ErrorState
            title="工具列表读取失败"
            error={testMessage || '先修复连接后重新测试。'}
            onRetry={onTest}
          />
        ) : (
          <EmptyState title="尚未获取工具" description="点击测试连接后从服务器读取工具列表。" />
        )}
      </section>
    </div>
  )
}
