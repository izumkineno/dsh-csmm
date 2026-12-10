import assert from 'node:assert/strict'
import { test } from 'node:test'
import { collectHostMcpServers, type LoaderEntryLike } from '../../src/host/hostMcp'

const MCP_CLIENT = '@deepseek-ai/dsh-mcp-client'

function mcpEntry(options: Partial<LoaderEntryLike['options']> = {}, extra: Partial<LoaderEntryLike> = {}): LoaderEntryLike {
  return { options: { id: 'entry-1', name: MCP_CLIENT, config: { serverName: 'plugin-one' }, ...options }, ...extra }
}

test('maps mcpManager rows and tolerates a throwing or malformed list', () => {
  assert.deepEqual(
    collectHostMcpServers(
      {
        list: () => [
          { name: 'managed', configured: true, status: { state: 'connected' } },
          { name: 'gone', configured: false, status: { state: 'failed', lastError: 'boom' } },
        ],
      },
      undefined,
    ),
    [
      { name: 'managed', configured: true, state: 'connected', source: 'manager' },
      { name: 'gone', configured: false, state: 'failed', source: 'manager', error: 'boom' },
    ],
  )
  assert.deepEqual(
    collectHostMcpServers({ list: () => { throw new Error('nope') } }, undefined),
    [],
  )
  assert.deepEqual(collectHostMcpServers(undefined, undefined), [])
})

test('discovers MCP client plugin entries from the loader tree', () => {
  const entries: LoaderEntryLike[] = [
    mcpEntry({ id: 'disabled-one', config: { serverName: 'off-server' } }, { disabled: true }),
    mcpEntry({ id: 'loaded-one', config: { serverName: 'live-server' } }, { fiber: {} }),
    mcpEntry({ id: 'waiting-one', config: { serverName: 'idle-server' } }),
    mcpEntry({ id: 'fallback-id', config: {} }),
    { options: { id: 'other', name: '@deepseek-ai/something-else', config: {} } },
  ]
  const rows = collectHostMcpServers(undefined, { entries: () => entries })
  assert.deepEqual(
    rows.map((row) => [row.name, row.state, row.source]),
    [
      ['off-server', 'disabled', 'plugin'],
      ['live-server', 'loaded', 'plugin'],
      ['idle-server', 'configured', 'plugin'],
      // 缺 serverName 时回落到条目 id，避免整条服务器消失。
      ['fallback-id', 'configured', 'plugin'],
    ],
  )
})

test('merges both sources by name and keeps the mcpManager row on a collision', () => {
  const rows = collectHostMcpServers(
    { list: () => [{ name: 'shared', configured: true, status: { state: 'connected' } }] },
    {
      entries: () => [
        mcpEntry({ id: 'dup', config: { serverName: 'shared' } }, { disabled: true }),
        mcpEntry({ id: 'dup2', config: { serverName: 'extra' } }, { disabled: true }),
      ],
    },
  )
  assert.deepEqual(
    rows.map((row) => [row.name, row.state]),
    [
      ['shared', 'connected'],
      ['extra', 'disabled'],
    ],
  )
})

test('a loader entry whose disabled getter throws falls back to the raw option', () => {
  const throwing = mcpEntry({ id: 'throws', config: { serverName: 'raw-disabled' }, disabled: true })
  Object.defineProperty(throwing, 'disabled', {
    get() {
      throw new Error('evaluate failed')
    },
  })
  assert.deepEqual(
    collectHostMcpServers(undefined, { entries: () => [throwing] }).map((row) => row.state),
    ['disabled'],
  )
})
