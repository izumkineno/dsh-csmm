/** 独立预览入口。 */

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../styles/index.css'
import { NextApp } from '../app/NextApp'
import { PanelRoot } from '../app/PanelRoot'
import type { PanelBootState } from '../app/Bootstrap'
import { createPanelHost } from '../data/host'

const container = document.getElementById('root')
if (!container) throw new Error('#root is missing')

const root = createRoot(container)
const host = createPanelHost()

function render(boot: PanelBootState): void {
  root.render(
    <StrictMode>
      <PanelRoot boot={boot} host={host} onRetry={() => void bootPanel()}>
        <NextApp />
      </PanelRoot>
    </StrictMode>,
  )
}

async function bootPanel(): Promise<void> {
  render({ status: 'loading' })
  try {
    const snapshot = await host.snapshot({ kind: 'global' })
    render({ status: 'ready', snapshot })
  } catch (error) {
    render({ status: 'error', error })
  }
}

void bootPanel()
