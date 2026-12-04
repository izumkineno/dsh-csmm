import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { AppProviders } from '../../../../src/UI-next/app/AppProviders'
import { createAppStateFromSnapshot } from '../../../../src/UI-next/app/state/reducer'
import type { PanelHost } from '../../../../src/UI-next/data/host'
import { SkillBackups } from '../../../../src/UI-next/features/skills/SkillBackups'
import type {
  DshSkillDetail,
  Scope,
  SkillSourceBackup,
  SkillSourceBackupsResult,
} from '../../../../src/shared/types'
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

function backup(
  file = 'SKILL.20261203-120000.md',
  patch: Partial<SkillSourceBackup> = {},
): SkillSourceBackup {
  return {
    file,
    bytes: 1024,
    modifiedAt: '2026-12-03T04:00:00.000Z',
    contentSha256Prefix: 'abcd1234',
    ...patch,
  }
}

function emptyResult(): SkillSourceBackupsResult {
  return { backups: [], errors: [] }
}

function results(backups: SkillSourceBackup[], errors: string[] = []): SkillSourceBackupsResult {
  return { backups, errors }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function renderBackups(
  options: {
    detail?: Partial<DshSkillDetail>
    scope?: Scope
    workspaceTrusted?: boolean
    hostPatch?: Partial<PanelHost>
    onRestored?: (detail: DshSkillDetail) => void
  } = {},
) {
  const host = createFakePanelHost({
    listDshSkillBackups: vi.fn(async (_name: string, _scope: Scope) => emptyResult()),
    ...options.hostPatch,
  })
  const activeScope = options.scope ?? scope
  const view = render(
    <AppProviders
      host={host}
      initialState={createAppStateFromSnapshot(createSnapshot(), activeScope)}
    >
      <SkillBackups
        detail={detail(options.detail)}
        scope={activeScope}
        workspaceTrusted={options.workspaceTrusted}
        onRestored={options.onRestored}
      />
    </AppProviders>,
  )
  return { host, view }
}

describe('SkillBackups', () => {
  it('loads the backup list with time, bytes, SHA prefix and restore action', async () => {
    const { host } = renderBackups({
      hostPatch: {
        listDshSkillBackups: vi.fn(async () => results([backup()])),
      },
    })

    expect(await screen.findByRole('button', { name: /恢\s?复/ })).toBeEnabled()
    expect(document.querySelector('tr[data-row-key="SKILL.20261203-120000.md"]')).not.toBeNull()
    expect(screen.getByText('1024 B')).toBeInTheDocument()
    expect(screen.getByText('abcd1234…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /恢\s?复/ })).toBeEnabled()
    expect(host.listDshSkillBackups).toHaveBeenCalledWith('dsh-one', scope)
  })

  it('shows a loading state before the list arrives', () => {
    const pending = deferred<SkillSourceBackupsResult>()
    renderBackups({
      hostPatch: { listDshSkillBackups: vi.fn(() => pending.promise) },
    })

    expect(screen.getByText('正在读取历史版本…')).toBeInTheDocument()
  })

  it('shows the empty state', async () => {
    renderBackups({
      hostPatch: { listDshSkillBackups: vi.fn(async () => emptyResult()) },
    })

    expect(
      await screen.findByText('还没有历史版本；保存源文件后旧版本会出现在这里。'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /恢\s?复/ })).not.toBeInTheDocument()
  })

  it('shows a readable error and retries the list', async () => {
    const list = vi
      .fn<PanelHost['listDshSkillBackups']>()
      .mockRejectedValueOnce(new Error('E_NOT_FOUND'))
      .mockResolvedValueOnce(results([backup('newer.md')]))
    renderBackups({ hostPatch: { listDshSkillBackups: list } })

    expect(await screen.findByText(/读取历史版本失败：目标不存在请刷新/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /重\s?试/ }))
    await waitFor(() =>
      expect(document.querySelector('tr[data-row-key="newer.md"]')).not.toBeNull(),
    )
    expect(list).toHaveBeenCalledTimes(2)
  })

  it('does not restore when the confirmation is cancelled', async () => {
    const restore = vi.fn()
    renderBackups({
      hostPatch: {
        listDshSkillBackups: vi.fn(async () => results([backup()])),
        restoreDshSkillBackup: restore,
      },
    })

    await userEvent.click(await screen.findByRole('button', { name: /恢\s?复/ }))
    const dialog = await screen.findByRole('dialog')
    expect(
      within(dialog).getByText(/将用历史版本 SKILL\.20261203-120000\.md 覆盖当前源文件/),
    ).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: /取\s?消/ }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(restore).not.toHaveBeenCalled()
  })

  it('restores with the current SHA, reports the new detail and refreshes the list', async () => {
    const onRestored = vi.fn()
    const list = vi
      .fn<PanelHost['listDshSkillBackups']>()
      .mockResolvedValueOnce(results([backup()]))
      .mockResolvedValueOnce(results([backup('after.md')]))
    const restore = vi.fn(async () => ({
      path: '/ws/.dsh/skills/dsh-one/SKILL.md',
      sha256: SHA_B,
      text: '恢复后的正文',
    }))
    renderBackups({
      onRestored,
      hostPatch: { listDshSkillBackups: list, restoreDshSkillBackup: restore },
    })

    await userEvent.click(await screen.findByRole('button', { name: /恢\s?复/ }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: '确认恢复' }))

    await waitFor(() => expect(onRestored).toHaveBeenCalledTimes(1))
    expect(restore).toHaveBeenCalledWith('dsh-one', 'SKILL.20261203-120000.md', SHA_A, scope)
    expect(onRestored.mock.calls[0][0]).toMatchObject({
      raw: '恢复后的正文',
      sha256: SHA_B,
      path: '/ws/.dsh/skills/dsh-one/SKILL.md',
    })
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2))
    await waitFor(() =>
      expect(document.querySelector('tr[data-row-key="after.md"]')).not.toBeNull(),
    )
  })

  it('keeps the editor detail and shows the restore error when the restore fails', async () => {
    const onRestored = vi.fn()
    const restore = vi.fn(async () => {
      throw new Error('E_SKILL_CONFLICT')
    })
    renderBackups({
      onRestored,
      hostPatch: {
        listDshSkillBackups: vi.fn(async () => results([backup()])),
        restoreDshSkillBackup: restore,
      },
    })

    await userEvent.click(await screen.findByRole('button', { name: /恢\s?复/ }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: '确认恢复' }))

    const region = screen.getByRole('region', { name: '历史版本' })
    expect(
      await within(region).findByText(
        '恢复历史版本失败：源文件已在磁盘上变化请重新载入（E_SKILL_CONFLICT）',
      ),
    ).toBeInTheDocument()
    expect(onRestored).not.toHaveBeenCalled()
    expect(within(region).getByRole('button', { name: /恢\s?复/ })).toBeEnabled()
  })

  it('does not request backups for global scope or a read-only source', async () => {
    const globalHost = createFakePanelHost({ listDshSkillBackups: vi.fn() })
    const globalView = render(
      <AppProviders
        host={globalHost}
        initialState={createAppStateFromSnapshot(createSnapshot(), { kind: 'global' })}
      >
        <SkillBackups detail={detail()} scope={{ kind: 'global' }} />
      </AppProviders>,
    )
    expect(
      await screen.findByText('历史版本只在工作区技能上可用；切换到目标工作区作用域后查看。'),
    ).toBeInTheDocument()
    expect(globalHost.listDshSkillBackups).not.toHaveBeenCalled()
    globalView.unmount()

    const readOnlyHost = createFakePanelHost({ listDshSkillBackups: vi.fn() })
    render(
      <AppProviders
        host={readOnlyHost}
        initialState={createAppStateFromSnapshot(createSnapshot(), scope)}
      >
        <SkillBackups
          detail={detail({ source: 'project-agents', path: '/ws/.agents/skills/dsh-one/SKILL.md' })}
          scope={scope}
        />
      </AppProviders>,
    )
    expect(
      await screen.findByText(
        '该来源没有可恢复的历史版本；只有工作区 project .dsh 技能源文件会在保存时写入备份。',
      ),
    ).toBeInTheDocument()
    expect(readOnlyHost.listDshSkillBackups).not.toHaveBeenCalled()
  })

  it('discards a stale list response after the skill switches', async () => {
    const old = deferred<SkillSourceBackupsResult>()
    const list = vi.fn((name: string) =>
      name === 'dsh-one' ? old.promise : Promise.resolve(results([backup('new-skill.md')])),
    )
    const host = createFakePanelHost({ listDshSkillBackups: list })
    const state = createAppStateFromSnapshot(createSnapshot(), scope)
    const view = render(
      <AppProviders host={host} initialState={state}>
        <SkillBackups detail={detail()} scope={scope} />
      </AppProviders>,
    )
    await waitFor(() => expect(list).toHaveBeenCalledWith('dsh-one', scope))

    view.rerender(
      <AppProviders host={host} initialState={state}>
        <SkillBackups detail={detail({ name: 'dsh-two' })} scope={scope} />
      </AppProviders>,
    )
    await waitFor(() =>
      expect(document.querySelector('tr[data-row-key="new-skill.md"]')).not.toBeNull(),
    )

    await act(async () => {
      old.resolve(results([backup('old-skill.md')]))
      await Promise.resolve()
    })
    expect(document.querySelector('tr[data-row-key="old-skill.md"]')).toBeNull()
  })

  it('does not apply a restore result after the skill switches', async () => {
    const restoreDeferred = deferred<{
      path: string
      sha256: string
      text: string
    }>()
    const onRestored = vi.fn()
    const list = vi.fn(async (name: string) =>
      name === 'dsh-one' ? results([backup()]) : results([backup('new-skill.md')]),
    )
    const host = createFakePanelHost({
      listDshSkillBackups: list,
      restoreDshSkillBackup: vi.fn(() => restoreDeferred.promise),
    })
    const state = createAppStateFromSnapshot(createSnapshot(), scope)
    const view = render(
      <AppProviders host={host} initialState={state}>
        <SkillBackups detail={detail()} scope={scope} onRestored={onRestored} />
      </AppProviders>,
    )

    await userEvent.click(await screen.findByRole('button', { name: /恢\s?复/ }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: '确认恢复' }))
    await waitFor(() => expect(host.restoreDshSkillBackup).toHaveBeenCalledTimes(1))

    view.rerender(
      <AppProviders host={host} initialState={state}>
        <SkillBackups detail={detail({ name: 'dsh-two' })} scope={scope} onRestored={onRestored} />
      </AppProviders>,
    )
    await act(async () => {
      restoreDeferred.resolve({ path: '/ws/new', sha256: SHA_B, text: '迟到正文' })
      await Promise.resolve()
    })
    expect(onRestored).not.toHaveBeenCalled()
    expect(screen.queryByText('迟到正文')).not.toBeInTheDocument()
  })
})
