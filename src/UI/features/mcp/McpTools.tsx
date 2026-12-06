/** MCP 工具目录：搜索、启停与白名单。 */

import { useMemo, useState } from 'react'
import {
  Alert,
  Button,
  Checkbox,
  Empty,
  Input,
  Pagination,
  Space,
  Spin,
  Tag,
  Typography,
} from 'antd'
import type { McpServerEntry, ToolRecord } from '../../../shared/types'
import type { ProbeEntry } from './state'

const PAGE_SIZE = 10

interface McpToolsProps {
  entry: McpServerEntry
  probe?: ProbeEntry
  testing: boolean
  tools: ToolRecord[]
  toolQuery: string
  toolDirty: boolean
  savingTools: boolean
  onToolQueryChange(query: string): void
  onToolsChange(tools: ToolRecord[]): void
  onSaveTools(): void
}

interface ToolRow {
  name: string
  description?: string
  saved?: ToolRecord
}

function toolRows(probe: ProbeEntry | undefined, tools: ToolRecord[]): ToolRow[] {
  const discovered = new Map((probe?.outcome.tools ?? []).map((tool) => [tool.name, tool] as const))
  const rows: ToolRow[] = tools.map((tool) => ({
    name: tool.name,
    saved: tool,
    description: discovered.get(tool.name)?.description,
  }))
  const known = new Set(tools.map((tool) => tool.name))
  for (const tool of probe?.outcome.tools ?? []) {
    if (known.has(tool.name)) continue
    rows.push({ name: tool.name, description: tool.description })
  }
  return rows
}

function Pager({
  total,
  page,
  onPage,
}: {
  total: number
  page: number
  onPage(page: number): void
}) {
  if (total <= PAGE_SIZE) return null
  return (
    <Pagination
      className="csmm-mcp-pager"
      size="small"
      current={page}
      pageSize={PAGE_SIZE}
      total={total}
      showSizeChanger={false}
      onChange={onPage}
      showTotal={(count) => '共 ' + count + ' 条'}
    />
  )
}

/**
 * 工具管理：工具名与描述来自最近一次真实探测，勾选结果写回 tools[].on。
 * 尚未探测时只显示已保存的白名单，并提示先测试连接。
 */
export function McpTools({
  entry,
  probe,
  testing,
  tools,
  toolQuery,
  toolDirty,
  savingTools,
  onToolQueryChange,
  onToolsChange,
  onSaveTools,
}: McpToolsProps) {
  const [page, setPage] = useState(1)
  const rows = useMemo(() => toolRows(probe, tools), [probe, tools])
  const needle = toolQuery.trim().toLowerCase()
  const filtered = useMemo(
    () =>
      needle
        ? rows.filter(
            (row) =>
              row.name.toLowerCase().includes(needle) ||
              (row.description ?? '').toLowerCase().includes(needle),
          )
        : rows,
    [needle, rows],
  )
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const current = Math.min(page, pageCount)
  const visible = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE)
  const onCount = rows.filter((row) => row.saved?.on).length
  const failed = Boolean(probe) && !testing && probe?.outcome.status !== 'connected'

  const setOn = (names: string[], on: boolean) => {
    let next = tools.map((tool) => tool)
    for (const name of names) {
      const index = next.findIndex((tool) => tool.name === name)
      if (index >= 0) next[index] = { ...next[index], on }
      else if (on) next.push({ name, on: true })
    }
    if (!on) {
      // 只移除本次取消、且尚未保存进白名单的探测草稿；
      // 其它已勾选的探测项必须保留，否则取消一个已保存工具会丢掉整份草稿。
      const turningOff = new Set(names)
      next = next.filter(
        (tool) =>
          entry.tools.some((saved) => saved.name === tool.name) || !turningOff.has(tool.name),
      )
    }
    onToolsChange(next)
  }

  const emptyText = rows.length
    ? '没有匹配的工具'
    : probe?.outcome.status === 'connected'
      ? '服务器没有提供工具。'
      : probe
        ? '探测失败，未能读取工具列表。'
        : '尚未探测。点击“测试连接”读取服务器提供的工具。'

  return (
    <section className="csmm-mcp-tools" aria-label="工具">
      <div className="csmm-mcp-tools-head">
        <Typography.Text strong>工具</Typography.Text>
        <Space size="small" wrap>
          <Tag>
            已启用 {onCount}/{rows.length}
          </Tag>
          {toolDirty ? <Tag color="orange">有未保存修改</Tag> : null}
        </Space>
      </div>
      {testing ? (
        <Space size="small">
          <Spin size="small" />
          <Typography.Text type="secondary">正在通过宿主探测工具列表…</Typography.Text>
        </Space>
      ) : null}
      {failed ? (
        <Alert
          type="warning"
          showIcon
          title="最近一次探测失败，工具列表可能不完整"
          description="工具名与描述来自最近一次成功探测；重试“测试连接”可刷新。"
        />
      ) : null}
      <div className="csmm-mcp-tools-toolbar">
        <Input.Search
          allowClear
          size="small"
          aria-label="搜索工具"
          placeholder="搜索工具名或描述"
          value={toolQuery}
          onChange={(event) => onToolQueryChange(event.target.value)}
        />
        <Space size="small" wrap>
          <Button
            size="small"
            onClick={() =>
              setOn(
                filtered.map((row) => row.name),
                true,
              )
            }
          >
            全选当前结果
          </Button>
          <Button
            size="small"
            onClick={() =>
              setOn(
                filtered.map((row) => row.name),
                false,
              )
            }
          >
            全部不选
          </Button>
          <Button
            size="small"
            type="primary"
            loading={savingTools}
            disabled={!toolDirty}
            onClick={onSaveTools}
          >
            保存工具选择
          </Button>
        </Space>
      </div>
      {visible.length ? (
        <ul className="csmm-mcp-tool-list">
          {visible.map((row) => (
            <li key={row.name} className="csmm-mcp-tool-row">
              <Checkbox
                checked={Boolean(row.saved?.on)}
                onChange={(event) => setOn([row.name], event.target.checked)}
              >
                <span className="csmm-mcp-tool-name">{row.name}</span>
                {row.description ? (
                  <Typography.Text type="secondary" className="csmm-mcp-tool-desc">
                    {row.description}
                  </Typography.Text>
                ) : null}
              </Checkbox>
            </li>
          ))}
        </ul>
      ) : (
        <Empty description={emptyText} />
      )}
      <Pager total={filtered.length} page={current} onPage={setPage} />
    </section>
  )
}
