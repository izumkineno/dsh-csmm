import { StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { CommandQueueProvider } from '../app/CommandQueueProvider'
import { AppStateProvider } from '../app/state/AppStateProvider'
import { createAppStateFromSnapshot } from '../app/state/reducer'
import { NextApp } from '../app/NextApp'
import { createPanelHost } from '../data/host'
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
  render(<BootScreen status="loading" />)
  try {
    const snapshot = await host.snapshot({ kind: 'global' })
    render(
      <AppStateProvider initialState={createAppStateFromSnapshot(snapshot)}>
        <CommandQueueProvider host={host}>
          <NextApp />
        </CommandQueueProvider>
      </AppStateProvider>,
    )
  } catch (error) {
    render(
      <BootScreen status="error" message={formatHostError(error)} onRetry={() => void boot()} />,
    )
  }
}

void boot()
