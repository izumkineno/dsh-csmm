import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { AppProviders } from '../../../../src/UI-next/app/AppProviders'
import { createAppStateFromSnapshot } from '../../../../src/UI-next/app/state/reducer'
import { useGroupsSelector, useUiSelector } from '../../../../src/UI-next/app/state/StateContext'
import type { PanelHost } from '../../../../src/UI-next/data/host'
import { PromptsPage } from '../../../../src/UI-next/features/prompts/PromptsPage'
import type {
  CustomPromptRecord,
  GroupRecord,
  PromptSectionView,
  SectionRecord,
  Snapshot,
} from '../../../../src/shared/types'
import { createFakePanelHost } from '../../fixtures/host'
import { createSnapshot } from '../../fixtures/snapshot'

const scope = { kind: 'global' as const }
const live: PromptSectionView[] = [
  { name: 'dsh', kind: 'section', tokens: 20, text: 'DSH 段落' },
  { name: 'ctx', kind: 'context', tokens: 7, text: '运行时上下文' },
  { name: 'tool-schema:read', kind: 'tool', tokens: 30, text: '读取工具' },
]

function custom(patch: Partial<CustomPromptRecord> = {}): CustomPromptRecord {
  return {
    id: 'c1',
    title: '现有自定义',
    scope,
    text: '自定义正文',
    enabled: true,
    ...patch,
  }
}

function section(patch: Partial<SectionRecord> = {}): SectionRecord {
  return { name: 'own', source: 'prompt', tokens: 10, kind: 'section', text: '自有段落', ...patch }
}

function group(patch: Partial<GroupRecord> = {}): GroupRecord {
  return {
    id: 'g1',
    name: '默认组',
    scope,
    enabled: true,
    items: [{ kind: 'section', name: 'own' }],
    ...patch,
  }
}

function snapshot(
  data: {
    customs?: CustomPromptRecord[]
    sections?: SectionRecord[]
    groups?: GroupRecord[]
  } = {},
): Snapshot {
  return createSnapshot({
    revision: 7,
    bootstrap: {
      customs: data.customs ?? [],
      sections: data.sections ?? [],
      groups: data.groups ?? [],
    },
  })
}

function renderPage(data: Parameters<typeof snapshot>[0] = {}, hostPatch: Partial<PanelHost> = {}) {
  const snap = snapshot(data)
  const host = createFakePanelHost({
    snapshot: vi.fn(async () => snap),
    listPrompts: vi.fn(async () => live),
    ...hostPatch,
  })
  render(
    <AppProviders host={host} initialState={createAppStateFromSnapshot(snap, scope)}>
      <PromptsPage />
    </AppProviders>,
  )
  return host
}

function Probe() {
  const focus = useGroupsSelector((state) => state.focusItem)
  const tab = useUiSelector((state) => state.tab)
  return (
    <div data-testid="probe">{tab + ':' + (focus ? focus.kind + ':' + focus.name : 'none')}</div>
  )
}

