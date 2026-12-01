import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ThemeBridge } from '../../../../src/UI-next/theme/ThemeBridge'
import { KeyValueEditor } from '../../../../src/UI-next/shared/ui/KeyValueEditor'

describe('KeyValueEditor', () => {
  it('flags duplicate trimmed keys and keeps the rows editable', () => {
    render(
      <ThemeBridge>
        <KeyValueEditor
          value={[
            { key: 'A', value: '1' },
            { key: ' A ', value: '2' },
            { key: '', value: '3' },
          ]}
          onChange={() => {}}
        />
      </ThemeBridge>,
    )
    expect(screen.getAllByText('键重复：A')).toHaveLength(2)
    expect(screen.getByLabelText('键 1')).toHaveValue('A')
    expect(screen.getByLabelText('值 2')).toHaveValue('2')
  })

  it('adds a blank row and removes the clicked row', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <ThemeBridge>
        <KeyValueEditor
          value={[
            { key: 'A', value: '1' },
            { key: 'B', value: '2' },
          ]}
          onChange={onChange}
        />
      </ThemeBridge>,
    )
    await user.click(screen.getByRole('button', { name: /添加一行/ }))
    expect(onChange).toHaveBeenLastCalledWith([
      { key: 'A', value: '1' },
      { key: 'B', value: '2' },
      { key: '', value: '' },
    ])
    await user.click(screen.getByRole('button', { name: '删除第 1 行' }))
    expect(onChange).toHaveBeenLastCalledWith([{ key: 'B', value: '2' }])
  })
})
