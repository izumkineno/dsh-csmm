import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { AppProviders } from '../../../../src/UI/app/AppProviders'
import { createAppStateFromSnapshot } from '../../../../src/UI/app/state/reducer'
import type { AppState } from '../../../../src/UI/app/state/types'
import { useGroups, useUi } from '../../../../src/UI/app/state/StateContext'
import type { PanelHost } from '../../../../src/UI/data/host'
import { McpPage } from '../../../../src/UI/features/mcp/McpPage'
import type {
  GroupRecord,
  McpProbeOutcome,
  McpServerEntry,
  McpServerRecord,
  Scope,
  Snapshot,
} from '../../../../src/shared/types'
import { serverKey } from '../../../../src/shared/types'
import { createFakePanelHost } from '../../fixtures/host'
import { createBootstrap, createSnapshot } from '../../fixtures/snapshot'

function server(patch: Partial<McpServerRecord> = {}): McpServerRecord {
  return {
    name: 'local',
    label: '本地文件',
    scope: 'global',
    transport: 'stdio',
    tokens: 1200,
    auth: 'none',
    tools: [
      { name: 'read_file', on: true },
      { name: 'write_file', on: false },
    ],
    instructions: '本地文件系统工具',
    command: 'npx',
    args: ['server'],
    ...patch,
  }
}

function entryOf(record: McpServerRecord, patch: Partial<McpServerEntry> = {}): McpServerEntry {
  return {
    ...record,
    serverKey: serverKey(record, record.name),
    inherited: false,
    health: record.enabled === false ? 'disabled' : 'ready',
    toolCount: record.tools.filter((tool) => tool.on).length,
    lastProbeAt: 1000,
    ...patch,
  }
}

function makeSnapshot(servers: McpServerRecord[], groups: GroupRecord[] = []): Snapshot {
  const bootstrap = createBootstrap({
    servers,
    groups,
    mcpServers: servers.map((item) => entryOf(item)),
  })
  return createSnapshot({ revision: 7, bootstrap })
}

function baseHost(overrides: Partial<PanelHost> = {}): PanelHost {
  return createFakePanelHost({ ...overrides })
}

function StateProbe() {
  const ui = useUi()
  const groups = useGroups()
  const focus = groups.focusItem
  return (
    <output data-testid="probe">
      {ui.tab}|{focus ? focus.kind + ':' + focus.name : 'none'}
    </output>
  )
}

function renderPage(
  servers: McpServerRecord[],
  host: PanelHost = baseHost(),
  scope: Scope = { kind: 'global' },
  groups: GroupRecord[] = [],
  prepareState?: (state: AppState) => AppState,
) {
  const initial = createAppStateFromSnapshot(makeSnapshot(servers, groups), scope)
  render(
    <AppProviders host={host} initialState={prepareState ? prepareState(initial) : initial}>
      <McpPage />
      <StateProbe />
    </AppProviders>,
  )
  return host
}

async function openDetail(user: ReturnType<typeof userEvent.setup>, label: RegExp) {
  await user.click(screen.getByRole('button', { name: label }))
  return screen.getByRole('region', { name: '服务器详情' })
}

function commands(host: PanelHost) {
  return (host.send as ReturnType<typeof vi.fn>).mock.calls.map((call) => call[0])
}

