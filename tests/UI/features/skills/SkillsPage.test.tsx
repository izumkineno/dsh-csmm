import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { AppProviders } from '../../../../src/UI/app/AppProviders'
import { usePanelHost } from '../../../../src/UI/app/PanelHostProvider'
import { useDispatch } from '../../../../src/UI/app/state/DispatchContext'
import { createAppStateFromSnapshot } from '../../../../src/UI/app/state/reducer'
import type { PanelHost } from '../../../../src/UI/data/host'
import { DSH_POLICY_NOTE, SkillsPage } from '../../../../src/UI/features/skills/SkillsPage'
import type {
  DshSkill,
  DshSkillDetail,
  GroupRecord,
  Scope,
  SkillSummary,
  Snapshot,
  WorkspaceRecord,
} from '../../../../src/shared/types'
import { createFakePanelHost } from '../../fixtures/host'
import { createSnapshot } from '../../fixtures/snapshot'

const scope = { kind: 'global' as const }

function plugin(patch: Partial<SkillSummary> = {}): SkillSummary {
  return {
    name: 'alpha',
    label: 'Alpha 技能',
    scope: 'global',
    bytes: 2048,
    model: true,
    user: true,
    desc: '插件技能说明',
    tokens: 12,
    ...patch,
  }
}

function dsh(patch: Partial<DshSkill> = {}): DshSkill {
  return {
    name: 'dsh-one',
    description: 'DSH 技能说明',
    source: 'bundled',
    provider: 'DSH',
    model: true,
    user: true,
    origin: 'global',
    rootPriority: 10,
    rootLabel: '内置根',
    canDisable: true,
    policy: 'on',
    policyFrom: 'default',
    disabled: false,
    ...patch,
  }
}

function dshDetail(patch: Partial<DshSkillDetail> = {}): DshSkillDetail {
  return {
    ...dsh(),
    content: 'DSH 正文内容',
    raw: '---\nname: dsh-one\n---\n\nDSH 正文内容',
    sha256: 'abc123',
    ...patch,
  }
}

function group(patch: Partial<GroupRecord> = {}): GroupRecord {
  return {
    id: 'g1',
    name: '默认组',
    scope,
    enabled: true,
    items: [{ kind: 'skill', name: 'alpha' }],
    ...patch,
  }
}

function snapshot(
  data: {
    skills?: SkillSummary[]
    groups?: GroupRecord[]
    workspaces?: WorkspaceRecord[]
    activeGroup?: Record<string, string>
  } = {},
): Snapshot {
  return createSnapshot({
    revision: 8,
    bootstrap: {
      skills: data.skills ?? [plugin()],
      groups: data.groups ?? [group()],
      workspaces: data.workspaces ?? [],
      activeGroup: data.activeGroup ?? {},
    },
  })
}

function ScopeSwitch() {
  const dispatch = useDispatch()
  const host = usePanelHost()
  return (
    <button
      type="button"
      onClick={async () => {
        const next = { kind: 'workspace' as const, id: 'w1' }
        dispatch({ type: 'scope/changed', scope: next })
        await host.load(next)
        const snap = await host.snapshot()
        dispatch({ type: 'bootstrap/loaded', snapshot: snap, scope: next })
      }}
    >
      切换作用域
    </button>
  )
}

function markdownFile(name: string, text: string): File {
  const file = new File([text], name, { type: 'text/markdown' })
  Object.defineProperty(file, 'text', { value: async () => text })
  return file
}

async function openImport(
  user: ReturnType<typeof userEvent.setup>,
  files: File[],
): Promise<HTMLElement> {
  await screen.findByText('插件 1 · DSH 1')
  await user.click(screen.getByRole('button', { name: /导入技能/ }))
  const dialog = await screen.findByRole('dialog')
  const input = dialog.querySelector('input[type="file"]')
  if (!input) throw new Error('导入弹窗没有文件输入')
  fireEvent.change(input, { target: { files } })
  return dialog
}