describe('PromptsPage', { timeout: 60000 }, () => {
  it('groups the catalog, shows details and copies the full text', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })
    try {
      renderPage({ customs: [custom()], sections: [section()], groups: [group()] })

      expect(await screen.findByRole('heading', { name: '现有自定义' })).toBeInTheDocument()
      expect(screen.getByText('全部 (5)')).toBeInTheDocument()
      expect(screen.getByText('自定义提示词')).toBeInTheDocument()
      expect(screen.getByText('提示词段')).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: /^dsh/ }))
      expect(await screen.findByRole('heading', { name: 'dsh' })).toBeInTheDocument()
      const detail = screen.getByRole('region', { name: '提示词详情' })
      expect(within(detail).getByText('DSH 段落')).toBeInTheDocument()
      expect(within(detail).getByText('DSH')).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: '复制全文' }))
      await waitFor(() => expect(writeText).toHaveBeenCalledWith('DSH 段落'))
      expect(await screen.findByText('已复制全文')).toBeInTheDocument()
    } finally {
      Reflect.deleteProperty(navigator, 'clipboard')
    }
  })

  it('validates and saves a new custom prompt', async () => {
    const user = userEvent.setup()
    const host = renderPage({
      sections: [section()],
      customs: [
        custom({
          id: 'w1-c1',
          title: '代码审查口径',
          scope: { kind: 'workspace', id: 'w1' },
        }),
      ],
    })
    const send = host.send as ReturnType<typeof vi.fn>

    await user.click(screen.getByRole('button', { name: /新建自定义/ }))
    const dialog = await screen.findByRole('dialog')
    const title = within(dialog).getByPlaceholderText('例如 代码审查口径')
    expect(title).toHaveValue('自定义 1')

    await user.clear(title)
    await user.click(within(dialog).getByRole('button', { name: /保.?存/ }))
    expect((await within(dialog).findAllByText('请填写标题')).length).toBeGreaterThan(0)
    expect(send).not.toHaveBeenCalled()

    await user.type(title, '代码审查口径')
    await user.type(
      within(dialog).getByPlaceholderText('支持 Markdown；保存后在启用状态下参与装配。'),
      '审查时先看边界条件。',
    )
    await user.click(within(dialog).getByRole('button', { name: /保.?存/ }))
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1))
    expect(send.mock.calls[0][0]).toMatchObject({
      type: 'custom.save',
      scope: { kind: 'global' },
      custom: { title: '代码审查口径', text: '审查时先看边界条件。', scope: { kind: 'global' } },
    })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(await screen.findByText('自定义提示词已保存')).toBeInTheDocument()
  })

  it('edits an existing custom prompt with its initial values', async () => {
    const user = userEvent.setup()
    const host = renderPage({ customs: [custom()], sections: [section()] })
    const send = host.send as ReturnType<typeof vi.fn>
    await screen.findByRole('heading', { name: '现有自定义' })

    await user.click(screen.getByRole('button', { name: '编辑自定义提示词' }))
    const dialog = await screen.findByRole('dialog')
    const title = within(dialog).getByPlaceholderText('例如 代码审查口径')
    const body = within(dialog).getByPlaceholderText('支持 Markdown；保存后在启用状态下参与装配。')
    expect(title).toHaveValue('现有自定义')
    expect(body).toHaveValue('自定义正文')

    await user.clear(title)
    await user.type(title, '更新后的自定义')
    await user.clear(body)
    await user.type(body, '更新后的正文')
    await user.click(within(dialog).getByRole('button', { name: /保.?存/ }))

    await waitFor(() => expect(send).toHaveBeenCalledTimes(1))
    expect(send.mock.calls[0][0]).toMatchObject({
      type: 'custom.save',
      scope: { kind: 'global' },
      custom: { id: 'c1', title: '更新后的自定义', text: '更新后的正文' },
    })
  })

  it('keeps the custom prompt form and draft when saving fails', async () => {
    const user = userEvent.setup()
    const host = renderPage(
      { sections: [section()] },
      {
        send: vi.fn(async () => {
          throw new Error('模拟写入失败')
        }),
      },
    )

    await user.click(screen.getByRole('button', { name: /新建自定义/ }))
    const dialog = await screen.findByRole('dialog')
    const title = within(dialog).getByPlaceholderText('例如 代码审查口径')
    await user.clear(title)
    await user.type(title, '保留标题')
    await user.click(within(dialog).getByRole('button', { name: /保.?存/ }))

    await waitFor(() => expect(host.send).toHaveBeenCalledTimes(1))
    expect(await screen.findByText('模拟写入失败')).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(
      within(screen.getByRole('dialog')).getByPlaceholderText('例如 代码审查口径'),
    ).toHaveValue('保留标题')
    expect(screen.queryByText('自定义提示词已保存')).not.toBeInTheDocument()
  })

  it('toggles and deletes a custom prompt after confirmation', async () => {
    const user = userEvent.setup()
    const host = renderPage({ customs: [custom()], sections: [section()] })
    const send = host.send as ReturnType<typeof vi.fn>
    await screen.findByRole('heading', { name: '现有自定义' })

    await user.click(screen.getByRole('checkbox', { name: '停用自定义提示词 现有自定义' }))
    await waitFor(() =>
      expect(send.mock.calls.some((call) => call[0].type === 'custom.toggle')).toBe(true),
    )

    await user.click(screen.getByRole('button', { name: '删除自定义提示词' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getAllByText(/删除 现有自定义？/).length).toBeGreaterThan(0)
    await user.click(within(dialog).getByRole('button', { name: /删.?除/ }))
    await waitFor(() =>
      expect(send.mock.calls.some((call) => call[0].type === 'custom.delete')).toBe(true),
    )
    expect(await screen.findByText('自定义提示词已删除')).toBeInTheDocument()
  })

  it('jumps to the group editor with the item focused', async () => {
    const user = userEvent.setup()
    const snap = snapshot({ sections: [section()], groups: [group()] })
    const host = createFakePanelHost({
      snapshot: vi.fn(async () => snap),
      listPrompts: vi.fn(async () => live),
    })
    render(
      <AppProviders host={host} initialState={createAppStateFromSnapshot(snap, scope)}>
        <PromptsPage />
        <Probe />
      </AppProviders>,
    )

    await screen.findByRole('heading', { name: 'own' })
    await user.click(screen.getByRole('button', { name: '在配置集中编辑' }))
    expect(screen.getByTestId('probe')).toHaveTextContent('manage:section:own')
  })

  it('uses a panel drawer for details at narrow width', async () => {
    const original = window.matchMedia
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: query.includes('max-width: 1023px'),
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
      renderPage({ customs: [custom()], sections: [section()] })
      await screen.findByText('现有自定义')
      const trigger = screen.getByRole('button', { name: /^现有自定义/ })
      await user.click(trigger)
      const dialog = await screen.findByRole('dialog')
      expect(within(dialog).getAllByRole('heading', { name: '现有自定义' }).length).toBeGreaterThan(
        0,
      )
      expect(within(dialog).getByText('自定义正文')).toBeInTheDocument()

      await user.keyboard('{Escape}')
      await waitFor(() => expect(trigger).toHaveFocus())
    } finally {
      window.matchMedia = original
    }
  })

  it('shows a retry when the live prompt read fails', async () => {
    const user = userEvent.setup()
    const listPrompts = vi
      .fn()
      .mockRejectedValueOnce(new Error('宿主不可达'))
      .mockResolvedValueOnce(live)
    renderPage({ sections: [section()] }, { listPrompts })

    expect(await screen.findByText('运行上下文读取失败')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /重.?试/ }))
    await waitFor(() => expect(listPrompts).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.queryByText('运行上下文读取失败')).not.toBeInTheDocument())
    expect(await screen.findByRole('button', { name: /^dsh/ })).toBeInTheDocument()
  })
})
