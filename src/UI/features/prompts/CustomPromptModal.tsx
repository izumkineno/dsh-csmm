/** 自定义提示词新建/编辑弹窗。 */

import { useState } from 'react'
import { Alert, Form, Input, Modal, Typography } from 'antd'
import type { CustomPromptRecord } from '../../../shared/types'
import { tokenEstimate } from '../../../shared/resolve'
import { useConfirm } from '../../shared/hooks/useConfirm'
import { CUSTOM_TITLE_MAX, validateCustomPrompt, type CustomPromptInput } from './customPrompt'

export interface CustomPromptModalProps {
  open: boolean
  base: CustomPromptRecord | null
  existing: CustomPromptRecord[]
  initialTitle: string
  onCancel: () => void
  onSubmit: (input: CustomPromptInput) => Promise<void>
}

/** 新建/编辑自定义提示词；标题必填，正文可为空。 */
export function CustomPromptModal({
  open,
  base,
  existing,
  initialTitle,
  onCancel,
  onSubmit,
}: CustomPromptModalProps) {
  const [values, setValues] = useState<CustomPromptInput>(() => ({
    title: base?.title ?? initialTitle,
    text: base?.text ?? '',
  }))
  const [errors, setErrors] = useState<string[]>([])
  const [submitting, setSubmitting] = useState(false)
  const confirm = useConfirm()
  const titleError = errors.find((error) => error.includes('标题'))
  const initialTitleValue = base?.title ?? initialTitle
  const initialText = base?.text ?? ''
  const dirty = values.title !== initialTitleValue || values.text !== initialText

  const cancel = async () => {
    if (submitting) return
    if (dirty) {
      const discard = await confirm({
        title: '放弃未保存的修改？',
        content: '关闭后本次编辑不会保留。',
        okText: '放弃修改',
        cancelText: '继续编辑',
        danger: true,
      })
      if (!discard) return
    }
    onCancel()
  }

  const submit = async () => {
    const next = validateCustomPrompt(values, existing, base?.id)
    setErrors(next)
    if (next.length) return
    setSubmitting(true)
    try {
      await onSubmit(values)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      open={open}
      title={base ? '编辑自定义提示词' : '新建自定义提示词'}
      okText="保存"
      cancelText="取消"
      confirmLoading={submitting}
      onOk={submit}
      onCancel={() => void cancel()}
      mask={{ closable: false }}
      closable={!submitting}
      width={620}
      styles={{ body: { maxHeight: '70vh', overflowY: 'auto', paddingRight: 8 } }}
    >
      {errors.length > 0 ? (
        <Alert
          className="csmm-prompts-form-errors"
          type="error"
          showIcon
          title="还有字段需要修正"
          description={errors.join('；')}
        />
      ) : null}
      <Form layout="vertical">
        <Form.Item
          label="标题"
          htmlFor="csmm-custom-prompt-title"
          validateStatus={titleError ? 'error' : undefined}
          help={titleError ?? `最多 ${CUSTOM_TITLE_MAX} 个字符；同一作用域内不能重名。`}
        >
          <Input
            id="csmm-custom-prompt-title"
            value={values.title}
            placeholder="例如 代码审查口径"
            onChange={(event) =>
              setValues((current) => ({ ...current, title: event.target.value }))
            }
          />
        </Form.Item>
        <Form.Item
          label="正文"
          htmlFor="csmm-custom-prompt-text"
          help={
            <Typography.Text type="secondary">
              {values.text.length} 字 · 约 {tokenEstimate(values.text)} tokens
            </Typography.Text>
          }
        >
          <Input.TextArea
            id="csmm-custom-prompt-text"
            value={values.text}
            autoSize={{ minRows: 8, maxRows: 18 }}
            placeholder="支持 Markdown；保存后在启用状态下参与装配。"
            onChange={(event) => setValues((current) => ({ ...current, text: event.target.value }))}
          />
        </Form.Item>
      </Form>
    </Modal>
  )
}
