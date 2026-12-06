import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { AppProviders } from '../../../../src/UI/app/AppProviders'
import { useDispatch } from '../../../../src/UI/app/state/DispatchContext'
import { createAppStateFromSnapshot } from '../../../../src/UI/app/state/reducer'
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
import { createSnapshot } from '../../fixtures/snapshot'

function server(patch: Partial<McpServerRecord> = {}): McpServerRecord {
  return {
    name: 'shared',
    label: '共享服务',
    scope: 'global',
    transport: 'stdio',
    tokens: 0,
    auth: 'none',
    tools: [],
    instructions: '',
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
    health: 'ready',
    toolCount: 2,
    ...patch,
  }
}

function makeSnapshot(servers: McpServerRecord[], groups: GroupRecord[] = []): Snapshot {
  return createSnapshot({
    revision: 7,
    bootstrap: { servers, groups, mcpServers: servers.map((item) => entryOf(item)) },
  })
}

function identityHost(snapshot: Snapshot): PanelHost {
  return createFakePanelHost({
    snapshot: vi.fn(async () => snapshot),
  })
}

function renderPage(
  servers: McpServerRecord[],
  host: PanelHost,
  scope: Scope = { kind: 'global' },
  groups: GroupRecord[] = [],
) {
  render(
    <AppProviders
      host={host}
      initialState={createAppStateFromSnapshot(makeSnapshot(servers, groups), scope)}
    >
      <McpPage />
      <ScopeSwitch />
      <ToastProbe />
    </AppProviders>,
  )
}

function ScopeSwitch() {
  const dispatch = useDispatch()
  return (
    <button
      type="button"
      onClick={() => dispatch({ type: 'scope/changed', scope: { kind: 'workspace', id: 'w1' } })}
    >
      切换工作区
    </button>
  )
}

function ToastProbe() {
  return <output data-testid="toast-probe" />
}

async function openDetail(user: ReturnType<typeof userEvent.setup>, label: RegExp) {
  await user.click(screen.getByRole('button', { name: label }))
  return screen.getByRole('region', { name: '服务器详情' })
}

function commands(host: PanelHost) {
  return (host.send as ReturnType<typeof vi.fn>).mock.calls.map((call) => call[0])
}

