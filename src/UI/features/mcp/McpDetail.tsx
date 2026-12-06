/** MCP 服务器详情：状态卡、探测面板与工具目录。 */

import { useState } from 'react'
import {
  DeleteOutlined,
  EditOutlined,
  FileTextOutlined,
  PlayCircleOutlined,
} from '@ant-design/icons'
import { Alert, Button, Descriptions, Modal, Space, Switch, Typography } from 'antd'
import type { GroupRecord, McpServerEntry, Scope, ToolRecord } from '../../../shared/types'
import { useCopy } from '../../shared/hooks/useCopy'
import { useToast } from '../../shared/hooks/useToast'
import { formatNumber } from '../../shared/lib/format'
import { issueMessage } from '../../shared/lib/errors'
import { DetailHeader } from '../../shared/ui/DetailHeader'
import { IconButton } from '../../shared/ui/IconButton'
import { StatusTag } from '../../shared/ui/StatusTag'
import { maskedServerDefinition, serverAddress } from './commands'
import { healthBadge, healthState, isInheritedEntry, sourceBadge } from './selectors'
import type { ProbeEntry } from './state'
import { McpTools } from './McpTools'
import { McpStatusCard } from './McpStatusCard'
import { ProbePanel } from './ProbePanel'

interface McpDetailProps {
  entry: McpServerEntry
  scope: Scope
  tools: ToolRecord[]
  probe?: ProbeEntry
  testing: boolean
  toolQuery: string
  toolDirty: boolean
  savingTools: boolean
  onEdit(): void
  onCopyToWorkspace(): void
  onToggle(): void
  onDelete(): void
  onTest(): void
  onToolQueryChange(query: string): void
  onToolsChange(tools: ToolRecord[]): void
  onSaveTools(): void
  groups: GroupRecord[]
  onFocusGroup(group: GroupRecord): void
}

/** 详情：状态来自最近一次真实探测，身份始终是 serverKey。 */
export function McpDetail({
  entry,
  scope,
  tools,
  probe,
  testing,
  toolQuery,
  toolDirty,
  savingTools,
  onEdit,
  onCopyToWorkspace,
  onToggle,
  onDelete,
  onTest,
  onToolQueryChange,
  onToolsChange,
  onSaveTools,
  groups,
  onFocusGroup,
}: McpDetailProps) {
  const inherited = isInheritedEntry(entry, scope)
  const enabled = entry.enabled ?? true
  const badge = healthBadge(healthState(entry, probe, testing))
  const [rawOpen, setRawOpen] = useState(false)
  const copy = useCopy()
  const toast = useToast()
  const rawText = maskedServerDefinition(entry)

  const copyRaw = async () => {
    const ok = await copy(rawText)
    if (ok) toast.success('已复制服务器原文')
    else toast.error(issueMessage('E_CLIPBOARD'))
  }
  return (
    <div className="csmm-mcp-detail" data-server-key={entry.serverKey}>
      <DetailHeader
        title={entry.label || entry.name}
        status={<StatusTag tone={badge.tone}>{badge.label}</StatusTag>}
        meta={
          <Space size="small" wrap>
            <Typography.Text code>{entry.serverKey}</Typography.Text>
            <Typography.Text type="secondary">·</Typography.Text>
            <Typography.Text type="secondary">{entry.transport.toUpperCase()}</Typography.Text>
            <Typography.Text type="secondary">·</Typography.Text>
            <Typography.Text type="secondary">{sourceBadge(entry)}</Typography.Text>
            <Typography.Text type="secondary">·</Typography.Text>
            <Typography.Text type="secondary">{formatNumber(entry.tokens)} tokens</Typography.Text>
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
              disabled={!enabled}
              title={enabled ? '通过宿主真实探测' : '服务器已停用，启用后才能探测'}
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
            <IconButton label="删除服务器" icon={<DeleteOutlined />} danger onClick={onDelete} />
          </>
        }
      />

      {inherited ? (
        <Alert
          type="info"
          showIcon
          title="这是从全局继承的服务器"
          description={
            <Space direction="vertical" size={4}>
              <span>编辑、停用与删除都会修改全局记录；如需本层覆盖，请先复制到工作区。</span>
              <Button size="small" onClick={onCopyToWorkspace}>
                复制到工作区
              </Button>
            </Space>
          }
        />
      ) : null}

      <McpStatusCard entry={entry} probe={probe} testing={testing} />

      <ProbePanel entry={entry} probe={probe} testing={testing} onTest={onTest} />

      <Descriptions
        size="small"
        column={1}
        className="csmm-mcp-facts"
        items={[
          {
            key: 'address',
            label: '地址',
            children: <Typography.Text code>{serverAddress(entry)}</Typography.Text>,
          },
          { key: 'transport', label: '传输', children: entry.transport.toUpperCase() },
          {
            key: 'auth',
            label: '认证',
            children: entry.auth === 'none' ? '无' : 'Bearer',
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
            key: 'env',
            label: '环境变量',
            children: entry.envKeys?.length ? entry.envKeys.join('、') : '—',
          },
          {
            key: 'headers',
            label: '请求头',
            children: entry.headerKeys?.length ? entry.headerKeys.join('、') : '—',
          },
        ]}
      />

      {entry.instructions ? (
        <Typography.Paragraph type="secondary" className="csmm-mcp-instructions">
          {entry.instructions}
        </Typography.Paragraph>
      ) : null}

      <McpTools
        entry={entry}
        probe={probe}
        testing={testing}
        tools={tools}
        toolQuery={toolQuery}
        toolDirty={toolDirty}
        savingTools={savingTools}
        onToolQueryChange={onToolQueryChange}
        onToolsChange={onToolsChange}
        onSaveTools={onSaveTools}
      />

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
