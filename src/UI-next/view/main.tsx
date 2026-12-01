import { StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import '../styles/index.css'
import { AppProviders } from '../app/AppProviders'
import { createAppStateFromSnapshot } from '../app/state/reducer'
import { NextApp } from '../app/NextApp'
import { createPanelHost } from '../data/host'
import { ThemeBridge } from '../theme/ThemeBridge'
import { formatHostError } from '../../shared/lib/errors'
import { BootScreen } from './BootScreen'

const container = document.getElementById('root')
if (!container) throw new Error('#root is missing')

const root = createRoot(container)
const host = createPanelHost()

function render(node: ReactNode): void {
  root.render(<StrictMode>{node}</StrictMode>)
}

async function boot(): Promise<void> {
  render(
    <ThemeBridge>
      <BootScreen status="loading" />
    </ThemeBridge>,
  )
  try {
    const snapshot = await host.snapshot({ kind: 'global' })
    render(
      <AppProviders host={host} initialState={createAppStateFromSnapshot(snapshot)}>
        <NextApp />
      </AppProviders>,
    )
  } catch (error) {
    render(
      <ThemeBridge>
        <BootScreen status="error" message={formatHostError(error)} onRetry={() => void boot()} />
      </ThemeBridge>,
    )
  }
}

void boot()