describe('McpPage identity', { timeout: 60000 }, () => {
  it('renders global and workspace servers with the same name as two keyed rows', async () => {
    const user = userEvent.setup()
    const globalOne = server({ name: 'shared', label: '全局共享' })
    const workspaceOne = server({
      name: 'shared',
      label: '本层共享',
      scope: 'workspace',
      wsId: 'w1',
    })
    renderPage([globalOne, workspaceOne], identityHost(makeSnapshot([globalOne, workspaceOne])), {
      kind: 'workspace',
      id: 'w1',
    })

    expect(screen.getByRole('button', { name: /^全局共享/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^本层共享/ })).toBeInTheDocument()

    const globalDetail = await openDetail(user, /^全局共享/)
    expect(within(globalDetail).getByText('global:shared')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^本层共享/ }))
    const workspaceDetail = screen.getByRole('region', { name: '服务器详情' })
    expect(within(workspaceDetail).getByText('workspace:w1:shared')).toBeInTheDocument()
    expect(within(globalDetail).queryByText('详情')).toBeNull()
  })

  it('saves edits into the selected record origin scope only', async () => {
    const user = userEvent.setup()
    const globalOne = server({ name: 'shared', label: '全局共享' })
    const workspaceOne = server({
      name: 'shared',
      label: '本层共享',
      scope: 'workspace',
      wsId: 'w1',
    })
    const servers = [globalOne, workspaceOne]
    const host = identityHost(makeSnapshot(servers))
    renderPage(servers, host, { kind: 'workspace', id: 'w1' })

    let detail = await openDetail(user, /^本层共享/)
    await user.click(within(detail).getByRole('button', { name: '编辑服务器' }))
    let dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /^保\s*存$/ }))
    await waitFor(() => expect(host.send).toHaveBeenCalled())
    const save = commands(host).find((command) => command.type === 'mcp.save')
    expect(save.scope).toEqual({ kind: 'workspace', id: 'w1' })
    expect(save.server).toMatchObject({ name: 'shared', scope: 'workspace', wsId: 'w1' })

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    detail = screen.getByRole('region', { name: '服务器详情' })
    await user.click(within(detail).getByRole('button', { name: '编辑服务器' }))
    dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /^取\s*消$/ }))

    detail = await openDetail(user, /^全局共享/)
    await user.click(within(detail).getByRole('button', { name: '编辑服务器' }))
    dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /^保\s*存$/ }))
    await waitFor(() =>
      expect(commands(host).filter((command) => command.type === 'mcp.save')).toHaveLength(2),
    )
    const saves = commands(host).filter((command) => command.type === 'mcp.save')
    expect(saves[1].scope).toEqual({ kind: 'global' })
    expect(saves[1].server).toMatchObject({ name: 'shared', scope: 'global' })
    expect(saves[1].server.wsId).toBeUndefined()
  })

  it('attributes config groups by the effective record, not the bare name', async () => {
    const user = userEvent.setup()
    const globalOne = server({ name: 'shared', label: '全局共享' })
    const workspaceOne = server({
      name: 'shared',
      label: '本层共享',
      scope: 'workspace',
      wsId: 'w1',
    })
    const groups: GroupRecord[] = [
      {
        id: 'g1',
        name: '本层组',
        scope: { kind: 'workspace', id: 'w1' },
        enabled: true,
        items: [{ kind: 'mcp', name: 'shared' }],
      },
    ]
    const servers = [globalOne, workspaceOne]
    renderPage(
      servers,
      createFakePanelHost({ snapshot: vi.fn(async () => makeSnapshot(servers, groups)) }),
      { kind: 'workspace', id: 'w1' },
      groups,
    )

    let detail = await openDetail(user, /^本层共享/)
    expect(within(detail).getByRole('button', { name: '本层组' })).toBeInTheDocument()

    detail = await openDetail(user, /^全局共享/)
    expect(within(detail).getByText('未列入配置集')).toBeInTheDocument()
  })

  it('drops a late connection test after the scope switched', async () => {
    const user = userEvent.setup()
    let resolveTest: ((outcome: McpProbeOutcome) => void) | undefined
    const testConnection = vi.fn(
      () =>
        new Promise<McpProbeOutcome>((resolve) => {
          resolveTest = resolve
        }),
    )
    const host = createFakePanelHost({
      testConnection,
      snapshot: vi.fn(async () => makeSnapshot([server()])),
    })
    renderPage([server()], host)

    const detail = await openDetail(user, /^共享服务/)
    await user.click(within(detail).getByRole('button', { name: /测试连接/ }))
    await waitFor(() => expect(testConnection).toHaveBeenCalledTimes(1))

    await user.click(screen.getByRole('button', { name: '切换工作区' }))
    await waitFor(() => expect(screen.getByText('选择一台服务器')).toBeInTheDocument())

    await act(async () => {
      resolveTest?.({
        status: 'connected',
        tools: [],
        message: '连接成功',
        toast: '连接成功',
        toolCount: 0,
        latencyMs: 1,
      })
    })

    expect(screen.queryByText('探测成功')).toBeNull()
    expect(screen.queryByText('连接成功')).toBeNull()
    expect(screen.queryByRole('region', { name: '连接测试' })).toBeNull()
  })

  it('edits an inherited global record in the global scope, not the workspace', async () => {
    const user = userEvent.setup()
    const globalOne = server({ name: 'shared', label: '全局共享' })
    const host = identityHost(makeSnapshot([globalOne]))
    renderPage([globalOne], host, { kind: 'workspace', id: 'w1' })

    const detail = await openDetail(user, /^全局共享/)
    expect(within(detail).getByText('这是从全局继承的服务器')).toBeInTheDocument()
    await user.click(within(detail).getByRole('button', { name: '编辑服务器' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /^保\s*存$/ }))

    await waitFor(() => expect(host.send).toHaveBeenCalled())
    const save = commands(host).find((command) => command.type === 'mcp.save')
    expect(save.scope).toEqual({ kind: 'global' })
    expect(save.server.scope).toBe('global')
    expect(save.server.wsId).toBeUndefined()
  })

  it('copies an inherited record into the current workspace on explicit request', async () => {
    const user = userEvent.setup()
    const globalOne = server({ name: 'shared', label: '全局共享' })
    const host = identityHost(makeSnapshot([globalOne]))
    renderPage([globalOne], host, { kind: 'workspace', id: 'w1' })

    const detail = await openDetail(user, /^全局共享/)
    await user.click(within(detail).getByRole('button', { name: '复制到工作区' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /^保\s*存$/ }))

    await waitFor(() => expect(host.send).toHaveBeenCalled())
    const save = commands(host).find((command) => command.type === 'mcp.save')
    expect(save.scope).toEqual({ kind: 'workspace', id: 'w1' })
    expect(save.server).toMatchObject({ name: 'shared', scope: 'workspace', wsId: 'w1' })
  })
})
