import { useState } from 'react'
import {
  ApiOutlined,
  DeleteOutlined,
  EditOutlined,
  FileTextOutlined,
  LoginOutlined,
  LogoutOutlined,
  PlayCircleOutlined,
  ReloadOutlined,
} from '@ant-design/icons'
import { Alert, Button, Descriptions, Modal, Space, Switch, Typography } from 'antd'
import type {
  GroupRecord,
  McpServerRecord,
  Scope,
  ServerStatus,
  ToolRecord,
} from '../../../shared/types'
import { useCopy } from '../../shared/hooks/useCopy'
import { useToast } from '../../shared/hooks/useToast'
import { formatNumber } from '../../shared/lib/format'
import { DetailHeader } from '../../shared/ui/DetailHeader'
import { EmptyState } from '../../shared/ui/EmptyState'
import { ErrorState } from '../../shared/ui/ErrorState'
import { IconButton } from '../../shared/ui/IconButton'
import { StatusTag } from '../../shared/ui/StatusTag'
import { maskedServerDefinition, serverAddress } from './commands'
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
  onOAuth(): void
  onRestart(): void
  groups: GroupRecord[]
  onFocusGroup(group: GroupRecord): void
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
  onOAuth,
  onRestart,
  groups,
  onFocusGroup,
}: McpDetailProps) {
  const isInherited = scope.kind !== 'global' && server.scope === 'global'
  const enabled = server.enabled ?? true
  const onCount = tools.filter((tool) => tool.on).length
  const [rawOpen, setRawOpen] = useState(false)
  const copy = useCopy()
  const toast = useToast()
  const rawText = maskedServerDefinition(server)

  const copyRaw = async () => {
    const ok = await copy(rawText)
    if (ok) toast.success('已复制服务器原文')
    else toast.error('复制失败，请检查浏览器剪贴板权限')
  }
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
            <Button
              size="small"
              icon={<FileTextOutlined />}
              aria-label="查看原文"
              onClick={() => setRawOpen(true)}
            >
              查看原文
            </Button>
            {server.auth === 'oauth' ? (
              <Button
                size="small"
                icon={server.oauth ? <LogoutOutlined /> : <LoginOutlined />}
                aria-label={server.oauth ? '断开登录' : 'OAuth 登录'}
                onClick={onOAuth}
              >
                {server.oauth ? '断开登录' : 'OAuth 登录'}
              </Button>
            ) : null}
            <IconButton label="重启连接" icon={<ReloadOutlined />} onClick={onRestart} />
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
            children:
              server.auth === 'none'
                ? '无'
                : server.auth === 'oauth'
                  ? `OAuth（${server.oauth ? '已登录' : '未登录'}）`
                  : 'Bearer',
          },
          {
            key: 'groups',
            label: '配置集',
            children: groups.length ? (
              <Space size={4} wrap>
                {groups.map((group) => (
                  <Button
                    key={group.id}
                    type="link"
                    size="small"
                    className="csmm-mcp-group-link"
                    onClick={() => onFocusGroup(group)}
                  >
                    {group.name}
                  </Button>
                ))}
              </Space>
            ) : (
              <Typography.Text type="secondary">未列入配置集</Typography.Text>
            ),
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

      <Modal
        open={rawOpen}
        title="服务器原文"
        width={640}
        onCancel={() => setRawOpen(false)}
        footer={[
          <Button key="copy" onClick={() => void copyRaw()}>
            复制 JSON
          </Button>,
          <Button key="close" type="primary" onClick={() => setRawOpen(false)}>
            关闭
          </Button>,
        ]}
      >
        <Typography.Paragraph type="secondary">
          只显示配置与键名；环境变量、请求头的值已隐藏。
        </Typography.Paragraph>
        <pre className="csmm-mcp-raw">{rawText}</pre>
      </Modal>
    </div>
  )
}
