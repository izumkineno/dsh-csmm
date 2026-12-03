import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { SkillEditor } from '../../../../src/UI-next/features/skills/SkillEditor'
import type { SkillDraft } from '../../../../src/UI-next/features/skills/state'

const draft: SkillDraft = {
  label: 'Alpha 技能',
  desc: '技能说明',
  text: '技能正文',
  model: true,
  user: false,
}

function renderEditor(overrides: Partial<Parameters<typeof SkillEditor>[0]> = {}) {
  const props = {
    name: 'alpha',
    draft,
    dirty: false,
    inherited: false,
    saving: false,
    error: null,
    onChange: vi.fn(),
    onSave: vi.fn(),
    onSaveGlobal: vi.fn(),
    onRevert: vi.fn(),
    ...overrides,
  }
  render(<SkillEditor {...props} />)
  return props
}

describe('SkillEditor', () => {
  it('renders the skill fields and reports edits', async () => {
    const user = userEvent.setup()
    const props = renderEditor()

    expect(screen.getByText('alpha')).toBeInTheDocument()
    expect(screen.getByLabelText('显示名称')).toHaveValue('Alpha 技能')
    expect(screen.getByLabelText('描述')).toHaveValue('技能说明')
    expect(screen.getByLabelText('正文')).toHaveValue('技能正文')
    expect(screen.getByText('已保存 · 4 字符 · 12 字节')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('显示名称'), { target: { value: 'Beta' } })
    expect(props.onChange).toHaveBeenLastCalledWith({ label: 'Beta' })

    await user.click(screen.getByRole('checkbox', { name: '用户可调用' }))
    expect(props.onChange).toHaveBeenLastCalledWith({ user: true })
  })

  it('disables save and revert until the draft changes', async () => {
    const user = userEvent.setup()
    const props = renderEditor({ dirty: false })

    expect(screen.getByRole('button', { name: /^保\s?存$/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: /^还\s?原$/ })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: /^保\s?存$/ }))
    await user.click(screen.getByRole('button', { name: /^还\s?原$/ }))
    expect(props.onSave).not.toHaveBeenCalled()
    expect(props.onRevert).not.toHaveBeenCalled()
  })

  it('offers the global save and revert actions for an inherited skill', async () => {
    const user = userEvent.setup()
    const props = renderEditor({ dirty: true, inherited: true })

    expect(screen.getByText('该技能继承自全局定义')).toBeInTheDocument()
    expect(screen.getByText(/未保存更改/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '改为全局保存' }))
    expect(props.onSaveGlobal).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('button', { name: /^还\s?原$/ }))
    expect(props.onRevert).toHaveBeenCalledTimes(1)
  })

  it('shows the byte count and a host error without hiding the editor', () => {
    renderEditor({
      dirty: true,
      error: '保存技能失败：宿主不可达',
      draft: { ...draft, text: 'abc' },
    })

    expect(screen.getByText('未保存更改 · 3 字符 · 3 字节')).toBeInTheDocument()
    expect(screen.getByText('保存技能失败：宿主不可达')).toBeInTheDocument()
    expect(screen.getByLabelText('正文')).toBeInTheDocument()
  })
})
