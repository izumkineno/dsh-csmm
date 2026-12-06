import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Button, Modal, Select, theme } from 'antd'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ThemeBridge, usePrefersDark } from '../../../src/UI/theme/ThemeBridge'

function TokenProbe() {
  const { token } = theme.useToken()
  return <span data-testid="bg">{token.colorBgLayout}</span>
}

function installMatchMedia(initial: boolean) {
  const listeners = new Set<() => void>()
  const state = { matches: initial }
  const media = {
    get matches() {
      return state.matches
    },
    media: '(prefers-color-scheme: dark)',
    onchange: null,
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
    addListener: (listener: () => void) => listeners.add(listener),
    removeListener: (listener: () => void) => listeners.delete(listener),
    dispatchEvent: () => true,
  } as unknown as MediaQueryList
  vi.spyOn(window, 'matchMedia').mockImplementation(() => media)
  return {
    set(next: boolean) {
      state.matches = next
      listeners.forEach((listener) => listener())
    },
  }
}

function DarkProbe() {
  const dark = usePrefersDark()
  return <span data-testid="dark">{dark ? 'dark' : 'light'}</span>
}

describe('ThemeBridge', () => {
  afterEach(() => {
    document.body.removeAttribute('data-ds-dark-theme')
    document.body.style.removeProperty('--dsw-alias-bg-base')
    vi.restoreAllMocks()
  })

  it('namespaces antd classes and mounts popups inside the panel root', async () => {
    const user = userEvent.setup()
    render(
      <ThemeBridge>
        <Button>保存</Button>
        <Select
          defaultValue="a"
          options={[
            { value: 'a', label: 'Alpha' },
            { value: 'b', label: 'Beta' },
          ]}
        />
      </ThemeBridge>,
    )
    const root = document.querySelector('.csmm-root')
    expect(root).not.toBeNull()
    expect(root).toHaveAttribute('data-theme', 'light')
    const button = document.querySelector('.csmm-btn')
    expect(button).not.toBeNull()
    expect(button?.textContent?.replace(/\s/g, '')).toBe('保存')
    await user.click(screen.getByRole('combobox'))
    const dropdown = await screen.findByText('Beta')
    const popup = dropdown.closest('.csmm-select-dropdown')
    expect(popup).not.toBeNull()
    expect(root!.contains(popup!)).toBe(true)
    expect(screen.getByRole('option', { name: 'Alpha' })).toBeInTheDocument()
  })

  it('forwards a page CSP nonce to antd style tags', () => {
    const script = document.createElement('script')
    script.setAttribute('nonce', 's8-nonce')
    document.head.appendChild(script)
    render(
      <ThemeBridge>
        <Button>保存</Button>
      </ThemeBridge>,
    )
    const styles = [...document.querySelectorAll<HTMLStyleElement>('style[nonce]')]
    expect(styles.some((style) => style.nonce === 's8-nonce')).toBe(true)
    script.remove()
  })

  it('uses Chinese locale for built-in labels', () => {
    render(
      <ThemeBridge>
        <Modal open title="编辑" onCancel={() => {}}>
          内容
        </Modal>
      </ThemeBridge>,
    )
    expect(screen.getByRole('button', { name: '关闭' })).toBeInTheDocument()
  })

  it('uses dark text on filled buttons in dark mode', () => {
    installMatchMedia(true)
    render(
      <ThemeBridge>
        <Button type="primary">主操作</Button>
        <Button type="primary" danger>
          危险
        </Button>
      </ThemeBridge>,
    )
    const [primary, danger] = [...document.querySelectorAll<HTMLButtonElement>('.csmm-btn')]
    const css = [...document.querySelectorAll('style')]
      .map((style) => style.textContent ?? '')
      .join('\n')
    expect(getComputedStyle(primary).color).toBe('var(--csmm-btn-text-color)')
    expect(getComputedStyle(danger).color).toBe('var(--csmm-btn-text-color)')
    const primaryVars = css.match(/--csmm-button-primary-color:\s*[^;]+/g) ?? []
    const dangerVars = css.match(/--csmm-button-danger-color:\s*[^;]+/g) ?? []
    expect(primaryVars.some((rule) => rule.includes('#151517'))).toBe(true)
    expect(dangerVars.some((rule) => rule.includes('#151517'))).toBe(true)
  })

  it('follows the DSH host theme before the OS preference', async () => {
    installMatchMedia(true)
    document.body.style.setProperty('--dsw-alias-bg-base', '#ffffff')
    render(
      <ThemeBridge>
        <DarkProbe />
        <TokenProbe />
      </ThemeBridge>,
    )
    expect(screen.getByTestId('dark')).toHaveTextContent('light')
    expect(screen.getByTestId('bg')).toHaveTextContent('#f5f6f8')
    act(() => document.body.setAttribute('data-ds-dark-theme', ''))
    await waitFor(() => expect(screen.getByTestId('dark')).toHaveTextContent('dark'))
    expect(screen.getByTestId('bg')).toHaveTextContent('#151517')
    act(() => document.body.removeAttribute('data-ds-dark-theme'))
    await waitFor(() => expect(screen.getByTestId('dark')).toHaveTextContent('light'))
  })

  it('follows prefers-color-scheme changes when no host theme exists', () => {
    const media = installMatchMedia(false)
    render(
      <ThemeBridge>
        <DarkProbe />
        <TokenProbe />
      </ThemeBridge>,
    )
    expect(screen.getByTestId('dark')).toHaveTextContent('light')
    expect(screen.getByTestId('bg')).toHaveTextContent('#f5f6f8')
    act(() => media.set(true))
    expect(screen.getByTestId('dark')).toHaveTextContent('dark')
    expect(screen.getByTestId('bg')).toHaveTextContent('#151517')
  })
})
