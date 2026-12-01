import { useState } from 'react'
import { Alert, Collapse, Form, Input, Modal, Select, Switch, Typography } from 'antd'
import type { McpServerRecord } from '../../../shared/types'
import { KeyValueEditor } from '../../shared/ui/KeyValueEditor'
import {
  defaultServerForm,
  serverFormFrom,
  validateServerForm,
  type ServerFormIssue,
  type ServerFormValues,
} from './serverForm'

export interface ServerFormProps {
  open: boolean
  base: McpServerRecord | null
  existingNames: string[]
  onCancel(): void
  onSubmit(values: ServerFormValues): Promise<void>
}

export function ServerFormModal({
  open,
  base,
  existingNames,
  onCancel,
  onSubmit,
}: ServerFormProps) {
  const [values, setValues] = useState<ServerFormValues>(() =>
    base ? serverFormFrom(base) : defaultServerForm(),
  )
  const [issues, setIssues] = useState<ServerFormIssue[]>([])
  const [submitting, setSubmitting] = useState(false)
  const editing = base !== null

  const patch = (next: Partial<ServerFormValues>) => {
    setValues((current) => ({ ...current, ...next }))
  }
  const issueFor = (field: keyof ServerFormValues) =>
    issues.find((issue) => issue.field === field)?.message

  const submit = async () => {
    const next = validateServerForm(values, existingNames, base?.name ?? null)
    setIssues(next)
    if (next.length) return
    setSubmitting(true)
    try {
      await onSubmit(values)
    } finally {
      setSubmitting(false)
    }
  }

  const numberField = (field: keyof ServerFormValues, label: string, suffix: string) => (
    <Form.Item
      label={label}
      validateStatus={issueFor(field) ? 'error' : undefined}
      help={issueFor(field)}
    >
      <Input
        inputMode="numeric"
        value={String(values[field])}
        onChange={(event) => patch({ [field]: event.target.value } as Partial<ServerFormValues>)}
        suffix={<Typography.Text type="secondary">{suffix}</Typography.Text>}
      />
    </Form.Item>
  )

  return (
    <Modal
      open={open}
      title={editing ? '编辑 MCP 服务器' : '新建 MCP 服务器'}
      okText="保存"
      cancelText="取消"
      confirmLoading={submitting}
      onOk={submit}
      onCancel={onCancel}
      width={680}
      styles={{ body: { maxHeight: '70vh', overflowY: 'auto', paddingRight: 8 } }}
    >
      <Form layout="vertical" className="csmm-mcp-form">
        <Form.Item
          label="名称"
          validateStatus={issueFor('name') ? 'error' : undefined}
          help={issueFor('name') ?? '字母、数字、下划线或连字符，1-32 位；保存后作为稳定标识。'}
        >
          <Input
            value={values.name}
            disabled={editing}
            placeholder="例如 context7"
            onChange={(event) => patch({ name: event.target.value })}
          />
        </Form.Item>

        <Form.Item label="传输方式">
          <Select
            value={values.transport}
            onChange={(transport) => patch({ transport })}
            options={[
              { value: 'stdio', label: 'STDIO（本地进程）' },
              { value: 'http', label: 'HTTP（远程服务）' },
            ]}
          />
        </Form.Item>

        {values.transport === 'stdio' ? (
          <>
            <Form.Item
              label="启动命令"
              validateStatus={issueFor('command') ? 'error' : undefined}
              help={issueFor('command')}
            >
              <Input
                value={values.command}
                placeholder="npx"
                onChange={(event) => patch({ command: event.target.value })}
              />
            </Form.Item>
            <Form.Item label="参数" help="每行一个参数。">
              <Input.TextArea
                value={values.argsText}
                rows={3}
                placeholder={'-y\n@modelcontextprotocol/server-filesystem\n/path'}
                onChange={(event) => patch({ argsText: event.target.value })}
              />
            </Form.Item>
            <Form.Item label="工作目录">
              <Input
                value={values.cwd}
                placeholder="可选；留空使用当前工作区"
                onChange={(event) => patch({ cwd: event.target.value })}
              />
            </Form.Item>
            <Form.Item
              label="环境变量"
              validateStatus={issueFor('env') ? 'error' : undefined}
              help={issueFor('env') ?? '已保存的键只显示名字；值留空表示保留。'}
            >
              <KeyValueEditor
                value={values.env}
                onChange={(env) => patch({ env })}
                keyPlaceholder="变量名"
                valuePlaceholder="值（留空保留）"
                addText="添加环境变量"
              />
            </Form.Item>
          </>
        ) : (
          <>
            <Form.Item
              label="地址"
              validateStatus={issueFor('url') ? 'error' : undefined}
              help={issueFor('url')}
            >
              <Input
                value={values.url}
                placeholder="https://example.com/mcp"
                onChange={(event) => patch({ url: event.target.value })}
              />
            </Form.Item>
            <Form.Item label="认证方式">
              <Select
                value={values.authMode}
                onChange={(authMode) => patch({ authMode })}
                options={[
                  { value: 'none', label: '无' },
                  { value: 'bearer', label: 'Bearer 令牌' },
                  { value: 'oauth', label: 'OAuth' },
                ]}
              />
            </Form.Item>
            {values.authMode === 'bearer' ? (
              <Form.Item label="Bearer 令牌" help="只写入 secrets.json；编辑时不会回显。">
                <Input.Password
                  value={values.authToken}
                  placeholder="留空保留已保存的令牌"
                  onChange={(event) => patch({ authToken: event.target.value })}
                />
              </Form.Item>
            ) : null}
            <Form.Item
              label="请求头"
              validateStatus={issueFor('headers') ? 'error' : undefined}
              help={
                issueFor('headers') ??
                '已保存的键只显示名字；值留空表示保留。Authorization 会由 Bearer 令牌覆盖。'
              }
            >
              <KeyValueEditor
                value={values.headers}
                onChange={(headers) => patch({ headers })}
                keyPlaceholder="Header 名"
                valuePlaceholder="值（留空保留）"
                addText="添加请求头"
              />
            </Form.Item>
          </>
        )}

        <Collapse
          items={[
            {
              key: 'advanced',
              label: '高级设置',
              children: (
                <div className="csmm-mcp-form-grid">
                  {numberField('toolCallTimeoutMs', '单次调用超时', 'ms')}
                  <Form.Item label="启动失败即报错">
                    <Switch
                      checked={values.failOnStartupError}
                      onChange={(failOnStartupError) => patch({ failOnStartupError })}
                    />
                  </Form.Item>
                  <Form.Item label="自动重连">
                    <Switch
                      checked={values.reconnectEnabled}
                      onChange={(reconnectEnabled) => patch({ reconnectEnabled })}
                    />
                  </Form.Item>
                  {values.reconnectEnabled ? (
                    <>
                      {numberField('initialDelayMs', '首次重连延迟', 'ms')}
                      {numberField('maxDelayMs', '最大重连延迟', 'ms')}
                      {numberField('maxAttempts', '最大重连次数', '次')}
                    </>
                  ) : null}
                </div>
              ),
            },
          ]}
        />

        {issues.length ? (
          <Alert
            type="error"
            showIcon
            title="还有字段需要修正"
            description={issues.map((issue) => issue.message).join('；')}
          />
        ) : null}
      </Form>
    </Modal>
  )
}
