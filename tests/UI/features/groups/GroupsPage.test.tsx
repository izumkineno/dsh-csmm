import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { AppProviders } from '../../../../src/UI/app/AppProviders'
import { createAppStateFromSnapshot } from '../../../../src/UI/app/state/reducer'
import { useGroups } from '../../../../src/UI/app/state/StateContext'
import type { PanelHost } from '../../../../src/UI/data/host'
import { GroupsPage } from '../../../../src/UI/features/groups/GroupsPage'
import type {
  DshSkill,
  GroupRecord,
  PromptSectionView,
  SectionRecord,
  SkillSummary,
  Snapshot,
} from '../../../../src/shared/types'
import { createFakePanelHost } from '../../fixtures/host'
import { createSnapshot } from '../../fixtures/snapshot'

const globalScope = { kind: 'global' as const }
const workspaceScope = { kind: 'workspace' as const, id: 'w1' }

function section(patch: Partial<SectionRecord> = {}): SectionRecord {
  return { name: 'own', source: 'prompt', tokens: 10, kind: 'section', text: '自有段落', ...patch }
}

function live(): PromptSectionView[] {
  return [
    { name: 'own', kind: 'section', tokens: 10, text: '自有段落' },
    { name: 'dsh-live', kind: 'section', tokens: 20, text: 'DSH 段落' },
    { name: 'tool-schema:read', kind: 'tool', tokens: 30, text: '读取工具' },
  ]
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
    rootLabel: '内置',
    canDisable: true,
    policy: 'on',
    policyFrom: 'default',
    disabled: false,
    ...patch,
  }
}

function skill(patch: Partial<SkillSummary> = {}): SkillSummary {
  return {
    name: 'alpha',
    label: 'Alpha 技能',
    scope: 'global',
    bytes: 1024,
    model: true,
    user: true,
    desc: '插件技能',
    tokens: 12,
    ...patch,
  }
}

function group(patch: Partial<GroupRecord> = {}): GroupRecord {
  return {
    id: 'g1',
    name: '默认组',
    scope: globalScope,
    enabled: true,
    items: [{ kind: 'section', name: 'own' }],
    ...patch,
  }
}

function snapshot(
  data: {
    groups?: GroupRecord[]
    activeGroup?: Record<string, string>
    workspaces?: Snapshot['bootstrap']['workspaces']
    sections?: SectionRecord[]
    servers?: Snapshot['bootstrap']['servers']
    skills?: SkillSummary[]
  } = {},
): Snapshot {
  return createSnapshot({
    revision: 9,
    bootstrap: {
      groups: data.groups ?? [group()],
      activeGroup: data.activeGroup ?? {},
      workspaces: data.workspaces ?? [],
      sections: data.sections ?? [section()],
      servers: data.servers ?? [],
      skills: data.skills ?? [skill()],
    },
  })
}

function Probe() {
  const groups = useGroups()
  const draftCount = Object.keys(groups.drafts).length
  const policyCount = Object.keys(groups.policyDrafts).reduce(
    (count, id) => count + Object.keys(groups.policyDrafts[id]).length,
    0,
  )
  return <div data-testid="probe">{draftCount + ':' + policyCount}</div>
}

function renderPage(
  options: {
    data?: Parameters<typeof snapshot>[0]
    scope?: { kind: 'global' } | { kind: 'workspace'; id: string }
    hostPatch?: Partial<PanelHost>
  } = {},
) {
  const snap = snapshot(options.data)
  const scope = options.scope ?? globalScope
  const host = createFakePanelHost({
    snapshot: vi.fn(async () => snap),
    listPrompts: vi.fn(async () => live()),
    listDshSkills: vi.fn(async () => ({
      scannedAt: '2026-12-02T00:00:00Z',
      skills: [dsh()],
      errors: [],
    })),
    listStoreLocks: vi.fn(async () => []),
    ...options.hostPatch,
  })
  render(
    <AppProviders host={host} initialState={createAppStateFromSnapshot(snap, scope)}>
      <GroupsPage />
      <Probe />
    </AppProviders>,
  )
  return host
}

