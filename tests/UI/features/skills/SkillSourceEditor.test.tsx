import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { AppProviders } from '../../../../src/UI/app/AppProviders'
import { createAppStateFromSnapshot } from '../../../../src/UI/app/state/reducer'
import type { PanelHost } from '../../../../src/UI/data/host'
import { SkillSourceEditor } from '../../../../src/UI/features/skills/SkillSourceEditor'
import type { DshSkillDetail, Scope } from '../../../../src/shared/types'
import { createFakePanelHost } from '../../fixtures/host'
import { createSnapshot } from '../../fixtures/snapshot'

const scope: Scope = { kind: 'workspace', id: 'w1' }
const SHA_A = 'a'.repeat(64)
const SHA_B = 'b'.repeat(64)

function detail(patch: Partial<DshSkillDetail> = {}): DshSkillDetail {
  return {
    name: 'dsh-one',
    description: 'DSH 技能说明',
    source: 'project-dsh',
    provider: 'DSH',
    model: true,
    user: true,
    origin: 'workspace',
    rootPriority: 20,
    rootLabel: '项目 .dsh',
    canDisable: true,
    policy: 'on',
    policyFrom: 'default',
    disabled: false,
    content: '原始正文',
    raw: '---\nname: dsh-one\n---\n\n原始正文',
    sha256: SHA_A,
    path: '/ws/.dsh/skills/dsh-one/SKILL.md',
    ...patch,
  }
}

function renderEditor(
  options: {
    detail?: Partial<DshSkillDetail>
    hostPatch?: Partial<PanelHost>
    workspaceTrusted?: boolean
    onDetailChange?: (next: DshSkillDetail) => void
    onCopyToWorkspace?: () => void
  } = {},
) {
  const host = createFakePanelHost({
    saveDshSkillSource: vi.fn(async (name: string, text: string) => ({
      path: '/ws/.dsh/skills/' + name + '/SKILL.md',
      sha256: SHA_B,
      text,
    })),
    getDshSkill: vi.fn(async () => ({
      skill: detail({ raw: '---\nname: dsh-one\n---\n\n磁盘最新正文', sha256: SHA_B }),
      errors: [],
    })),
    listDshSkillBackups: vi.fn(async () => ({ backups: [], errors: [] })),
    restoreDshSkillBackup: vi.fn(),
    ...options.hostPatch,
  })
  const snap = createSnapshot()
  render(
    <AppProviders host={host} initialState={createAppStateFromSnapshot(snap, scope)}>
      <SkillSourceEditor
        detail={detail(options.detail)}
        scope={scope}
        workspaceTrusted={options.workspaceTrusted ?? true}
        onDetailChange={options.onDetailChange}
        onCopyToWorkspace={options.onCopyToWorkspace}
      />
    </AppProviders>,
  )
  return host
}

