/** 技能导入弹窗：文件/目录预检与逐条保存。 */

import { useEffect, useMemo, useState } from 'react'
import { InboxOutlined } from '@ant-design/icons'
import { Alert, Button, List, Modal, Space, Tag, Typography, Upload } from 'antd'
import type { Scope, SkillSummary } from '../../../shared/types'
import { formatHostError, issueMessage } from '../../shared/lib/errors'
import { planSkillImport, readSkillFileSources, type ImportPlan } from './importSkills'

export interface ImportDialogProps {
  open: boolean
  scope: Scope
  existingSkills: readonly SkillSummary[]
  restricted: boolean
  onClose: () => void
  onImport: (plan: ImportPlan) => Promise<void>
}

function fileKey(file: File): string {
  return file.webkitRelativePath || file.name
}

/** 插件技能导入：选择文件/目录、解析预览、确认后交给页面逐条写命令。 */
export function ImportDialog({
  open,
  scope,
  existingSkills,
  restricted,
  onClose,
  onImport,
}: ImportDialogProps) {
  const [files, setFiles] = useState<File[]>([])
  const [plan, setPlan] = useState<ImportPlan | null>(null)
  const [planning, setPlanning] = useState(false)
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setFiles([])
    setPlan(null)
    setPlanning(false)
    setImporting(false)
    setError(null)
  }, [open])

  useEffect(() => {
    if (!open) return
    if (!files.length) {
      setPlan(null)
      setPlanning(false)
      return
    }
    let alive = true
    setPlanning(true)
    void (async () => {
      const read = await readSkillFileSources(files)
      const next = planSkillImport(read.sources, scope, existingSkills)
      next.rejected = [...read.rejected, ...next.rejected]
      if (!alive) return
      setPlan(next)
      setPlanning(false)
    })()
    return () => {
      alive = false
    }
  }, [existingSkills, files, open, scope])

  const issues = useMemo(() => {
    if (!plan) return []
    return [
      ...plan.rejected.map((issue) => ({ ...issue, kind: '拒绝' as const })),
      ...plan.skipped.map((issue) => ({ ...issue, kind: '跳过' as const })),
    ]
  }, [plan])

  const addFiles = (incoming: readonly File[]) => {
    setFiles((previous) => {
      const seen = new Set(previous.map(fileKey))
      const next = [...previous]
      for (const file of incoming) {
        const key = fileKey(file)
        if (seen.has(key)) continue
        seen.add(key)
        next.push(file)
      }
      return next
    })
    setError(null)
  }

  const confirm = async () => {
    if (!plan || !plan.candidates.length || restricted) return
    setImporting(true)
    setError(null)
    try {
      await onImport(plan)
      onClose()
    } catch (caught) {
      setError('导入技能失败：' + formatHostError(caught))
    } finally {
      setImporting(false)
    }
  }

  const scopeLabel = scope.kind === 'global' ? '全局' : '当前工作区'
  return (
    <Modal
      open={open}
      title="导入技能"
      width={640}
      destroyOnHidden
      closable={!importing}
      mask={{ closable: false }}
      onCancel={() => {
        if (!importing) onClose()
      }}
      footer={[
        <Button key="cancel" disabled={importing} onClick={onClose}>
          取消
        </Button>,
        <Button
          key="import"
          type="primary"
          loading={importing}
          disabled={restricted || planning || !plan || plan.candidates.length === 0}
          onClick={() => void confirm()}
        >
          导入 {plan?.candidates.length ?? 0} 个技能
        </Button>,
      ]}
    >
      <Space direction="vertical" size={12} style={{ width: '100%' }}>
        <Typography.Text type="secondary">
          导入到 {scopeLabel}。文件会被解析为 SKILL.md；名称冲突会自动生成唯一 ASCII
          名，已存在相同显示名的技能会跳过。
        </Typography.Text>
        {restricted ? (
          <Alert
            type="warning"
            showIcon
            title={issueMessage('W_TRUST')}
            description="信任后才能导入技能；请点击顶部的“信任此工作区”。"
          />
        ) : null}
        <Upload.Dragger
          multiple
          accept=".md,.markdown"
          showUploadList={false}
          disabled={restricted || importing}
          beforeUpload={(file) => {
            addFiles([file as File])
            return false
          }}
        >
          <p className="ant-upload-drag-icon">
            <InboxOutlined />
          </p>
          <p className="ant-upload-text">拖入或选择 .md / .markdown 文件</p>
          <p className="ant-upload-hint">支持多选；技能目录请用下方“选择技能目录”。</p>
        </Upload.Dragger>
        <Space wrap>
          <Upload
            directory
            showUploadList={false}
            disabled={restricted || importing}
            beforeUpload={(file) => {
              addFiles([file as File])
              return false
            }}
          >
            <Button disabled={restricted || importing}>选择技能目录</Button>
          </Upload>
          <Typography.Text type="secondary">已选 {files.length} 个文件</Typography.Text>
          {files.length ? (
            <Button size="small" disabled={importing} onClick={() => setFiles([])}>
              清空
            </Button>
          ) : null}
        </Space>
        {planning ? <Typography.Text type="secondary">正在解析文件…</Typography.Text> : null}
        {plan ? (
          <Space wrap>
            <Tag color="blue">可导入 {plan.candidates.length}</Tag>
            <Tag>跳过 {plan.skipped.length}</Tag>
            <Tag color={plan.rejected.length ? 'red' : undefined}>问题 {plan.rejected.length}</Tag>
          </Space>
        ) : null}
        {plan && plan.candidates.length ? (
          <Typography.Paragraph style={{ marginBottom: 0 }}>
            <Typography.Text strong>将导入：</Typography.Text>
            {plan.candidates
              .slice(0, 8)
              .map((candidate) => candidate.skill.label)
              .join('、')}
            {plan.candidates.length > 8 ? ' 等 ' + plan.candidates.length + ' 个' : ''}
          </Typography.Paragraph>
        ) : null}
        {issues.length ? (
          <List
            aria-label="导入问题"
            size="small"
            dataSource={issues}
            style={{ maxHeight: 180, overflow: 'auto' }}
            renderItem={(issue) => (
              <List.Item>
                <Typography.Text type={issue.kind === '拒绝' ? 'danger' : 'secondary'}>
                  [{issue.kind}] {issue.path}：{issue.reason}
                </Typography.Text>
              </List.Item>
            )}
          />
        ) : null}
        {error ? <Alert type="error" showIcon title={error} /> : null}
      </Space>
    </Modal>
  )
}