describe('GroupsPage', { timeout: 60000 }, () => {
  it('lists groups, selects the first one, and renders member counts', async () => {
    const user = userEvent.setup()
    renderPage()
    expect(await screen.findByRole('button', { name: /默认组/ })).toBeInTheDocument()
    expect(await screen.findByLabelText('配置集名称')).toHaveValue('默认组')
    expect(screen.getByText(/1 段 \/ 0 工具 \/ 0 技能 \/ 0 MCP/)).toBeInTheDocument()
    expect(screen.getByLabelText('搜索配置集成员')).toBeInTheDocument()
    expect(await screen.findByLabelText('已选成员摘要')).toHaveTextContent('1 项')
    expect(screen.getByLabelText('已选成员类型统计')).toHaveTextContent('1 提示词段')

    const read = screen.getByRole('checkbox', { name: /read/ })
    await user.click(screen.getByRole('button', { name: '全选工具' }))
    expect(read).toBeChecked()
    await user.click(screen.getByRole('button', { name: '清空工具' }))
    expect(read).not.toBeChecked()
  })

  it('reverts unsaved member and policy changes', async () => {
    const user = userEvent.setup()
    renderPage()
    const read = await screen.findByRole('checkbox', { name: /read/ })
    const dshOne = await screen.findByRole('checkbox', { name: /dsh-one/ })
    await user.click(read)
    await user.click(dshOne)
    expect(read).toBeChecked()
    expect(dshOne).not.toBeChecked()
    await user.click(screen.getByRole('button', { name: /还.?原/ }))
    expect(read).not.toBeChecked()
    expect(dshOne).toBeChecked()
    expect(screen.queryByRole('button', { name: '保存草稿' })).not.toBeInTheDocument()
  })

  it('warns that an empty group rejects every prompt and tool', async () => {
    renderPage({ data: { groups: [group({ items: [] })] } })
    const detail = await screen.findByLabelText('配置集详情 默认组')
    expect(within(detail).getByText('空组即白名单')).toBeInTheDocument()
    expect(detail).toHaveTextContent('所有提示词段与工具都会被拒绝')
  })

  it('toggles a tool into the draft and saves it through the queue', async () => {
    const user = userEvent.setup()
    const host = renderPage()
    const name = await screen.findByLabelText('配置集名称')
    await user.clear(name)
    await user.type(name, '重命名组')

    await user.click(screen.getByRole('checkbox', { name: /read/ }))
    await user.click(await screen.findByRole('button', { name: '保存草稿' }))

    await waitFor(() => expect(host.send).toHaveBeenCalledTimes(1))
    expect((host.send as ReturnType<typeof vi.fn>).mock.calls[0][0]).toMatchObject({
      type: 'group.save',
      name: '重命名组',
      group: {
        id: 'g1',
        items: [
          { kind: 'section', name: 'own' },
          { kind: 'tool', name: 'read' },
        ],
      },
    })
    expect(await screen.findByText('已保存配置集')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('0:0'))
  })

  it('confirms activation and writes the group before activating it', async () => {
    const user = userEvent.setup()
    const host = renderPage()
    await screen.findByLabelText('配置集名称')
    await user.click(screen.getByRole('checkbox', { name: /read/ }))
    await user.click(screen.getByRole('checkbox', { name: /dsh-one/ }))
    await user.click(screen.getByRole('button', { name: '保存并设为生效' }))

    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('设为生效？')
    expect(dialog).toHaveTextContent('提示词段：1 个；工具：1 个')
    await user.click(within(dialog).getByRole('button', { name: '仍然设为生效' }))

    await waitFor(() => expect(host.send).toHaveBeenCalledTimes(3))
    const calls = (host.send as ReturnType<typeof vi.fn>).mock.calls.map((call) => call[0])
    expect(calls[0]).toMatchObject({ type: 'group.save' })
    expect(calls[1]).toMatchObject({ type: 'skill.policy', name: 'dsh-one', state: 'off' })
    expect(calls[2]).toMatchObject({
      type: 'group.activate',
      group: {
        items: [
          { kind: 'section', name: 'own' },
          { kind: 'tool', name: 'read' },
        ],
      },
    })
    expect(await screen.findByText('已保存并设为生效')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('0:0'))
  })

  it('keeps the DSH skill policy visible in the skill lane', async () => {
    const user = userEvent.setup()
    renderPage({ data: { skills: [] } })
    await screen.findByLabelText('配置集名称')
    const lane = screen.getByLabelText('成员类型')
    await user.click(within(lane).getByText('技能'))

    expect(await screen.findByText('作用域技能策略（不随配置集生效）')).toBeInTheDocument()
    expect(await screen.findByRole('checkbox', { name: /dsh-one/ })).toBeInTheDocument()
    expect(
      screen.getByText('当前作用域没有插件技能；DSH 技能在下方「作用域技能策略」中管理。'),
    ).toBeInTheDocument()
  })

  it('saves DSH policy drafts without touching the group when only policy changed', async () => {
    const user = userEvent.setup()
    const host = renderPage()
    await screen.findByLabelText('配置集名称')

    await user.click(screen.getByRole('checkbox', { name: /dsh-one/ }))
    await user.click(await screen.findByRole('button', { name: '保存草稿' }))

    await waitFor(() => expect(host.send).toHaveBeenCalledTimes(1))
    expect((host.send as ReturnType<typeof vi.fn>).mock.calls[0][0]).toMatchObject({
      type: 'skill.policy',
      name: 'dsh-one',
      source: 'bundled',
      state: 'off',
    })
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('0:0'))
  })

  it('keeps policy drafts and skips activation when the policy write fails', async () => {
    const user = userEvent.setup()
    const host = renderPage({
      hostPatch: {
        send: vi.fn(async () => {
          throw new Error('策略写入失败')
        }),
      },
    })
    await screen.findByLabelText('配置集名称')
    await user.click(screen.getByRole('checkbox', { name: /dsh-one/ }))
    await user.click(await screen.findByRole('button', { name: '保存并设为生效' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: '仍然设为生效' }))

    expect(
      await screen.findByText('保存技能策略失败：策略写入失败（E_UNEXPECTED）'),
    ).toBeInTheDocument()
    expect(host.send).toHaveBeenCalledTimes(1)
    expect((host.send as ReturnType<typeof vi.fn>).mock.calls[0][0]).toMatchObject({
      type: 'skill.policy',
    })
    expect(screen.getByTestId('probe')).toHaveTextContent('0:1')
  })

  it('activates without saving when nothing is dirty', async () => {
    const user = userEvent.setup()
    const host = renderPage()
    await screen.findByLabelText('配置集名称')
    await user.click(screen.getByRole('button', { name: '设为生效' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: '仍然设为生效' }))

    await waitFor(() => expect(host.send).toHaveBeenCalledTimes(1))
    expect((host.send as ReturnType<typeof vi.fn>).mock.calls[0][0]).toMatchObject({
      type: 'group.activate',
    })
  })

  it('creates an empty group with the next unique name', async () => {
    const user = userEvent.setup()
    const host = renderPage()
    await screen.findByLabelText('配置集名称')
    await user.click(screen.getByRole('button', { name: '新配置集' }))

    await waitFor(() => expect(host.send).toHaveBeenCalledTimes(1))
    expect((host.send as ReturnType<typeof vi.fn>).mock.calls[0][0]).toMatchObject({
      type: 'group.save',
      name: '配置集 2',
      group: { name: '配置集 2', items: [] },
    })
    expect(
      await screen.findByText('已创建配置集（尚未生效，可编辑后设为生效）'),
    ).toBeInTheDocument()
  })

  it('deletes the selected group after confirmation and clears the editor', async () => {
    const user = userEvent.setup()
    const host = renderPage()
    await screen.findByLabelText('配置集名称')
    await user.click(screen.getByRole('button', { name: '删除配置集' }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('删除配置集「默认组」？')
    await user.click(within(dialog).getByRole('button', { name: '确认删除' }))

    await waitFor(() => expect(host.send).toHaveBeenCalledTimes(1))
    expect((host.send as ReturnType<typeof vi.fn>).mock.calls[0][0]).toMatchObject({
      type: 'group.delete',
      id: 'g1',
    })
    expect(await screen.findByText('选择一个配置集查看或编辑')).toBeInTheDocument()
  })

  it('keeps drafts when the host rejects the save', async () => {
    const user = userEvent.setup()
    const host = renderPage({
      hostPatch: {
        send: vi.fn(async () => {
          throw new Error('写入失败')
        }),
      },
    })
    await screen.findByLabelText('配置集名称')
    await user.click(screen.getByRole('checkbox', { name: /read/ }))
    await user.click(screen.getByRole('checkbox', { name: /dsh-one/ }))
    await user.click(await screen.findByRole('button', { name: '保存草稿' }))

    expect(await screen.findByText('保存配置集失败：写入失败（E_UNEXPECTED）')).toBeInTheDocument()
    expect(host.send).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('probe')).toHaveTextContent('1:1')
  })

  it('renders inherited groups read-only in a workspace scope', async () => {
    renderPage({
      scope: workspaceScope,
      data: {
        workspaces: [{ id: 'w1', title: '工作区一', path: 'E:/repo', trusted: true }],
        activeGroup: { 'workspace:w1': '' },
      },
    })
    expect(await screen.findByText('该配置集定义在其他作用域')).toBeInTheDocument()
    expect(screen.getByLabelText('配置集名称')).toBeDisabled()
    expect(screen.getByRole('button', { name: '删除配置集' })).toBeDisabled()
    expect(
      within(screen.getByLabelText('配置集详情 默认组')).getByText('继承中'),
    ).toBeInTheDocument()
  })

  it('switches to the inline detail at narrow width and returns focus on back', async () => {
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
      const trigger = await screen.findByRole('button', { name: /默认组/ })
      expect(screen.queryByLabelText('配置集详情 默认组')).not.toBeInTheDocument()

      await user.click(trigger)
      const detail = await screen.findByLabelText('配置集详情 默认组')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(within(detail).getByLabelText('配置集名称')).toHaveValue('默认组')

      await user.click(within(detail).getByRole('button', { name: '返回列表' }))
      await waitFor(() =>
        expect(screen.queryByLabelText('配置集详情 默认组')).not.toBeInTheDocument(),
      )
      await waitFor(() => expect(trigger).toHaveFocus())
    } finally {
      window.matchMedia = original
    }
  })

  it('shows the selected group inline when the panel shrinks', async () => {
    let isNarrow = false
    const listeners = new Set<() => void>()
    const original = window.matchMedia
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          get matches() {
            return isNarrow && query.includes('max-width: 1022px')
          },
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: (_event: string, listener: () => void) => {
            listeners.add(listener)
          },
          removeEventListener: (_event: string, listener: () => void) => {
            listeners.delete(listener)
          },
          dispatchEvent: vi.fn(),
        }) as unknown as MediaQueryList,
    )
    try {
      renderPage({ data: { activeGroup: { 'global:': 'g1' } } })
      expect(await screen.findByLabelText('配置集名称')).toHaveValue('默认组')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

      act(() => {
        isNarrow = true
        for (const listener of listeners) listener()
      })

      const detail = await screen.findByLabelText('配置集详情 默认组')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(within(detail).getByLabelText('配置集名称')).toHaveValue('默认组')
      expect(within(detail).getByRole('button', { name: '返回列表' })).toBeInTheDocument()
    } finally {
      window.matchMedia = original
    }
  })

  it('groups tool options by their source', async () => {
    const sourced: PromptSectionView = {
      name: 'tool-schema:omd_state_write',
      kind: 'tool',
      tokens: 5,
      text: 'omd',
      source: {
        kind: 'plugin',
        id: 'oh-my-dsh',
        label: 'oh-my-dsh',
        inferred: true,
        presets: ['standard'],
      },
    }
    renderPage({
      hostPatch: {
        listPrompts: vi.fn(async () => [...live(), sourced]),
      },
    })
    const group = await screen.findByLabelText('工具来源 oh-my-dsh')
    expect(within(group).getByText('推断')).toBeInTheDocument()
    expect(group).toHaveTextContent('预设：standard')
    expect(screen.getByLabelText('工具来源 未分类')).toBeInTheDocument()
  })

  it('opens the preview drawer with budget and effective summary', async () => {
    const user = userEvent.setup()
    renderPage({ data: { activeGroup: { 'global:': 'g1' } } })
    await screen.findByLabelText('配置集名称')
    await user.click(screen.getByRole('button', { name: /预.?览/ }))

    const dialog = await screen.findByRole('dialog')
    const panel = within(dialog).getByLabelText('上下文预览')
    expect(panel).toHaveTextContent('10 / 200K tok')
    expect(panel).toHaveTextContent('<1% 预算')
    expect(panel).toHaveTextContent('生效中')
    expect(panel).toHaveTextContent('提示词段 10')
    expect(panel).toHaveTextContent('1 段 / 0 工具 / 0 技能 / 0 MCP')
  })

  it('previews the unsaved draft of the selected group', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByLabelText('配置集名称')
    await user.click(screen.getByRole('checkbox', { name: /read/ }))
    await user.click(screen.getByRole('button', { name: /预.?览/ }))

    const dialog = await screen.findByRole('dialog')
    const panel = within(dialog).getByLabelText('上下文预览')
    expect(panel).toHaveTextContent('未生效草稿')
    expect(panel).toHaveTextContent('正在编辑「默认组」')
    expect(panel).toHaveTextContent('工具 30')
    expect(panel).toHaveTextContent('40 / 200K tok')
  })

  it('aborts copying when an enabled skill body is missing', async () => {
    const user = userEvent.setup()
    const host = renderPage({
      data: {
        groups: [group({ items: [{ kind: 'skill', name: 'alpha' }] })],
      },
      hostPatch: {
        getSkillTexts: vi.fn(async () => ({ texts: {}, missing: ['alpha'] })),
      },
    })
    await screen.findByLabelText('配置集名称')
    await user.click(screen.getByRole('button', { name: /预.?览/ }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: '复制生效内容' }))

    expect(await screen.findByText('复制已中止：部分技能正文未加载（W_COPY）')).toBeInTheDocument()
    expect(host.getSkillTexts).toHaveBeenCalledWith(['alpha'], globalScope)
  })

  it('copies the effective text after loading skill bodies', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn(async (_text: string) => undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })
    try {
      const host = renderPage({
        data: {
          groups: [group({ items: [{ kind: 'skill', name: 'alpha' }] })],
        },
        hostPatch: {
          getSkillTexts: vi.fn(async () => ({ texts: { alpha: '技能正文' }, missing: [] })),
        },
      })
      await screen.findByLabelText('配置集名称')
      await user.click(screen.getByRole('button', { name: /预.?览/ }))
      const dialog = await screen.findByRole('dialog')
      await user.click(within(dialog).getByRole('button', { name: '复制生效内容' }))

      expect(await screen.findByText('已复制生效内容')).toBeInTheDocument()
      expect(host.getSkillTexts).toHaveBeenCalledWith(['alpha'], globalScope)
      expect(writeText).toHaveBeenCalledTimes(1)
      const text = String(writeText.mock.calls[0][0])
      expect(text).toContain('# 配置集：默认组')
      expect(text).toContain('## 技能：alpha\n技能正文')
    } finally {
      Reflect.deleteProperty(navigator, 'clipboard')
    }
  })

  it('reports a clipboard rejection while copying', async () => {
    const user = userEvent.setup()
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn(async () => Promise.reject(new Error('denied'))) },
    })
    try {
      renderPage({
        data: {
          groups: [group({ items: [{ kind: 'skill', name: 'alpha' }] })],
        },
        hostPatch: {
          getSkillTexts: vi.fn(async () => ({ texts: { alpha: '技能正文' }, missing: [] })),
        },
      })
      await screen.findByLabelText('配置集名称')
      await user.click(screen.getByRole('button', { name: /预.?览/ }))
      const dialog = await screen.findByRole('dialog')
      await user.click(within(dialog).getByRole('button', { name: '复制生效内容' }))

      expect(
        await screen.findByText('无法写入剪贴板，请检查浏览器权限（E_CLIPBOARD）'),
      ).toBeInTheDocument()
    } finally {
      Reflect.deleteProperty(navigator, 'clipboard')
    }
  })

  it('shows the preview empty state when no group is effective', async () => {
    const user = userEvent.setup()
    renderPage({ data: { groups: [] } })
    await user.click(screen.getByRole('button', { name: /预.?览/ }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('当前作用域没有生效配置集')).toBeInTheDocument()
  })

  it('reports a missing store-lock diagnostic interface', async () => {
    const user = userEvent.setup()
    renderPage({ hostPatch: { listStoreLocks: undefined } })
    await user.click(screen.getByRole('button', { name: '存储锁' }))
    const modal = await screen.findByRole('dialog')
    expect(
      await within(modal).findByText('宿主未提供存储锁诊断接口（E_UNEXPECTED）'),
    ).toBeInTheDocument()
  })

  it('keeps the lock read error visible', async () => {
    const user = userEvent.setup()
    renderPage({
      hostPatch: {
        listStoreLocks: vi.fn(async () => {
          throw new Error('读取失败')
        }),
      },
    })
    await user.click(screen.getByRole('button', { name: '存储锁' }))
    const modal = await screen.findByRole('dialog')
    expect(await within(modal).findByText('读取失败（E_UNEXPECTED）')).toBeInTheDocument()
  })

  it('keeps the lock list when clearing fails', async () => {
    const user = userEvent.setup()
    const listStoreLocks = vi.fn(async () => [
      {
        kind: 'global' as const,
        status: 'stale' as const,
        path: '/store/.lock',
        pid: 42,
        createdAt: '2026-12-02T00:00:00Z',
        mtimeMs: Date.parse('2026-12-02T00:00:00Z'),
        size: 12,
        fingerprint: 'fp-1',
        removable: true,
        reason: '进程不存在',
      },
    ])
    renderPage({
      hostPatch: {
        listStoreLocks,
        clearStoreLock: vi.fn(async () => {
          throw new Error('清理失败')
        }),
      },
    })
    await user.click(screen.getByRole('button', { name: '存储锁' }))
    const modal = await screen.findByRole('dialog')
    await user.click(within(modal).getByRole('button', { name: '清理残留锁' }))
    const dialogs = await screen.findAllByRole('dialog')
    const confirm = dialogs.find((entry) =>
      within(entry).queryByRole('button', { name: '确认删除' }),
    )
    await user.click(within(confirm as HTMLElement).getByRole('button', { name: '确认删除' }))
    expect(await screen.findByText('清理存储锁失败：清理失败（E_UNEXPECTED）')).toBeInTheDocument()
    expect(within(modal).getByText('/store/.lock')).toBeInTheDocument()
  })

  it('loads store locks and clears a removable stale lock', async () => {
    const user = userEvent.setup()
    const listStoreLocks = vi
      .fn()
      .mockResolvedValueOnce([
        {
          kind: 'global',
          status: 'stale',
          path: '/store/.lock',
          pid: 42,
          createdAt: '2026-12-02T00:00:00Z',
          mtimeMs: Date.parse('2026-12-02T00:00:00Z'),
          size: 12,
          fingerprint: 'fp-1',
          removable: true,
          reason: '进程不存在',
        },
        {
          kind: 'workspace',
          id: 'w1',
          status: 'held',
          path: '/ws/.lock',
          pid: 43,
          createdAt: '2026-12-02T00:00:00Z',
          mtimeMs: Date.parse('2026-12-02T00:00:00Z'),
          size: 8,
          fingerprint: 'fp-2',
          removable: false,
        },
      ])
      .mockResolvedValue([])
    const clearStoreLock = vi.fn(async () => ({ cleared: true }))
    const host = renderPage({ hostPatch: { listStoreLocks, clearStoreLock } })

    await user.click(screen.getByRole('button', { name: '存储锁' }))
    const modal = await screen.findByRole('dialog')
    expect(within(modal).getByText('存储锁诊断')).toBeInTheDocument()
    expect(within(modal).getByText('/store/.lock')).toBeInTheDocument()
    expect(within(modal).getByText('/ws/.lock')).toBeInTheDocument()
    await user.click(within(modal).getByRole('button', { name: '清理残留锁' }))

    const dialogs = await screen.findAllByRole('dialog')
    const confirm = dialogs.find((entry) =>
      within(entry).queryByRole('button', { name: '确认删除' }),
    )
    expect(confirm).toBeDefined()
    await user.click(within(confirm as HTMLElement).getByRole('button', { name: '确认删除' }))
    await waitFor(() => expect(clearStoreLock).toHaveBeenCalledWith('global', undefined, 'fp-1'))
    expect(await screen.findByText('已清理残留存储锁')).toBeInTheDocument()
    await waitFor(() => expect(listStoreLocks).toHaveBeenCalledTimes(2))
    expect(host.send).not.toHaveBeenCalled()
  })

  it('blocks saving a zero-tool group while the prompt catalog is unavailable', async () => {
    const user = userEvent.setup()
    const host = renderPage({
      hostPatch: {
        listPrompts: vi.fn(async () => {
          throw new Error('目录不可用')
        }),
      },
    })
    expect(await screen.findByText('工具候选目录不可用')).toBeInTheDocument()

    const name = await screen.findByLabelText('配置集名称')
    await user.clear(name)
    await user.type(name, '重命名组')
    await user.click(await screen.findByRole('button', { name: '保存草稿' }))

    // 候选不可用时，“0 个工具”无法确认是用户选择：先确认，取消则不保存。
    const dialog = await screen.findByRole('dialog')
    // antd confirm 同时渲染页头标题与 confirm-body 标题，文本会出现两次。
    expect(within(dialog).getAllByText('保存会放行 0 个工具？').length).toBeGreaterThan(0)
    await user.click(within(dialog).getByRole('button', { name: /^取\s*消$/ }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(host.send).not.toHaveBeenCalled()

    // 用户显式确认后，空白名单仍然可以保存。
    await user.click(await screen.findByRole('button', { name: '保存草稿' }))
    const again = await screen.findByRole('dialog')
    await user.click(within(again).getByRole('button', { name: '仍然保存（放行 0 个工具）' }))
    await waitFor(() => expect(host.send).toHaveBeenCalledTimes(1))
    expect((host.send as ReturnType<typeof vi.fn>).mock.calls[0][0]).toMatchObject({
      type: 'group.save',
      group: { items: [{ kind: 'section', name: 'own' }] },
    })
  })

  it('saves a zero-tool group without confirmation when candidates are available', async () => {
    const user = userEvent.setup()
    const host = renderPage()
    // 工具候选加载完成后才取消拦截；这里用候选出现证明目录已就绪。
    expect(await screen.findByRole('checkbox', { name: /read/ })).toBeInTheDocument()
    const name = await screen.findByLabelText('配置集名称')
    await user.clear(name)
    await user.type(name, '重命名组')
    await user.click(await screen.findByRole('button', { name: '保存草稿' }))

    await waitFor(() => expect(host.send).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('does not gate a zero-tool save while the candidate catalog is still loading', async () => {
    const user = userEvent.setup()
    const host = renderPage({
      hostPatch: { listPrompts: vi.fn(() => new Promise<PromptSectionView[]>(() => {})) },
    })
    // 加载中不是“不可用”：不显示不可用告警，也不弹零工具确认。
    expect(screen.queryByText('工具候选目录不可用')).not.toBeInTheDocument()

    const name = await screen.findByLabelText('配置集名称')
    await user.clear(name)
    await user.type(name, '重命名组')
    await user.click(await screen.findByRole('button', { name: '保存草稿' }))

    await waitFor(() => expect(host.send).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
