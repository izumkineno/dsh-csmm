import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { AppProviders } from '../../../src/UI-next/app/AppProviders'
import { NextApp } from '../../../src/UI-next/app/NextApp'
import { createAppStateFromSnapshot } from '../../../src/UI-next/app/state/reducer'
import { createFakePanelHost } from '../fixtures/host'
import { createSnapshot } from '../fixtures/snapshot'

const snapshot = createSnapshot({ revision: 3 })

describe('NextApp', { timeout: 20000 }, () => {
  it('switches across all four real pages', async () => {
    const user = userEvent.setup()
    render(
      <AppProviders
        host={createFakePanelHost()}
        initialState={createAppStateFromSnapshot(snapshot)}
      >
        <NextApp />
      </AppProviders>,
    )
    expect(screen.getByRole('tab', { name: /提示词/ })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /MCP/ })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '提示词' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /新建自定义/ })).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: /技能/ }))
    expect(screen.getByRole('heading', { name: '技能' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /导入技能/ })).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: /MCP/ }))
    expect(screen.getByRole('heading', { name: 'MCP 服务器' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /新建服务器/ })).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: /配置集/ }))
    expect(screen.getByRole('heading', { name: '配置集' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /新配置集/ })).toBeInTheDocument()
  })
})
