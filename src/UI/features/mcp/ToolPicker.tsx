import { Button, Checkbox, Empty, Input, Modal, Space, Tag, Typography } from 'antd'
import type { McpServerRecord, ToolRecord } from '../../../shared/types'
import { selectToolCounts, selectToolRows } from './selectors'

export interface ToolPickerProps {
  open: boolean
  server: McpServerRecord
  tools: ToolRecord[]
  query: string
  dirty: boolean
  saving: boolean
  onQueryChange(query: string): void
  onToolsChange(tools: ToolRecord[]): void
  onClose(): void
  onSave(): void
}

export function ToolPicker({
  open,
  server,
  tools,
  query,
  dirty,
  saving,
  onQueryChange,
  onToolsChange,
  onClose,
  onSave,
}: ToolPickerProps) {
  const visible = selectToolRows(tools, query)
  const counts = selectToolCounts(tools)
  const visibleOn = visible.filter((tool) => tool.on).length
  const allVisibleOn = visible.length > 0 && visibleOn === visible.length
  const indeterminate = visibleOn > 0 && !allVisibleOn

  const setVisible = (on: boolean) => {
    const names = new Set(visible.map((tool) => tool.name))
    onToolsChange(tools.map((tool) => (names.has(tool.name) ? { ...tool, on } : tool)))
  }

  return (
    <Modal
      open={open}
      title={`选择工具 · ${server.label || server.name}`}
      onCancel={onClose}
      width={620}
      footer={[
        <Button key="cancel" onClick={onClose}>
          取消
        </Button>,
        <Button key="save" type="primary" loading={saving} onClick={onSave}>
          保存
        </Button>,
      ]}
    >
      <div className="csmm-mcp-tool-picker">
        <Space className="csmm-mcp-tool-picker-toolbar" wrap>
          <Input.Search
            allowClear
            aria-label="搜索工具"
            placeholder="搜索工具"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
          />
          <Checkbox
            checked={allVisibleOn}
            indeterminate={indeterminate}
            onChange={(event) => setVisible(event.target.checked)}
          >
            全选当前结果
          </Checkbox>
          <Button size="small" onClick={() => setVisible(false)}>
            全部不选
          </Button>
          <Tag color={dirty ? 'orange' : 'default'}>
            已选 {counts.on}/{counts.total}
          </Tag>
        </Space>

        <div className="csmm-mcp-tool-list" role="group" aria-label="工具列表">
          {visible.length ? (
            visible.map((tool) => (
              <label className="csmm-mcp-tool-row" key={tool.name}>
                <Checkbox
                  checked={tool.on}
                  onChange={(event) =>
                    onToolsChange(
                      tools.map((item) =>
                        item.name === tool.name ? { ...item, on: event.target.checked } : item,
                      ),
                    )
                  }
                />
                <Typography.Text>{tool.name}</Typography.Text>
              </label>
            ))
          ) : (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有匹配的工具" />
          )}
        </div>

        {dirty ? (
          <Typography.Text type="secondary">
            工具选择尚未保存；保存后立即写入当前作用域。
          </Typography.Text>
        ) : null}
      </div>
    </Modal>
  )
}
