import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { AppProviders } from '../../../../src/UI-next/app/AppProviders'
import { usePanelHost } from '../../../../src/UI-next/app/PanelHostProvider'
import { useDispatch } from '../../../../src/UI-next/app/state/DispatchContext'
import { createAppStateFromSnapshot } from '../../../../src/UI-next/app/state/reducer'
import type { PanelHost } from '../../../../src/UI-next/data/host'
import { DSH_POLICY_NOTE, SkillsPage } from '../../../../src/UI-next/features/skills/SkillsPage'
import type {
  DshSkill,
  DshSkillDetail,
  GroupRecord,
  SkillSummary,
  Snapshot,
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

function snapshot(data: { skills?: SkillSummary[]; groups?: GroupRecord[] } = {}): Snapshot {
  return createSnapshot({
    revision: 8,
    bootstrap: { skills: data.skills ?? [plugin()], groups: data.groups ?? [group()] },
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

function renderPage(
  options: {
    data?: Parameters<typeof snapshot>[0]
    hostPatch?: Partial<PanelHost>
    narrow?: boolean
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
    <AppProviders host={host} initialState={createAppStateFromSnapshot(snap, scope)}>
      <SkillsPage />
      {options.extra}
    </AppProviders>,
  )
  return host
}

describe('SkillsPage', { timeout: 15000 }, () => {
  it('lists plugin and DSH skills, loads text on selection, and shows SKILL.md', async () => {
    const user = userEvent.setup()
    const host = renderPage()

    expect(await screen.findByText('插件 1 · DSH 1')).toBeInTheDocument()
    expect(await screen.findByText('插件正文内容')).toBeInTheDocument()
    const detail = screen.getByRole('region', { name: '技能详情' })
    expect(within(detail).getByRole('heading', { name: 'Alpha 技能' })).toBeInTheDocument()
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

    expect(await within(dialog).findByText('策略写入失败')).toBeInTheDocument()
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

    expect(await screen.findByText('宿主不可达')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /重.?试/ }))
    expect(await screen.findByText('重试后的正文')).toBeInTheDocument()
    expect(getSkillTexts).toHaveBeenCalledTimes(2)
  })

  it('uses a panel drawer at narrow width and returns focus to the row on Escape', async () => {
    const original = window.matchMedia
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: query.includes('max-width: 767px'),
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
      expect(within(dialog).getByRole('heading', { name: 'Alpha 技能' })).toBeInTheDocument()
      await user.keyboard('{Escape}')
      await waitFor(() => expect(trigger).toHaveFocus())
    } finally {
      window.matchMedia = original
    }
  })
})
