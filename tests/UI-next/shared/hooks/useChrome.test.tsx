import { useRef } from 'react'
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useColorScheme } from '../../../../src/UI-next/shared/hooks/useColorScheme'
import { useMediaQuery } from '../../../../src/UI-next/shared/hooks/useMediaQuery'
import { useDirtyGuard } from '../../../../src/UI-next/shared/hooks/useDirtyGuard'
import { useHotkeys } from '../../../../src/UI-next/shared/hooks/useHotkeys'
import { useCopy } from '../../../../src/UI-next/shared/hooks/useCopy'

function installMatchMedia(initial: boolean) {
  const listeners = new Set<() => void>()
  const state = { matches: initial }
  const media = {
    get matches() {
      return state.matches
    },
    media: '',
    onchange: null,
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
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
    listenerCount: () => listeners.size,
  }
}

function Editor({ onSave }: { onSave: () => void }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useHotkeys(ref, { save: onSave })
  return <textarea ref={ref} aria-label="编辑器" />
}

const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
const originalSecure = Object.getOwnPropertyDescriptor(window, 'isSecureContext')
const originalExecCommand = Object.getOwnPropertyDescriptor(document, 'execCommand')

afterEach(() => {
  if (originalClipboard) {
    Object.defineProperty(navigator, 'clipboard', originalClipboard)
  } else {
    Reflect.deleteProperty(navigator, 'clipboard')
  }
  if (originalSecure) {
    Object.defineProperty(window, 'isSecureContext', originalSecure)
  } else {
    Reflect.deleteProperty(window, 'isSecureContext')
  }
  if (originalExecCommand) {
    Object.defineProperty(document, 'execCommand', originalExecCommand)
  } else {
    Reflect.deleteProperty(document, 'execCommand')
  }
})

describe('useCopy', () => {
  it('writes through the async clipboard when it is available', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })
    const { result } = renderHook(() => useCopy())
    await act(async () => {
      await expect(result.current('hello')).resolves.toBe(true)
    })
    expect(writeText).toHaveBeenCalledWith('hello')
  })

  it('falls back to execCommand only outside a secure context', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined })
    Object.defineProperty(window, 'isSecureContext', { configurable: true, value: false })
    const execCommand = vi.fn().mockReturnValue(true)
    Object.defineProperty(document, 'execCommand', { configurable: true, value: execCommand })
    const { result } = renderHook(() => useCopy())
    await act(async () => {
      await expect(result.current('fallback')).resolves.toBe(true)
    })
    expect(execCommand).toHaveBeenCalledWith('copy')
  })
})

describe('useMediaQuery', () => {
  it('subscribes to media changes and unsubscribes on unmount', () => {
    const media = installMatchMedia(false)
    const { result, unmount } = renderHook(() => useMediaQuery('(max-width: 700px)'))
    expect(result.current).toBe(false)
    act(() => media.set(true))
    expect(result.current).toBe(true)
    unmount()
    expect(media.listenerCount()).toBe(0)
  })
})

describe('useColorScheme', () => {
  it('maps prefers-color-scheme to light and dark', () => {
    const media = installMatchMedia(false)
    const { result } = renderHook(() => useColorScheme())
    expect(result.current).toBe('light')
    act(() => media.set(true))
    expect(result.current).toBe('dark')
  })
})

describe('useHotkeys', () => {
  it('saves with Ctrl/Cmd+S only and ignores composing input events', () => {
    const onSave = vi.fn()
    render(<Editor onSave={onSave} />)
    const editor = screen.getByLabelText('编辑器')
    fireEvent.keyDown(editor, { key: 's', ctrlKey: true })
    fireEvent.keyDown(editor, { key: 's', metaKey: true })
    expect(onSave).toHaveBeenCalledTimes(2)
    fireEvent.keyDown(editor, { key: 's' })
    fireEvent.keyDown(editor, { key: 's', ctrlKey: true, isComposing: true })
    expect(onSave).toHaveBeenCalledTimes(2)
  })
})

describe('useDirtyGuard', () => {
  it('confirms when dirty and blocks beforeunload', async () => {
    const confirm = vi.fn().mockResolvedValue(true)
    const { result } = renderHook(() => useDirtyGuard(true, confirm))
    const event = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
    await act(async () => {
      await expect(result.current()).resolves.toBe(true)
    })
    expect(confirm).toHaveBeenCalledTimes(1)
  })

  it('passes through without confirmation when clean', async () => {
    const confirm = vi.fn().mockResolvedValue(false)
    const { result } = renderHook(() => useDirtyGuard(false, confirm))
    await act(async () => {
      await expect(result.current()).resolves.toBe(true)
    })
    expect(confirm).not.toHaveBeenCalled()
  })
})