function renderPage(
  options: {
    data?: Parameters<typeof snapshot>[0]
    hostPatch?: Partial<PanelHost>
    narrow?: boolean
    initialScope?: Scope
    extra?: ReactNode
  } = {},
) {
  const snap = snapshot(options.data)
  const host = createFakePanelHost({
    snapshot: vi.fn(async () => snap),
    listDshSkills: vi.fn(async () => ({
      scannedAt: '2026-12-02T00:00:00Z',
      skills: [dsh()],
      errors: [],
    })),
    getSkillTexts: vi.fn(async () => ({ texts: { alpha: '插件正文内容' }, missing: [] })),
    getDshSkill: vi.fn(async () => ({ skill: dshDetail(), errors: [] })),
    ...options.hostPatch,
  })
  render(
    <AppProviders
      host={host}
      initialState={createAppStateFromSnapshot(snap, options.initialScope ?? scope)}
    >
      <SkillsPage />
      {options.extra}
    </AppProviders>,
  )
  return host
}

describe('SkillsPage', { timeout: 60000 }, () => {
  it('lists plugin and DSH skills, loads text on selection, and shows SKILL.md', async () => {
    const user = userEvent.setup()
    const host = renderPage()

    expect(await screen.findByText('插件 1 · DSH 1')).toBeInTheDocument()
    expect(await screen.findByText('插件正文内容')).toBeInTheDocument()
    const detail = screen.getByRole('region', { name: '技能详情' })
    expect(within(detail).getAllByRole('heading', { name: 'Alpha 技能' }).length).toBeGreaterThan(0)
    expect(within(detail).getByText('12 tokens · 2.0 KB')).toBeInTheDocument()
    expect(
      within(detail).getByText('dsh-csmm store · 全局定义（插件管理，无独立 SKILL.md）'),
    ).toBeInTheDocument()
    expect(host.getSkillTexts).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: /^dsh-one/ }))
    expect(await screen.findByText('DSH 正文内容')).toBeInTheDocument()
    expect(host.getDshSkill).toHaveBeenCalledWith('dsh-one', scope)
    expect(screen.getAllByText('DSH 技能说明').length).toBeGreaterThan(0)
  })

  it('shows a retryable error when the host reports a DSH catalog failure', async () => {
    const user = userEvent.setup()
    const listDshSkills = vi
      .fn()
      .mockResolvedValueOnce({
        scannedAt: '',
        skills: [],
        errors: ['读取 DSH 技能失败：registry down'],
      })
      .mockResolvedValueOnce({
        scannedAt: '2026-12-02T00:00:00Z',
        skills: [dsh()],
        errors: [],
      })
    renderPage({ hostPatch: { listDshSkills } })

    // 读不到目录时不是“0 个技能”，而是可见、可重试的错误。
    expect(await screen.findByText('DSH 技能目录读取失败')).toBeInTheDocument()
    expect(screen.getByText(/registry down/)).toBeInTheDocument()

    // antd Button 会在两个汉字之间插空格，可访问名是「重 试」，用正则匹配。
    await user.click(screen.getByRole('button', { name: /^重\s*试$/ }))
    await waitFor(() => expect(listDshSkills).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.queryByText('DSH 技能目录读取失败')).not.toBeInTheDocument())
  })

  it('switches the DSH detail to the source editor and saves through the page', async () => {
    const user = userEvent.setup()
    const workspaceScope: Scope = { kind: 'workspace', id: 'w1' }
    const editable = dshDetail({
      origin: 'workspace',
      source: 'project-dsh',
      path: '/repo/.dsh/skills/dsh-one/SKILL.md',
      sha256: 'a'.repeat(64),
    })
    const saveDshSkillSource = vi.fn(async () => ({
      path: editable.path as string,
      sha256: 'b'.repeat(64),
      text: editable.raw as string,
    }))
    const host = renderPage({
      initialScope: workspaceScope,
      data: { workspaces: [{ id: 'w1', title: '工作区', path: '/repo', trusted: true }] },
      hostPatch: {
        getDshSkill: vi.fn(async () => ({ skill: editable, errors: [] })),
        saveDshSkillSource,
      },
    })

    await screen.findByText('插件 1 · DSH 1')
    await user.click(await screen.findByRole('button', { name: /^dsh-one/ }))
    await screen.findByRole('heading', { name: 'dsh-one' })
    await user.click(screen.getByRole('tab', { name: '源文件' }))

    const textarea = await screen.findByLabelText('SKILL.md 源文件')
    expect(textarea).toHaveValue(editable.raw)
    fireEvent.change(textarea, { target: { value: '---\nname: dsh-one\n---\n\n保存后的正文' } })
    await user.click(screen.getByRole('button', { name: '保存源文件' }))

    await waitFor(() =>
      expect(saveDshSkillSource).toHaveBeenCalledWith(
        'dsh-one',
        '---\nname: dsh-one\n---\n\n保存后的正文',
        'a'.repeat(64),
        workspaceScope,
      ),
    )
    expect(await screen.findByText('已保存')).toBeInTheDocument()
    expect(screen.getByText('SHA ' + 'b'.repeat(12))).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'SKILL.md' }))
    expect(await screen.findByText('DSH 正文内容')).toBeInTheDocument()
    expect(host.getDshSkill).toHaveBeenCalledWith('dsh-one', workspaceScope)
  })

  it('saves a DSH policy after confirmation and refreshes the catalog', async () => {
    const user = userEvent.setup()
    const host = renderPage()
    const listDshSkills = host.listDshSkills as ReturnType<typeof vi.fn>
    await screen.findByText('插件 1 · DSH 1')
    await user.click(await screen.findByRole('button', { name: /^dsh-one/ }))
    await screen.findByRole('heading', { name: 'dsh-one' })

    await user.click(await screen.findByRole('button', { name: /停.?用/ }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('确认技能策略')).toBeInTheDocument()
    expect(dialog).toHaveTextContent('即将停用「dsh-one」')
    await user.click(within(dialog).getByRole('button', { name: '确认停用' }))

    await waitFor(() => expect(host.send).toHaveBeenCalledTimes(1))
    expect((host.send as ReturnType<typeof vi.fn>).mock.calls[0][0]).toMatchObject({
      type: 'skill.policy',
      scope,
      name: 'dsh-one',
      source: 'bundled',
      state: 'off',
    })
    expect(await screen.findByText(DSH_POLICY_NOTE)).toBeInTheDocument()
    await waitFor(() => expect(listDshSkills).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('keeps the policy dialog open and shows the host error when saving fails', async () => {
    const user = userEvent.setup()
    renderPage({
      hostPatch: {
        send: vi.fn(async () => {
          throw new Error('策略写入失败')
        }),
      },
    })
    await screen.findByText('插件 1 · DSH 1')
    await user.click(await screen.findByRole('button', { name: /^dsh-one/ }))
    await screen.findByRole('heading', { name: 'dsh-one' })
    await user.click(await screen.findByRole('button', { name: /停.?用/ }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: '确认停用' }))

    expect(await within(dialog).findByText('策略写入失败（E_UNEXPECTED）')).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: '确认停用' })).toBeEnabled()
  })

  it('discards a plugin text response after the scope changed', async () => {
    const user = userEvent.setup()
    let resolveStale: (value: {
      texts: Record<string, string>
      missing: string[]
    }) => void = () => {}
    const stale = new Promise<{ texts: Record<string, string>; missing: string[] }>((resolve) => {
      resolveStale = resolve
    })
    const getSkillTexts = vi
      .fn()
      .mockReturnValueOnce(stale)
      .mockResolvedValue({ texts: { alpha: '新作用域正文' }, missing: [] })
    renderPage({ hostPatch: { getSkillTexts }, extra: <ScopeSwitch /> })

    await screen.findByText('插件 1 · DSH 1')
    await user.click(screen.getByRole('button', { name: '切换作用域' }))
    expect(await screen.findByText('新作用域正文')).toBeInTheDocument()

    resolveStale({ texts: { alpha: '旧作用域正文' }, missing: [] })
    await waitFor(() => expect(screen.queryByText('旧作用域正文')).not.toBeInTheDocument())
    expect(screen.getByText('新作用域正文')).toBeInTheDocument()
  })

  it('retries a failed plugin text read instead of rendering an empty body', async () => {
    const user = userEvent.setup()
    const getSkillTexts = vi
      .fn()
      .mockRejectedValueOnce(new Error('宿主不可达'))
      .mockResolvedValueOnce({ texts: { alpha: '重试后的正文' }, missing: [] })
    renderPage({ hostPatch: { getSkillTexts } })

    expect(await screen.findByText('宿主不可达（E_UNEXPECTED）')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: '编辑' })).toHaveAttribute('aria-disabled', 'true')
    await user.click(screen.getByRole('button', { name: /重.?试/ }))
    expect(await screen.findByText('重试后的正文')).toBeInTheDocument()
    expect(getSkillTexts).toHaveBeenCalledTimes(2)
  })

  it('uses a panel drawer at narrow width and returns focus to the row on Escape', async () => {
    const original = window.matchMedia
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: query.includes('max-width: 1022px'),
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(),
        }) as unknown as MediaQueryList,
    )
    try {
      const user = userEvent.setup()
      renderPage()
      await screen.findByText('插件 1 · DSH 1')
      const trigger = screen.getByRole('button', { name: /^Alpha 技能/ })
      await user.click(trigger)
      const dialog = await screen.findByRole('dialog')
      expect(within(dialog).getAllByRole('heading', { name: 'Alpha 技能' }).length).toBeGreaterThan(
        0,
      )
      await user.keyboard('{Escape}')
      await waitFor(() => expect(trigger).toHaveFocus())
    } finally {
      window.matchMedia = original
    }
  })

  it('keeps the drawer closed when a narrow panel first renders in a wide viewport', async () => {
    const originalRect = Element.prototype.getBoundingClientRect
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      const rect = originalRect.call(this)
      if (!this.classList.contains('csmm-skills-page')) return rect
      return { ...rect, width: 700, right: 700, height: 800, bottom: 800 } as DOMRect
    })
    try {
      const user = userEvent.setup()
      renderPage()
      const trigger = await screen.findByRole('button', { name: /^Alpha 技能/ })
      await waitFor(() => expect(trigger).toHaveAttribute('aria-pressed', 'true'))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      await user.click(trigger)
      expect(await screen.findByRole('dialog')).toBeInTheDocument()
    } finally {
      Element.prototype.getBoundingClientRect = originalRect
    }
  })

  it('edits and saves a plugin skill', async () => {
    const user = userEvent.setup()
    const host = renderPage()
    await screen.findByText('插件正文内容')
    await user.click(screen.getByRole('tab', { name: '编辑' }))
    await user.clear(screen.getByLabelText('显示名称'))
    await user.type(screen.getByLabelText('显示名称'), 'Beta 技能')
    await user.clear(screen.getByLabelText('正文'))
    await user.type(screen.getByLabelText('正文'), '更新后的正文')
    expect(screen.getByText(/未保存更改/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^保\s?存$/ }))
    await waitFor(() => expect(host.send).toHaveBeenCalledTimes(1))
    expect((host.send as ReturnType<typeof vi.fn>).mock.calls[0][0]).toMatchObject({
      type: 'skill.save',
      scope: { kind: 'global' },
      skill: {
        name: 'alpha',
        label: 'Beta 技能',
        text: '更新后的正文',
        scope: 'global',
      },
    })
    expect(await screen.findByText('已保存技能 alpha')).toBeInTheDocument()
  })

  it('saves a dirty plugin skill with Ctrl+S', async () => {
    const user = userEvent.setup()
    const host = renderPage()

    await screen.findByText('插件正文内容')
    await user.click(screen.getByRole('tab', { name: '编辑' }))
    await user.clear(screen.getByLabelText('正文'))
    await user.type(screen.getByLabelText('正文'), '快捷键正文')
    fireEvent.keyDown(window, { key: 's', ctrlKey: true })

    await waitFor(() => expect(host.send).toHaveBeenCalledTimes(1))
    expect((host.send as ReturnType<typeof vi.fn>).mock.calls[0][0]).toMatchObject({
      type: 'skill.save',
      scope,
      skill: { name: 'alpha', text: '快捷键正文' },
    })
  })

  it('reverts unsaved plugin skill edits', async () => {
    const user = userEvent.setup()
    const host = renderPage()

    await screen.findByText('插件正文内容')
    await user.click(screen.getByRole('tab', { name: '编辑' }))
    await user.clear(screen.getByLabelText('正文'))
    await user.type(screen.getByLabelText('正文'), '临时正文')
    expect(screen.getByText(/未保存更改/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /还\s?原/ }))

    await waitFor(() => expect(screen.getByLabelText('正文')).toHaveValue('插件正文内容'))
    expect(screen.queryByText(/未保存更改/)).not.toBeInTheDocument()
    expect(host.send).not.toHaveBeenCalled()
  })

  it('keeps the draft and shows the host error when saving fails', async () => {
    const user = userEvent.setup()
    renderPage({
      hostPatch: {
        send: vi.fn(async () => {
          throw new Error('写入失败')
        }),
      },
    })
    await screen.findByText('插件正文内容')
    await user.click(screen.getByRole('tab', { name: '编辑' }))
    await user.clear(screen.getByLabelText('正文'))
    await user.type(screen.getByLabelText('正文'), '更新后的正文')
    await user.click(screen.getByRole('button', { name: /^保\s?存$/ }))

    await waitFor(() =>
      expect(screen.getAllByText('保存技能失败：写入失败（E_UNEXPECTED）').length).toBeGreaterThan(
        0,
      ),
    )
    expect(screen.getByLabelText('正文')).toHaveValue('更新后的正文')
    expect(screen.getByText(/未保存更改/)).toBeInTheDocument()
  })

  it('deletes a local skill, removes group references, and selects the same-name DSH entry', async () => {
    const user = userEvent.setup()
    const host = renderPage({
      hostPatch: {
        listDshSkills: vi.fn(async () => ({
          scannedAt: '2026-12-02T00:00:00Z',
          skills: [dsh({ name: 'alpha', description: '同名 DSH 技能' })],
          errors: [],
        })),
      },
    })
    await screen.findByText('插件正文内容')
    await user.click(screen.getByRole('button', { name: '删除技能' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: '确认删除' }))

    await waitFor(() => expect(host.send).toHaveBeenCalledTimes(2))
    const [deleted, saved] = (host.send as ReturnType<typeof vi.fn>).mock.calls
    expect(deleted[0]).toMatchObject({
      type: 'skill.delete',
      scope: { kind: 'global' },
      name: 'alpha',
    })
    expect(saved[0]).toMatchObject({
      type: 'group.save',
      scope: { kind: 'global' },
      group: { id: 'g1', name: '默认组', items: [] },
    })
    expect(await screen.findByText('已删除技能 alpha')).toBeInTheDocument()
    await waitFor(() => expect(host.getDshSkill).toHaveBeenCalledWith('alpha', scope))
  })

  it('cancels and reports a failed skill deletion without losing the detail', async () => {
    const user = userEvent.setup()
    const host = renderPage({
      hostPatch: {
        send: vi.fn(async () => {
          throw new Error('删除失败')
        }),
      },
    })
    await screen.findByText('插件正文内容')
    await user.click(screen.getByRole('button', { name: '删除技能' }))
    let dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /取\s?消/ }))
    expect(host.send).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: '删除技能' }))
    dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: '确认删除' }))
    expect(await screen.findByText('删除技能失败：删除失败（E_UNEXPECTED）')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: '技能详情' })).toBeInTheDocument()
    expect(screen.getByText('插件正文内容')).toBeInTheDocument()
  })

  it('disables an inherited global skill in the current workspace', async () => {
    const user = userEvent.setup()
    const workspaceScope: Scope = { kind: 'workspace', id: 'w1' }
    const host = renderPage({
      initialScope: workspaceScope,
      data: {
        workspaces: [{ id: 'w1', title: '工作区', path: '/repo', trusted: true }],
      },
    })
    await screen.findByText('插件正文内容')
    await user.click(screen.getByRole('button', { name: '在本工作区停用' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: '确认停用' }))

    await waitFor(() => expect(host.send).toHaveBeenCalledTimes(1))
    expect((host.send as ReturnType<typeof vi.fn>).mock.calls[0][0]).toMatchObject({
      type: 'skill.save',
      scope: { kind: 'workspace', id: 'w1' },
      skill: { name: 'alpha', enabled: false, text: '插件正文内容' },
    })
    expect(await screen.findByText('已在本工作区停用 alpha（全局定义仍保留）')).toBeInTheDocument()
  })

  it('saves an inherited global skill as a workspace override by default', async () => {
    const user = userEvent.setup()
    const host = renderPage({
      initialScope: { kind: 'workspace', id: 'w1' },
      data: {
        workspaces: [{ id: 'w1', title: '工作区', path: '/repo', trusted: true }],
      },
    })
    await screen.findByText('插件正文内容')
    await user.click(screen.getByRole('tab', { name: '编辑' }))
    await user.clear(screen.getByLabelText('正文'))
    await user.type(screen.getByLabelText('正文'), '工作区覆盖正文')
    await user.click(screen.getByRole('button', { name: /^保\s?存$/ }))

    await waitFor(() => expect(host.send).toHaveBeenCalledTimes(1))
    expect((host.send as ReturnType<typeof vi.fn>).mock.calls[0][0]).toMatchObject({
      type: 'skill.save',
      scope: { kind: 'workspace', id: 'w1' },
      skill: { name: 'alpha', scope: 'workspace', text: '工作区覆盖正文' },
    })
    expect(await screen.findByText('已保存为当前工作区覆盖（全局定义未改）')).toBeInTheDocument()
  })

  it('writes an inherited skill to the global definition after confirmation', async () => {
    const user = userEvent.setup()
    const host = renderPage({
      initialScope: { kind: 'workspace', id: 'w1' },
      data: {
        workspaces: [{ id: 'w1', title: '工作区', path: '/repo', trusted: true }],
      },
    })
    await screen.findByText('插件正文内容')
    await user.click(screen.getByRole('tab', { name: '编辑' }))
    await user.clear(screen.getByLabelText('描述'))
    await user.type(screen.getByLabelText('描述'), '全局修改')
    await user.click(screen.getByRole('button', { name: '改为全局保存' }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('写入全局技能「Alpha 技能」？')
    await user.click(within(dialog).getByRole('button', { name: '确认写入全局' }))

    await waitFor(() => expect(host.send).toHaveBeenCalledTimes(1))
    expect((host.send as ReturnType<typeof vi.fn>).mock.calls[0][0]).toMatchObject({
      type: 'skill.save',
      scope: { kind: 'global' },
      skill: { name: 'alpha', scope: 'global' },
    })
    expect(await screen.findByText('已保存到全局技能 alpha')).toBeInTheDocument()
  })

  it('rejects a skill body over the byte limit before sending a command', async () => {
    const user = userEvent.setup()
    const host = renderPage()
    await screen.findByText('插件正文内容')
    await user.click(screen.getByRole('tab', { name: '编辑' }))
    fireEvent.change(screen.getByLabelText('正文'), { target: { value: 'x'.repeat(800001) } })
    expect((screen.getByLabelText('正文') as HTMLTextAreaElement).value.length).toBe(800001)
    expect(screen.getByText(/超过 800,000 字节上限/)).toBeInTheDocument()
    expect(screen.getByText(/未保存更改/)).toBeInTheDocument()
    const save = screen.getByRole('button', { name: /^保\s?存$/ })
    expect(save).toBeEnabled()
    await user.click(save)

    expect((await screen.findAllByText(/技能正文超过 800000 字节/)).length).toBeGreaterThan(0)
    expect(host.send).not.toHaveBeenCalled()
  })

  it('copies a global skill into the current workspace', async () => {
    const user = userEvent.setup()
    const host = renderPage({
      initialScope: { kind: 'workspace', id: 'w1' },
      data: {
        workspaces: [{ id: 'w1', title: '工作区', path: '/repo', trusted: true }],
      },
    })
    await screen.findByText('插件正文内容')
    await user.click(screen.getByRole('button', { name: '复制到当前工作区' }))

    await waitFor(() => expect(host.send).toHaveBeenCalledTimes(1))
    expect((host.send as ReturnType<typeof vi.fn>).mock.calls[0][0]).toEqual({
      type: 'skill.copy',
      from: { kind: 'global' },
      to: { kind: 'workspace', id: 'w1' },
      names: ['alpha'],
    })
    expect(await screen.findByText(/已复制到当前工作区：alpha/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '新建配置集并加入' })).toBeInTheDocument()
  })

  it('toggles a plugin skill through the host', async () => {
    const user = userEvent.setup()
    const host = renderPage()
    await screen.findByText('插件正文内容')
    await user.click(screen.getByRole('button', { name: /^停\s?用$/ }))

    await waitFor(() => expect(host.send).toHaveBeenCalledTimes(1))
    expect((host.send as ReturnType<typeof vi.fn>).mock.calls[0][0]).toEqual({
      type: 'skill.toggle',
      scope: { kind: 'global' },
      name: 'alpha',
    })
    expect(await screen.findByText('已停用 alpha（全局）')).toBeInTheDocument()
  })

  it('imports markdown into the active local group and selects the last skill', async () => {
    const user = userEvent.setup()
    const host = renderPage({ data: { activeGroup: { 'global:': 'g1' } } })
    const dialog = await openImport(user, [
      markdownFile('fresh.md', '---\nname: fresh\n---\n\n新正文'),
    ])

    expect(await screen.findByText('可导入 1')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: /导入 1 个技能/ }))

    await waitFor(() => expect(host.send).toHaveBeenCalledTimes(2))
    const calls = (host.send as ReturnType<typeof vi.fn>).mock.calls
    expect(calls[0][0]).toMatchObject({
      type: 'skill.save',
      scope,
      skill: { name: 'fresh', label: 'fresh', scope: 'global', text: '新正文' },
    })
    expect(calls[1][0]).toMatchObject({ type: 'group.save', scope, name: '默认组' })
    expect(calls[1][0].group.items).toEqual([
      { kind: 'skill', name: 'alpha' },
      { kind: 'skill', name: 'fresh' },
    ])
    expect(
      await screen.findByText('已导入 1 个技能到全局，已加入配置集「默认组」'),
    ).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(host.getSkillTexts).toHaveBeenLastCalledWith(['fresh'], scope)
  })

  it('keeps successful imports and reports failed file paths', async () => {
    const user = userEvent.setup()
    const send = vi.fn().mockRejectedValueOnce(new Error('保存失败')).mockResolvedValue(undefined)
    const host = renderPage({ hostPatch: { send } })
    const dialog = await openImport(user, [
      markdownFile('a.md', '---\nname: alpha-a\n---\n\nA'),
      markdownFile('b.md', '---\nname: beta\n---\n\nB'),
    ])

    expect(await screen.findByText('可导入 2')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: /导入 2 个技能/ }))

    await waitFor(() => expect(send).toHaveBeenCalledTimes(2))
    expect(await screen.findByText(/失败 1 个：a\.md/)).toBeInTheDocument()
    expect(screen.getByText(/已导入 1 个技能到全局/)).toBeInTheDocument()
    expect(host.getSkillTexts).toHaveBeenLastCalledWith(['beta'], scope)
  })

  it('disables import when the current workspace is untrusted', async () => {
    const user = userEvent.setup()
    const host = renderPage({
      initialScope: { kind: 'workspace', id: 'w1' },
      data: {
        workspaces: [{ id: 'w1', title: '工作区', path: '/repo', trusted: false }],
      },
    })

    const button = await screen.findByRole('button', { name: /导入技能/ })
    expect(button).toBeDisabled()
    await user.click(button)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(host.send).not.toHaveBeenCalled()
  })

  it('cancels without sending any command', async () => {
    const user = userEvent.setup()
    const host = renderPage()
    const dialog = await openImport(user, [markdownFile('cancel.md', '正文')])

    expect(await screen.findByText('可导入 1')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: /取\s*消/ }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(host.send).not.toHaveBeenCalled()
  })

  it('offers to create a local group when no local active group exists', async () => {
    const user = userEvent.setup()
    const host = renderPage()
    const dialog = await openImport(user, [
      markdownFile('fresh.md', '---\nname: fresh\n---\n\n新正文'),
    ])

    expect(await screen.findByText('可导入 1')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: /导入 1 个技能/ }))
    await waitFor(() => expect(host.send).toHaveBeenCalledTimes(1))
    await user.click(await screen.findByRole('button', { name: '新建配置集并加入' }))

    await waitFor(() => expect(host.send).toHaveBeenCalledTimes(2))
    const command = (host.send as ReturnType<typeof vi.fn>).mock.calls[1][0]
    expect(command).toMatchObject({
      type: 'group.save',
      scope,
      name: '配置集 2',
      group: { scope, enabled: true },
    })
    expect(command.group.items).toEqual([{ kind: 'skill', name: 'fresh' }])
    expect(await screen.findByText(/已新建配置集「配置集 2」并加入 1 个技能/)).toBeInTheDocument()
  })

  it('appends imported skills to the active workspace group', async () => {
    const user = userEvent.setup()
    const workspaceScope: Scope = { kind: 'workspace', id: 'w1' }
    const local = group({
      id: 'g2',
      name: '工作区组',
      scope: workspaceScope,
      items: [{ kind: 'section', name: 'intro' }],
    })
    const host = renderPage({
      initialScope: workspaceScope,
      data: {
        groups: [local],
        activeGroup: { 'workspace:w1': 'g2' },
        workspaces: [{ id: 'w1', title: '工作区', path: '/repo', trusted: true }],
      },
    })
    const dialog = await openImport(user, [
      markdownFile('fresh.md', '---\nname: fresh\n---\n\n新正文'),
    ])

    expect(await screen.findByText('可导入 1')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: /导入 1 个技能/ }))

    await waitFor(() => expect(host.send).toHaveBeenCalledTimes(2))
    const calls = (host.send as ReturnType<typeof vi.fn>).mock.calls
    expect(calls[1][0]).toMatchObject({
      type: 'group.save',
      scope: workspaceScope,
      group: { id: 'g2', name: '工作区组', scope: workspaceScope },
    })
    expect(calls[1][0].group.items).toEqual([
      { kind: 'section', name: 'intro' },
      { kind: 'skill', name: 'fresh' },
    ])
    expect(
      await screen.findByText('已导入 1 个技能到当前工作区，已加入配置集「工作区组」'),
    ).toBeInTheDocument()
  })

  it('does not copy imported skills into an inherited global group', async () => {
    const user = userEvent.setup()
    const host = renderPage({
      initialScope: { kind: 'workspace', id: 'w1' },
      data: {
        activeGroup: { 'workspace:w1': 'g1' },
        workspaces: [{ id: 'w1', title: '工作区', path: '/repo', trusted: true }],
      },
    })
    const dialog = await openImport(user, [
      markdownFile('fresh.md', '---\nname: fresh\n---\n\n新正文'),
    ])

    expect(await screen.findByText('可导入 1')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: /导入 1 个技能/ }))

    await waitFor(() => expect(host.send).toHaveBeenCalledTimes(1))
    expect((host.send as ReturnType<typeof vi.fn>).mock.calls[0][0]).toMatchObject({
      type: 'skill.save',
      skill: { name: 'fresh', wsId: 'w1' },
    })
    expect(await screen.findByText(/当前没有本层生效配置集，技能不会注入/)).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: '新建配置集并加入' })).toBeInTheDocument()
  })

  it('retries creating a local group after the group save fails', async () => {
    const user = userEvent.setup()
    const send = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('配置集写入失败'))
      .mockResolvedValueOnce(undefined)
    renderPage({ hostPatch: { send } })
    const dialog = await openImport(user, [
      markdownFile('fresh.md', '---\nname: fresh\n---\n\n新正文'),
    ])

    expect(await screen.findByText('可导入 1')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: /导入 1 个技能/ }))
    await user.click(await screen.findByRole('button', { name: '新建配置集并加入' }))

    expect(await screen.findByText(/新建配置集失败：配置集写入失败/)).toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: '重试新建配置集' }))

    await waitFor(() => expect(send).toHaveBeenCalledTimes(3))
    expect(await screen.findByText(/已新建配置集「配置集 2」并加入 1 个技能/)).toBeInTheDocument()
  }, 30000)

  it('keeps the imported skills and retries appending them to the local group', async () => {
    const user = userEvent.setup()
    const send = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('配置集写入失败'))
      .mockResolvedValueOnce(undefined)
    renderPage({ data: { activeGroup: { 'global:': 'g1' } }, hostPatch: { send } })
    const dialog = await openImport(user, [
      markdownFile('fresh.md', '---\nname: fresh\n---\n\n新正文'),
    ])

    expect(await screen.findByText('可导入 1')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: /导入 1 个技能/ }))

    expect(
      await screen.findByText(/已导入 1 个技能到全局，但加入配置集「默认组」失败：配置集写入失败/),
    ).toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: '重试加入配置集' }))

    await waitFor(() => expect(send).toHaveBeenCalledTimes(3))
    expect(
      await screen.findByText('已导入 1 个技能到全局，已加入配置集「默认组」'),
    ).toBeInTheDocument()
    const retry = send.mock.calls[2][0]
    expect(retry.group.items).toEqual([
      { kind: 'skill', name: 'alpha' },
      { kind: 'skill', name: 'fresh' },
    ])
  })
})