describe('SkillSourceEditor', { timeout: 60000 }, () => {
  it('saves the dirty source with CAS and reports the saved state', async () => {
    const user = userEvent.setup()
    const onDetailChange = vi.fn()
    const host = renderEditor({ onDetailChange })
    const textarea = screen.getByLabelText('SKILL.md 源文件')
    expect(screen.getByText('SHA ' + SHA_A.slice(0, 12))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '保存源文件' })).toBeDisabled()

    fireEvent.change(textarea, { target: { value: '---\nname: dsh-one\n---\n\n修改后的正文' } })
    await user.click(screen.getByRole('button', { name: '保存源文件' }))

    await waitFor(() =>
      expect(host.saveDshSkillSource).toHaveBeenCalledWith(
        'dsh-one',
        '---\nname: dsh-one\n---\n\n修改后的正文',
        SHA_A,
        scope,
      ),
    )
    expect(await screen.findByText('已保存')).toBeInTheDocument()
    expect(screen.getByText('SHA ' + SHA_B.slice(0, 12))).toBeInTheDocument()
    expect(onDetailChange).toHaveBeenCalledWith(
      expect.objectContaining({ sha256: SHA_B, raw: '---\nname: dsh-one\n---\n\n修改后的正文' }),
    )
  })

  it('keeps the local text and shows the current SHA after a conflict', async () => {
    const user = userEvent.setup()
    const conflict = Object.assign(
      new Error('源文件已变更（当前 ' + SHA_B + '），请重新载入后再保存'),
      { code: 'E_SKILL_CONFLICT' },
    )
    const host = renderEditor({
      hostPatch: { saveDshSkillSource: vi.fn(async () => Promise.reject(conflict)) },
    })
    const textarea = screen.getByLabelText('SKILL.md 源文件')
    fireEvent.change(textarea, { target: { value: '本地保留版本' } })
    await user.click(screen.getByRole('button', { name: '保存源文件' }))

    expect(
      await screen.findByText(
        '源文件已在磁盘上变化；已保留本地文本，请重新载入最新版本（W_SKILL_CONFLICT）',
      ),
    ).toBeInTheDocument()
    expect(host.saveDshSkillSource).toHaveBeenCalledTimes(1)
    expect(screen.getByText(/当前 bbbbbbbbbbbb/)).toBeInTheDocument()
    expect(screen.getByLabelText('SKILL.md 源文件')).toHaveValue('本地保留版本')
    expect(screen.getByRole('button', { name: '复制我的版本' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '重新载入最新' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '保存源文件' })).toBeDisabled()
  })

  it('keeps the draft when saving fails for a non-conflict reason', async () => {
    const user = userEvent.setup()
    const host = renderEditor({
      hostPatch: {
        saveDshSkillSource: vi.fn(async () => Promise.reject(new Error('磁盘不可写'))),
      },
    })
    const textarea = screen.getByLabelText('SKILL.md 源文件')
    fireEvent.change(textarea, { target: { value: '失败后保留' } })
    await user.click(screen.getByRole('button', { name: '保存源文件' }))

    expect(await screen.findByText('读取或保存失败')).toBeInTheDocument()
    expect(screen.getByLabelText('SKILL.md 源文件')).toHaveValue('失败后保留')
    expect(host.saveDshSkillSource).toHaveBeenCalledTimes(1)
  })

  it('asks before reloading over a dirty draft and only reloads after confirmation', async () => {
    const user = userEvent.setup()
    const host = renderEditor()
    const textarea = screen.getByLabelText('SKILL.md 源文件')
    fireEvent.change(textarea, { target: { value: '未保存草稿' } })

    await user.click(screen.getByRole('button', { name: '重新载入' }))
    let dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('重新载入会丢弃未保存的编辑')
    await user.click(screen.getByRole('button', { name: /取\s*消/ }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(host.getDshSkill).not.toHaveBeenCalled()
    expect(screen.getByLabelText('SKILL.md 源文件')).toHaveValue('未保存草稿')

    await user.click(screen.getByRole('button', { name: '重新载入' }))
    dialog = await screen.findByRole('dialog')
    await user.click(screen.getByRole('button', { name: '确认重新载入' }))
    await waitFor(() => expect(host.getDshSkill).toHaveBeenCalledWith('dsh-one', scope))
    expect(await screen.findByText('已读取源文件')).toBeInTheDocument()
    expect(screen.getByLabelText('SKILL.md 源文件')).toHaveValue(
      '---\nname: dsh-one\n---\n\n磁盘最新正文',
    )
    expect(screen.getByText('SHA ' + SHA_B.slice(0, 12))).toBeInTheDocument()
  })

  it('rejects empty and oversized source locally without calling the host', async () => {
    const user = userEvent.setup()
    const host = renderEditor()
    const textarea = screen.getByLabelText('SKILL.md 源文件')

    fireEvent.change(textarea, { target: { value: '   ' } })
    await user.click(screen.getByRole('button', { name: '保存源文件' }))
    expect((await screen.findAllByText('源文件正文不能为空（E_PAYLOAD）')).length).toBeGreaterThan(
      0,
    )
    expect(host.saveDshSkillSource).not.toHaveBeenCalled()

    fireEvent.change(textarea, { target: { value: 'x'.repeat(800001) } })
    await user.click(screen.getByRole('button', { name: '保存源文件' }))
    expect((await screen.findAllByText(/源文件超过 800.?000 字节，未保存/)).length).toBeGreaterThan(
      0,
    )
    expect(host.saveDshSkillSource).not.toHaveBeenCalled()
  }, 60000)

  it('triggers save from Ctrl+S', async () => {
    const host = renderEditor()
    const textarea = screen.getByLabelText('SKILL.md 源文件')
    fireEvent.change(textarea, { target: { value: '快捷键保存' } })
    fireEvent.keyDown(window, { key: 's', ctrlKey: true })
    await waitFor(() => expect(host.saveDshSkillSource).toHaveBeenCalledTimes(1))
  })

  it('shows the read-only reason and copy entry for project .agents skills', async () => {
    const user = userEvent.setup()
    const onCopyToWorkspace = vi.fn()
    renderEditor({
      detail: { source: 'project-agents' },
      onCopyToWorkspace,
    })

    expect(screen.getByText('源文件只读')).toBeInTheDocument()
    expect(screen.getByText(/项目 .agents 技能由 Git 仓库管理/)).toBeInTheDocument()
    expect(screen.queryByLabelText('SKILL.md 源文件')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '复制到工作区并编辑' }))
    expect(onCopyToWorkspace).toHaveBeenCalledTimes(1)
    expect(screen.getByText(/name: dsh-one/)).toBeInTheDocument()
  })

  it('adopts a restored backup into the editor', async () => {
    const user = userEvent.setup()
    const onDetailChange = vi.fn()
    const host = renderEditor({
      onDetailChange,
      hostPatch: {
        listDshSkillBackups: vi.fn(async () => ({
          backups: [
            {
              file: 'SKILL.old.md',
              bytes: 12,
              modifiedAt: '2026-12-03T04:00:00.000Z',
              contentSha256Prefix: 'abcd1234',
            },
          ],
          errors: [],
        })),
        restoreDshSkillBackup: vi.fn(async () => ({
          path: '/ws/.dsh/skills/dsh-one/SKILL.md',
          sha256: SHA_B,
          text: '恢复后的源文件',
        })),
      },
    })
    const textarea = screen.getByLabelText('SKILL.md 源文件')
    fireEvent.change(textarea, { target: { value: '本地草稿' } })

    await user.click(await screen.findByRole('button', { name: /恢\s?复/ }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: '确认恢复' }))

    await waitFor(() =>
      expect(host.restoreDshSkillBackup).toHaveBeenCalledWith(
        'dsh-one',
        'SKILL.old.md',
        SHA_A,
        scope,
      ),
    )
    await waitFor(() => expect(textarea).toHaveValue('恢复后的源文件'))
    expect(screen.getByText('已保存')).toBeInTheDocument()
    expect(screen.getByText('SHA ' + SHA_B.slice(0, 12))).toBeInTheDocument()
    expect(onDetailChange).toHaveBeenCalledWith(
      expect.objectContaining({ raw: '恢复后的源文件', sha256: SHA_B }),
    )
  })

  it('keeps a dirty draft when restoring a backup fails', async () => {
    const user = userEvent.setup()
    const host = renderEditor({
      hostPatch: {
        listDshSkillBackups: vi.fn(async () => ({
          backups: [
            {
              file: 'SKILL.old.md',
              bytes: 12,
              modifiedAt: '2026-12-03T04:00:00.000Z',
              contentSha256Prefix: 'abcd1234',
            },
          ],
          errors: [],
        })),
        restoreDshSkillBackup: vi.fn(async () => Promise.reject(new Error('E_NOT_FOUND'))),
      },
    })
    const textarea = screen.getByLabelText('SKILL.md 源文件')
    fireEvent.change(textarea, { target: { value: '失败前的草稿' } })

    await user.click(await screen.findByRole('button', { name: /恢\s?复/ }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: '确认恢复' }))
    await waitFor(() => expect(host.restoreDshSkillBackup).toHaveBeenCalledTimes(1))

    const region = screen.getByRole('region', { name: '历史版本' })
    expect(
      await within(region).findByText('恢复历史版本失败：目标不存在请刷新（E_NOT_FOUND）'),
    ).toBeInTheDocument()
    expect(textarea).toHaveValue('失败前的草稿')
    expect(screen.getByRole('button', { name: '保存源文件' })).toBeEnabled()
  })
})
