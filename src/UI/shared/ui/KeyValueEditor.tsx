/** 受控键值行编辑。 */

import { Button, Input, Typography } from 'antd'
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons'
import { IconButton } from './IconButton'

export interface KeyValuePair {
  key: string
  value: string
}

export interface KeyValueEditorProps {
  value: KeyValuePair[]
  onChange(next: KeyValuePair[]): void
  keyPlaceholder?: string
  valuePlaceholder?: string
  addText?: string
  disabled?: boolean
  className?: string
}

function duplicateKeys(value: KeyValuePair[]): Set<string> {
  const seen = new Set<string>()
  const duplicates = new Set<string>()
  for (const pair of value) {
    const key = pair.key.trim()
    if (!key) continue
    if (seen.has(key)) duplicates.add(key)
    seen.add(key)
  }
  return duplicates
}

/** 受控键值行编辑；重复键只在界面上提示，提交前由调用方转成 record。 */
export function KeyValueEditor({
  value,
  onChange,
  keyPlaceholder = '键',
  valuePlaceholder = '值',
  addText = '添加一行',
  disabled = false,
  className,
}: KeyValueEditorProps) {
  const duplicates = duplicateKeys(value)

  const patch = (index: number, next: Partial<KeyValuePair>) => {
    onChange(value.map((pair, current) => (current === index ? { ...pair, ...next } : pair)))
  }

  return (
    <div className={['csmm-key-value-editor', className].filter(Boolean).join(' ')}>
      {value.map((pair, index) => {
        const duplicate = pair.key.trim() !== '' && duplicates.has(pair.key.trim())
        return (
          <div className="csmm-key-value-row" key={index}>
            <Input
              aria-label={'键 ' + (index + 1)}
              placeholder={keyPlaceholder}
              value={pair.key}
              status={duplicate ? 'error' : undefined}
              disabled={disabled}
              onChange={(event) => patch(index, { key: event.target.value })}
            />
            <Input
              aria-label={'值 ' + (index + 1)}
              placeholder={valuePlaceholder}
              value={pair.value}
              disabled={disabled}
              onChange={(event) => patch(index, { value: event.target.value })}
            />
            <IconButton
              label={'删除第 ' + (index + 1) + ' 行'}
              icon={<DeleteOutlined />}
              danger
              disabled={disabled}
              onClick={() => onChange(value.filter((_, current) => current !== index))}
            />
            {duplicate ? (
              <Typography.Text type="danger" className="csmm-key-value-error">
                键重复：{pair.key.trim()}
              </Typography.Text>
            ) : null}
          </div>
        )
      })}
      <Button
        type="dashed"
        icon={<PlusOutlined />}
        aria-label={addText}
        block
        disabled={disabled}
        onClick={() => onChange([...value, { key: '', value: '' }])}
      >
        {addText}
      </Button>
    </div>
  )
}
