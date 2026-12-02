import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { AppProviders } from '../../../../src/UI-next/app/AppProviders'
import { createAppStateFromSnapshot } from '../../../../src/UI-next/app/state/reducer'
import type { PanelHost } from '../../../../src/UI-next/data/host'
import { McpPage } from '../../../../src/UI-next/features/mcp/McpPage'
import type { McpServerRecord, Scope, Snapshot } from '../../../../src/shared/types'
import { createFakePanelHost } from '../../fixtures/host'
import { createBootstrap, createSnapshot } from '../../fixtures/snapshot'

function server(patch: Partial<McpServerRecord> = {}): McpServerRecord {
  return {
    name: 'local',
    label: '本地文件',
    scope: 'global',
    status: 'connected',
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

function snapshot(servers: McpServerRecord[]): Snapshot {
  return createSnapshot({ revision: 7, bootstrap: { servers } })
}

function renderPage(
  servers: McpServerRecord[],
  host: PanelHost = createFakePanelHost(),
  scope: Scope = { kind: 'global' },
) {
  render(
    <AppProviders host={host} initialState={createAppStateFromSnapshot(snapshot(servers), scope)}>
      <McpPage />
    </AppProviders>,
  )
  return host
}

describe('McpPage', { timeout: 15000 }, () => {
  it('lists servers, filters them and opens the detail pane', async () => {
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

    await user.click(screen.getByRole('button', { name: /^远程服务/ }))
    const detail = screen.getByRole('region', { name: '服务器详情' })
    expect(within(detail).getByText('远程服务')).toBeInTheDocument()
    expect(within(detail).getByText('https://mcp.example')).toBeInTheDocument()
    expect(within(detail).getByRole('button', { name: '选择工具' })).toBeInTheDocument()
  })

  it('edits an existing server through the modal and saves the command', async () => {
    const user = userEvent.setup()
    const host = renderPage([server()])
    const send = host.send as ReturnType<typeof vi.fn>

    await user.click(screen.getByRole('button', { name: /^本地文件/ }))
    const detail = screen.getByRole('region', { name: '服务器详情' })
    await user.click(within(detail).getByRole('button', { name: '编辑服务器' }))

    const dialog = await screen.findByRole('dialog')
    const name = within(dialog).getByPlaceholderText('例如 context7')
    expect(name).toBeDisabled()
    expect(name).toHaveValue('local')

    await user.click(within(dialog).getByRole('button', { name: /^保\s*存$/ }))
    await waitFor(() => expect(send).toHaveBeenCalled())
    expect(send.mock.calls[0][0]).toMatchObject({
      type: 'mcp.save',
      scope: { kind: 'global' },
      server: { name: 'local', command: 'npx', args: ['server'] },
    })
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

  it('tests a connection and reports the result in the detail pane', async () => {
    const user = userEvent.setup()
    const testConnection = vi.fn(async (_server: McpServerRecord) => ({
      status: 'connected' as const,
      tools: [{ name: 'read_file', on: true }],
      message: '握手成功',
      toast: '连接成功',
    }))
    renderPage([server()], createFakePanelHost({ testConnection }))

    await user.click(screen.getByRole('button', { name: /^本地文件/ }))
    const detail = screen.getByRole('region', { name: '服务器详情' })
    await user.click(within(detail).getByRole('button', { name: /测试连接/ }))

    await waitFor(() => expect(testConnection).toHaveBeenCalledTimes(1))
    expect(testConnection.mock.calls[0][0]).toMatchObject({ name: 'local' })
    expect((await screen.findAllByText('连接成功')).length).toBeGreaterThan(0)
    expect(await screen.findByText('握手成功')).toBeInTheDocument()
  })

  it('asks before disabling an inherited global server', async () => {
    const user = userEvent.setup()
    const inherited = server({ name: 'shared', label: '全局搜索', scope: 'global' })
    const host = renderPage([inherited], createFakePanelHost(), { kind: 'workspace', id: 'w1' })
    const send = host.send as ReturnType<typeof vi.fn>

    await user.click(screen.getByRole('button', { name: /^全局搜索/ }))
    const detail = screen.getByRole('region', { name: '服务器详情' })
    expect(within(detail).getByText('这是从全局继承的服务器')).toBeInTheDocument()
    await user.click(within(detail).getByRole('button', { name: '删除服务器' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getAllByText(/停用 shared？/).length).toBeGreaterThan(0)
    await user.click(within(dialog).getByRole('button', { name: /^停\s*用$/ }))
    await waitFor(() => expect(send).toHaveBeenCalled())
    expect(send.mock.calls[0][0]).toEqual({
      type: 'mcp.delete',
      scope: { kind: 'workspace', id: 'w1' },
      name: 'shared',
    })
  })

  it('uses a panel drawer for detail at narrow width', async () => {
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
      renderPage([server()])
      await user.click(screen.getByRole('button', { name: /^本地文件/ }))
      const dialog = await screen.findByRole('dialog')
      expect(within(dialog).getByRole('heading', { name: '本地文件' })).toBeInTheDocument()
      expect(within(dialog).getByRole('button', { name: '选择工具' })).toBeInTheDocument()
    } finally {
      window.matchMedia = original
    }
  })

  it('saves tool selection from the picker', async () => {
    const user = userEvent.setup()
    const host = renderPage([server()])
    const send = host.send as ReturnType<typeof vi.fn>

    await user.click(screen.getByRole('button', { name: /^本地文件/ }))
    const detail = screen.getByRole('region', { name: '服务器详情' })
    await user.click(within(detail).getByRole('button', { name: '选择工具' }))

    const dialog = await screen.findByRole('dialog')
    const read = within(dialog).getByRole('checkbox', { name: 'read_file' })
    expect(read).toBeChecked()
    await user.click(read)
    expect(screen.getByText('工具选择尚未保存；保存后立即写入当前作用域。')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: /^保\s*存$/ }))

    await waitFor(() => expect(send).toHaveBeenCalled())
    expect(send.mock.calls[0][0]).toMatchObject({
      type: 'mcp.tools',
      name: 'local',
      tools: [
        { name: 'read_file', on: false },
        { name: 'write_file', on: false },
      ],
    })
  })

  it('creates a server through the new-server modal', async () => {
    const user = userEvent.setup()
    const host = renderPage([])
    const send = host.send as ReturnType<typeof vi.fn>

    await user.click(screen.getByRole('button', { name: /新建服务器/ }))
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByPlaceholderText('例如 context7'), 'demo')
    await user.type(within(dialog).getByPlaceholderText('npx'), 'node')
    await user.click(within(dialog).getByRole('button', { name: /^保\s*存$/ }))

    await waitFor(() => expect(send).toHaveBeenCalled())
    expect(send.mock.calls[0][0]).toMatchObject({
      type: 'mcp.save',
      scope: { kind: 'global' },
      server: { name: 'demo', command: 'node', transport: 'stdio' },
    })
  })

  it('confirms and deletes a local server', async () => {
    const user = userEvent.setup()
    const host = renderPage([server()])
    const send = host.send as ReturnType<typeof vi.fn>

    await user.click(screen.getByRole('button', { name: /^本地文件/ }))
    const detail = screen.getByRole('region', { name: '服务器详情' })
    await user.click(within(detail).getByRole('button', { name: '删除服务器' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getAllByText(/删除 local？/).length).toBeGreaterThan(0)
    await user.click(within(dialog).getByRole('button', { name: /^删\s*除$/ }))

    await waitFor(() => expect(send).toHaveBeenCalled())
    expect(send.mock.calls[0][0]).toEqual({
      type: 'mcp.delete',
      scope: { kind: 'global' },
      name: 'local',
    })
  })

  it('keeps the server when deletion fails', async () => {
    const user = userEvent.setup()
    const host = renderPage(
      [server()],
      createFakePanelHost({ snapshot: async () => snapshot([server()]) }),
    )
    const send = host.send as ReturnType<typeof vi.fn>
    send.mockRejectedValue(new Error('删除失败：存储锁定'))

    await user.click(screen.getByRole('button', { name: /^本地文件/ }))
    const detail = screen.getByRole('region', { name: '服务器详情' })
    await user.click(within(detail).getByRole('button', { name: '删除服务器' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /^删\s*除$/ }))

    expect(await screen.findByText(/删除失败：存储锁定/)).toBeInTheDocument()
    expect(within(detail).getByText('本地文件')).toBeInTheDocument()
  })

  it('reports a failed connection and allows retry', async () => {
    const user = userEvent.setup()
    const testConnection = vi.fn(async (_server: McpServerRecord) => ({
      status: 'error' as const,
      tools: [],
      message: 'E_TIMEOUT 握手超时',
      toast: '连接失败',
    }))
    const host = renderPage([server({ tools: [] })], createFakePanelHost({ testConnection }))

    await user.click(screen.getByRole('button', { name: /^本地文件/ }))
    const detail = screen.getByRole('region', { name: '服务器详情' })
    await user.click(within(detail).getByRole('button', { name: /测试连接/ }))

    expect(await screen.findByText('E_TIMEOUT 握手超时')).toBeInTheDocument()
    expect(within(detail).getAllByText('连接失败').length).toBeGreaterThan(0)
    expect(host.send).not.toHaveBeenCalled()
    await user.click(within(detail).getByRole('button', { name: /重\s*试/ }))
    await waitFor(() => expect(testConnection).toHaveBeenCalledTimes(2))
  })

  it('toggles a server from the detail switch', async () => {
    const user = userEvent.setup()
    const host = renderPage([server({ enabled: true })])
    const send = host.send as ReturnType<typeof vi.fn>

    await user.click(screen.getByRole('button', { name: /^本地文件/ }))
    const detail = screen.getByRole('region', { name: '服务器详情' })
    await user.click(within(detail).getByRole('switch', { name: '停用服务器' }))

    await waitFor(() => expect(send).toHaveBeenCalled())
    expect(send.mock.calls[0][0]).toEqual({
      type: 'mcp.toggle',
      scope: { kind: 'global' },
      name: 'local',
    })
  })

  it('shows loading, then an error with retry, then recovers', async () => {
    const user = userEvent.setup()
    let attempt = 0
    let failFirst: (() => void) | undefined
    const load = vi.fn(async () => {
      attempt += 1
      if (attempt === 1) {
        await new Promise<void>((_resolve, reject) => {
          failFirst = () => reject(new Error('宿主不可达'))
        })
      }
      return createBootstrap()
    })
    const host = createFakePanelHost({
      load,
      snapshot: vi.fn(async () => snapshot([server()])),
    })
    renderPage([server()], host)

    await user.click(screen.getByRole('button', { name: /刷\s*新/ }))
    await waitFor(() =>
      expect(document.querySelector('.ant-skeleton, .csmm-skeleton')).not.toBeNull(),
    )
    failFirst?.()
    expect(await screen.findByText('宿主不可达')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /重\s*试/ }))
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2))
    expect(await screen.findByRole('button', { name: /^本地文件/ })).toBeInTheDocument()
  })
})