describe('McpPage', { timeout: 60000 }, () => {
  it('lists servers by key, filters them and shows the keyed detail', async () => {
    const user = userEvent.setup()
    renderPage([
      server(),
      server({ name: 'remote', label: '远程服务', transport: 'http', url: 'https://mcp.example' }),
    ])

    expect(screen.getByRole('heading', { name: 'MCP 服务器' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^本地文件/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^远程服务/ })).toBeInTheDocument()

    await user.type(screen.getByRole('searchbox', { name: '搜索服务器' }), '远程')
    expect(screen.queryByRole('button', { name: /^本地文件/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^远程服务/ })).toBeInTheDocument()

    const detail = await openDetail(user, /^远程服务/)
    expect(within(detail).getByText('远程服务')).toBeInTheDocument()
    expect(within(detail).getByText('https://mcp.example')).toBeInTheDocument()
    expect(within(detail).getByText('global:remote')).toBeInTheDocument()
    expect(within(detail).getAllByText('可用').length).toBeGreaterThan(0)
  })

  it('edits a server and saves through mcp.save without a status field', async () => {
    const user = userEvent.setup()
    const host = renderPage([server()])

    const detail = await openDetail(user, /^本地文件/)
    await user.click(within(detail).getByRole('button', { name: '编辑服务器' }))

    const dialog = await screen.findByRole('dialog')
    const name = within(dialog).getByPlaceholderText('例如 context7')
    expect(name).toBeDisabled()
    expect(name).toHaveValue('local')

    await user.click(within(dialog).getByRole('button', { name: /^保\s*存$/ }))
    await waitFor(() => expect(host.send).toHaveBeenCalled())
    const save = commands(host).find((command) => command.type === 'mcp.save')
    expect(save).toMatchObject({
      type: 'mcp.save',
      scope: { kind: 'global' },
      server: { name: 'local', command: 'npx', args: ['server'] },
    })
    expect(save.server).not.toHaveProperty('status')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('returns focus to the trigger after closing the create modal', async () => {
    const user = userEvent.setup()
    renderPage([server()])
    const trigger = screen.getByRole('button', { name: /新建服务器/ })

    await user.click(trigger)
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /^取\s*消$/ }))

    await waitFor(() => expect(trigger).toHaveFocus())
  })

  it('shows real probe facts and discovered tools with descriptions', async () => {
    const user = userEvent.setup()
    const outcome: McpProbeOutcome = {
      status: 'connected',
      tools: [
        { name: 'read_file', on: true, description: '读取文件' },
        { name: 'list_dir', on: true, description: '列出目录中的文件' },
      ],
      message: '探测成功',
      toast: '连接成功',
      protocolVersion: '2025-06-18',
      serverInfo: { name: 'fixture', version: '1.0.0' },
      toolCount: 2,
      latencyMs: 12,
    }
    const testConnection = vi.fn(async (_server: McpServerRecord) => outcome)
    const host = renderPage([server()], baseHost({ testConnection }))

    const detail = await openDetail(user, /^本地文件/)
    await user.click(within(detail).getByRole('button', { name: /测试连接/ }))

    await waitFor(() => expect(testConnection).toHaveBeenCalledTimes(1))
    expect(testConnection.mock.calls[0][0]).toMatchObject({ name: 'local' })
    const probe = await within(detail).findByRole('region', { name: '连接测试' })
    await within(probe).findByText('探测成功')
    expect(within(probe).getByText('2025-06-18')).toBeInTheDocument()
    expect(within(probe).getByText('fixture 1.0.0')).toBeInTheDocument()
    expect(within(probe).getByText('工具数')).toBeInTheDocument()
    expect(within(probe).getAllByText('12 ms').length).toBeGreaterThan(0)
    const statusRegion = within(detail).getByRole('region', { name: '连接状态' })
    expect(within(statusRegion).getAllByText('可用').length).toBeGreaterThan(0)
    expect(within(statusRegion).getByText('探测到的工具')).toBeInTheDocument()

    const toolsRegion = within(detail).getByRole('region', { name: '工具' })
    expect(within(toolsRegion).getByText('list_dir')).toBeInTheDocument()
    expect(within(toolsRegion).getByText('列出目录中的文件')).toBeInTheDocument()
    const candidate = within(toolsRegion).getByRole('checkbox', { name: /list_dir/ })
    expect(candidate).not.toBeChecked()
    await user.click(candidate)
    await waitFor(() => expect(within(toolsRegion).getByText('有未保存修改')).toBeInTheDocument())
    await user.click(within(toolsRegion).getByRole('button', { name: '保存工具选择' }))
    await waitFor(() =>
      expect(commands(host)).toContainEqual({
        type: 'mcp.tools',
        scope: { kind: 'global' },
        name: 'local',
        tools: [
          { name: 'read_file', on: true },
          { name: 'write_file', on: false },
          { name: 'list_dir', on: true },
        ],
      }),
    )
  })

  it('invalidates the previous probe after a configuration change', async () => {
    const user = userEvent.setup()
    const outcome: McpProbeOutcome = {
      status: 'connected',
      tools: [{ name: 'read_file', on: true, description: '读取文件' }],
      message: '探测成功',
      toast: '连接成功',
      toolCount: 1,
      latencyMs: 8,
    }
    const testConnection = vi.fn(async () => outcome)
    const snapshot = makeSnapshot([server()])
    const host = baseHost({ testConnection, snapshot: vi.fn(async () => snapshot) })
    renderPage([server()], host)

    const detail = await openDetail(user, /^本地文件/)
    await user.click(within(detail).getByRole('button', { name: /测试连接/ }))
    await within(detail).findByText('探测成功')
    const statusRegion = within(detail).getByRole('region', { name: '连接状态' })
    expect(within(statusRegion).getAllByText('可用').length).toBeGreaterThan(0)

    await user.click(within(detail).getByRole('switch', { name: '停用服务器' }))
    await waitFor(() =>
      expect(commands(host)).toContainEqual({
        type: 'mcp.toggle',
        scope: { kind: 'global' },
        name: 'local',
      }),
    )
    await waitFor(() =>
      expect(within(statusRegion).getAllByText('未探测').length).toBeGreaterThan(0),
    )
    expect(within(statusRegion).queryByText('可用')).not.toBeInTheDocument()
    expect(within(detail).queryByRole('region', { name: '连接测试' })).not.toBeInTheDocument()
  })

  it('invalidates the probe after saving the server form', async () => {
    const user = userEvent.setup()
    const outcome: McpProbeOutcome = {
      status: 'connected',
      tools: [{ name: 'read_file', on: true, description: '读取文件' }],
      message: '探测成功',
      toast: '连接成功',
      toolCount: 1,
      latencyMs: 8,
    }
    const testConnection = vi.fn(async () => outcome)
    const snapshot = makeSnapshot([server()])
    const host = baseHost({ testConnection, snapshot: vi.fn(async () => snapshot) })
    renderPage([server()], host)

    const detail = await openDetail(user, /^本地文件/)
    await user.click(within(detail).getByRole('button', { name: /测试连接/ }))
    await within(detail).findByText('探测成功')
    const statusRegion = within(detail).getByRole('region', { name: '连接状态' })
    expect(within(statusRegion).getAllByText('可用').length).toBeGreaterThan(0)

    await user.click(within(detail).getByRole('button', { name: '编辑服务器' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /^保\s*存$/ }))

    await waitFor(() =>
      expect(commands(host)).toContainEqual(expect.objectContaining({ type: 'mcp.save' })),
    )
    await waitFor(() =>
      expect(within(statusRegion).getAllByText('未探测').length).toBeGreaterThan(0),
    )
    expect(within(statusRegion).queryByText('可用')).not.toBeInTheDocument()
    expect(within(detail).queryByRole('region', { name: '连接测试' })).not.toBeInTheDocument()
  })

  it('keeps unsaved discovered tools when turning off a saved tool', async () => {
    const user = userEvent.setup()
    const outcome: McpProbeOutcome = {
      status: 'connected',
      tools: [
        { name: 'read_file', on: true, description: '读取文件' },
        { name: 'list_dir', on: true, description: '列出目录中的文件' },
      ],
      message: '探测成功',
      toast: '连接成功',
      toolCount: 2,
      latencyMs: 9,
    }
    const host = renderPage([server()], baseHost({ testConnection: vi.fn(async () => outcome) }))
    const detail = await openDetail(user, /^本地文件/)
    await user.click(within(detail).getByRole('button', { name: /测试连接/ }))

    const toolsRegion = await within(detail).findByRole('region', { name: '工具' })
    await within(toolsRegion).findByText('list_dir')
    const discovered = within(toolsRegion).getByRole('checkbox', { name: /list_dir/ })
    await user.click(discovered)
    expect(discovered).toBeChecked()

    const saved = within(toolsRegion).getByRole('checkbox', { name: /read_file/ })
    await user.click(saved)
    await waitFor(() => expect(discovered).toBeChecked())
    expect(within(toolsRegion).getByText('有未保存修改')).toBeInTheDocument()

    await user.click(within(toolsRegion).getByRole('button', { name: '保存工具选择' }))
    await waitFor(() =>
      expect(commands(host)).toContainEqual({
        type: 'mcp.tools',
        scope: { kind: 'global' },
        name: 'local',
        tools: [
          { name: 'read_file', on: false },
          { name: 'write_file', on: false },
          { name: 'list_dir', on: true },
        ],
      }),
    )
  })

  it('does not probe a disabled server', async () => {
    const user = userEvent.setup()
    const testConnection = vi.fn(async () => ({
      status: 'connected' as const,
      tools: [],
      message: '探测成功',
      toast: '连接成功',
      toolCount: 0,
      latencyMs: 1,
    }))
    renderPage([server({ enabled: false })], baseHost({ testConnection }))

    const detail = await openDetail(user, /^本地文件/)
    expect(within(detail).getAllByText('已停用').length).toBeGreaterThan(0)
    const probeButton = within(detail).getByRole('button', { name: '测试连接' })
    expect(probeButton).toBeDisabled()
    await user.click(probeButton)
    expect(testConnection).not.toHaveBeenCalled()
  })

  it('renders a failed probe with its error code and retry button', async () => {
    const user = userEvent.setup()
    const outcome: McpProbeOutcome = {
      status: 'error',
      tools: [],
      message: '握手超时',
      toast: '连接失败',
      code: 'E_MCP_TIMEOUT',
      toolCount: 0,
      latencyMs: 0,
    }
    const testConnection = vi.fn(async () => outcome)
    renderPage([server()], baseHost({ testConnection }))

    const detail = await openDetail(user, /^本地文件/)
    await user.click(within(detail).getByRole('button', { name: /测试连接/ }))

    const probe = await within(detail).findByRole('region', { name: '连接测试' })
    await within(probe).findByText(/连接超时/)
    expect(within(probe).getAllByText(/E_MCP_TIMEOUT/).length).toBeGreaterThan(0)
    expect(within(probe).getByRole('button', { name: /^重\s*试$/ })).toBeInTheDocument()
    const statusRegion = within(detail).getByRole('region', { name: '连接状态' })
    expect(within(statusRegion).getAllByText('失败').length).toBeGreaterThan(0)
    expect(within(statusRegion).getAllByText(/E_MCP_TIMEOUT/).length).toBeGreaterThan(0)
  })

  it('disables a server through the toggle command in its own scope', async () => {
    const user = userEvent.setup()
    const host = renderPage([server()])
    const detail = await openDetail(user, /^本地文件/)

    await user.click(within(detail).getByRole('switch', { name: '停用服务器' }))
    await waitFor(() =>
      expect(commands(host)).toContainEqual({
        type: 'mcp.toggle',
        scope: { kind: 'global' },
        name: 'local',
      }),
    )
  })

  it('confirms deletion of an inherited record and writes to its origin scope', async () => {
    const user = userEvent.setup()
    const inherited = server({ name: 'shared', label: '共享服务' })
    const host = renderPage([inherited], baseHost(), { kind: 'workspace', id: 'w1' })

    const detail = await openDetail(user, /^共享服务/)
    await user.click(within(detail).getByRole('button', { name: '删除服务器' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getAllByText('删除 shared？').length).toBeGreaterThan(0)
    await user.click(within(dialog).getByRole('button', { name: /^删\s*除$/ }))

    await waitFor(() =>
      expect(commands(host)).toContainEqual({
        type: 'mcp.delete',
        scope: { kind: 'global' },
        name: 'shared',
      }),
    )
  })

  it('masks the raw server definition and never echoes secrets', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn(async (_text: string) => {})
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })
    renderPage([
      server({
        name: 'remote',
        label: '远程服务',
        transport: 'http',
        url: 'https://user:pass@mcp.example/mcp?token=secret&mode=fast',
        auth: 'bearer',
        envKeys: ['API_KEY'],
        headerKeys: ['Authorization'],
      }),
    ])

    // U1：列表与详情默认只显示脱敏地址，原始 URL 不进任何默认视图。
    expect(screen.queryByText(/pass@/)).not.toBeInTheDocument()
    expect(screen.queryByText(/token=secret/)).not.toBeInTheDocument()

    const detail = await openDetail(user, /^远程服务/)
    expect(within(detail).getByText(/token=\*\*\*/)).toBeInTheDocument()
    expect(detail.textContent).not.toContain('pass@')
    expect(detail.textContent).not.toContain('token=secret')
    await user.click(within(detail).getByRole('button', { name: '查看原文' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/"envKeys"/)).toBeInTheDocument()
    expect(within(dialog).getByText(/token=\*\*\*/)).toBeInTheDocument()
    expect(dialog.textContent).not.toContain('sk-live-secret')
    expect(dialog.textContent).not.toContain('top-secret')

    await user.click(within(dialog).getByRole('button', { name: '复制 JSON' }))
    await waitFor(() => expect(writeText).toHaveBeenCalled())
    expect(writeText.mock.calls[0][0]).toContain('"transport": "http"')
    expect(await screen.findByText('已复制服务器原文')).toBeInTheDocument()
    Reflect.deleteProperty(navigator, 'clipboard')
  })

  it('does not restore a stale probe after deleting the server', async () => {
    const user = userEvent.setup()
    const outcome: McpProbeOutcome = {
      status: 'connected',
      tools: [{ name: 'read_file', on: true, description: '读取文件' }],
      message: '探测成功',
      toast: '连接成功',
      toolCount: 1,
      latencyMs: 8,
    }
    const testConnection = vi.fn(async () => outcome)
    const snapshot = makeSnapshot([server()])
    const host = baseHost({ testConnection, snapshot: vi.fn(async () => snapshot) })
    renderPage([server()], host)

    const detail = await openDetail(user, /^本地文件/)
    await user.click(within(detail).getByRole('button', { name: /测试连接/ }))
    await within(detail).findByText('探测成功')

    await user.click(within(detail).getByRole('button', { name: '删除服务器' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /^删\s*除$/ }))
    await waitFor(() =>
      expect(commands(host)).toContainEqual({
        type: 'mcp.delete',
        scope: { kind: 'global' },
        name: 'local',
      }),
    )
    await waitFor(() => expect(screen.getByText('选择一台服务器')).toBeInTheDocument())

    // 测试替身的快照仍是删除前的数据；重新选中同一 serverKey 时，
    // delete 写入的 stale 标记必须让旧探测结果保持失效。
    await user.click(screen.getByRole('button', { name: /^本地文件/ }))
    const reopened = await screen.findByRole('region', { name: '服务器详情' })
    await waitFor(() => expect(within(reopened).getAllByText('未探测').length).toBeGreaterThan(0))
    expect(within(reopened).queryByText('可用')).not.toBeInTheDocument()
    expect(within(reopened).queryByRole('region', { name: '连接测试' })).not.toBeInTheDocument()
  })

  it('never renders plaintext from a malformed URL in the list, detail or raw view', async () => {
    const user = userEvent.setup()
    renderPage([
      server({
        name: 'broken',
        label: '畸形地址',
        transport: 'http',
        url: 'https://user:pass@?token=secret',
      }),
    ])

    expect(screen.queryByText(/pass@/)).not.toBeInTheDocument()
    expect(screen.queryByText(/token=secret/)).not.toBeInTheDocument()
    expect(screen.getAllByText('地址格式错误（已隐藏）').length).toBeGreaterThan(0)

    const detail = await openDetail(user, /^畸形地址/)
    expect(detail.textContent).not.toContain('pass@')
    expect(detail.textContent).not.toContain('token=secret')

    await user.click(within(detail).getByRole('button', { name: '查看原文' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getAllByText(/地址格式错误/).length).toBeGreaterThan(0)
    expect(dialog.textContent).not.toContain('pass@')
    expect(dialog.textContent).not.toContain('token=secret')
  })

  it('opens a group that references the server', async () => {
    const user = userEvent.setup()
    const group: GroupRecord = {
      id: 'g1',
      name: 'files',
      scope: { kind: 'global' },
      enabled: true,
      items: [{ kind: 'mcp', name: 'local' }],
    }
    renderPage([server()], baseHost(), { kind: 'global' }, [group])

    const detail = await openDetail(user, /^本地文件/)
    await user.click(within(detail).getByRole('button', { name: 'files' }))

    await waitFor(() => expect(screen.getByTestId('probe').textContent).toBe('manage|mcp:local'))
  })

  it('saves tool selection through mcp.tools in the record scope', async () => {
    const user = userEvent.setup()
    const host = renderPage([server({ tools: [{ name: 'read_file', on: false }] })])

    const detail = await openDetail(user, /^本地文件/)
    await user.click(within(detail).getByRole('checkbox', { name: 'read_file' }))
    await user.click(within(detail).getByRole('button', { name: '保存工具选择' }))

    await waitFor(() =>
      expect(commands(host)).toContainEqual({
        type: 'mcp.tools',
        scope: { kind: 'global' },
        name: 'local',
        tools: [{ name: 'read_file', on: true }],
      }),
    )
  })

  it('creates a server through the form', async () => {
    const user = userEvent.setup()
    const host = renderPage([])

    await user.click(screen.getByRole('button', { name: /新建服务器/ }))
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByPlaceholderText('例如 context7'), 'docs')
    await user.type(within(dialog).getByPlaceholderText('npx'), 'npx mcp-server')
    await user.click(within(dialog).getByRole('button', { name: /^保\s*存$/ }))

    await waitFor(() => expect(host.send).toHaveBeenCalled())
    const save = commands(host).find((command) => command.type === 'mcp.save')
    expect(save).toMatchObject({ type: 'mcp.save', scope: { kind: 'global' } })
    expect(save.server.name).toBe('docs')
  })

  it('shows the loading state while the page snapshot is loading', () => {
    renderPage([server()], baseHost(), undefined, undefined, (state) => ({
      ...state,
      session: {
        ...state.session,
        bootstrap: { ...state.session.bootstrap, status: 'loading' },
      },
    }))

    expect(screen.queryByRole('button', { name: /^本地文件/ })).not.toBeInTheDocument()
    expect(screen.queryByText('没有匹配的服务器')).not.toBeInTheDocument()
    expect(document.querySelector('.csmm-skeleton')).toBeTruthy()
  })

  it('shows a list error and retries through the host', async () => {
    const user = userEvent.setup()
    const host = baseHost()
    renderPage([server()], host, undefined, undefined, (state) => ({
      ...state,
      session: {
        ...state.session,
        bootstrap: { ...state.session.bootstrap, status: 'error', error: '加载失败' },
      },
    }))

    expect(screen.getByText('加载失败')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^重\s*试$/ }))
    await waitFor(() => expect(host.load).toHaveBeenCalledTimes(1))
  })

  it('shows an empty list when no server exists', () => {
    renderPage([])
    expect(screen.getByText('没有匹配的服务器')).toBeInTheDocument()
  })

  it('opens the detail in a drawer under narrow width', async () => {
    const user = userEvent.setup()
    const original = window.matchMedia
    window.matchMedia = ((query: string) => ({
      matches: query.includes('max-width: 1022px'),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })) as unknown as typeof window.matchMedia
    renderPage([server()])

    await user.click(screen.getByRole('button', { name: /^本地文件/ }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('连接状态')).toBeInTheDocument()
    window.matchMedia = original
  })

  it('shows discovered DSH host MCP servers as read-only status chips', () => {
    const initial = createAppStateFromSnapshot(
      createSnapshot({
        revision: 9,
        bootstrap: {
          dshMcpServers: [
            { name: 'cocos', configured: true, state: 'connected' },
            { name: 'legacy', configured: false, state: 'failed', error: 'boom' },
            { name: 'panel-cocos', configured: true, state: 'disabled', source: 'plugin' },
          ],
        },
      }),
    )
    render(
      <AppProviders host={baseHost()} initialState={initial}>
        <McpPage />
      </AppProviders>,
    )

    const section = screen.getByRole('region', { name: 'DSH 宿主 MCP 服务器' })
    expect(within(section).getByText('cocos')).toBeInTheDocument()
    expect(within(section).getByText('已连接')).toBeInTheDocument()
    expect(within(section).getByText('legacy')).toBeInTheDocument()
    expect(within(section).getByText('已移除')).toBeInTheDocument()
    expect(within(section).getByText('失败')).toBeInTheDocument()
    expect(within(section).getByText('panel-cocos')).toBeInTheDocument()
    expect(within(section).getByText('插件')).toBeInTheDocument()
    expect(within(section).getByText('已停用')).toBeInTheDocument()
  })

  it('states that no host MCP servers were discovered', () => {
    renderPage([])
    const section = screen.getByRole('region', { name: 'DSH 宿主 MCP 服务器' })
    expect(within(section).getByText('未发现已配置或注册的 MCP 服务器。')).toBeInTheDocument()
  })
})
