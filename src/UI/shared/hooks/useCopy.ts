/** 复制文本并在非安全上下文回退。 */

import { useCallback } from 'react'

export type CopyText = (text: string) => Promise<boolean>

function fallbackCopy(text: string): boolean {
  if (typeof document === 'undefined' || !document.body) return false
  const area = document.createElement('textarea')
  area.value = text
  area.setAttribute('readonly', '')
  area.style.position = 'fixed'
  area.style.top = '-1000px'
  area.style.opacity = '0'
  document.body.appendChild(area)
  area.select()
  try {
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    document.body.removeChild(area)
  }
}

/** 复制文本；只有明确非安全上下文才回退到 execCommand。 */
export function useCopy(): CopyText {
  return useCallback(async (text: string) => {
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text)
        return true
      } catch {
        if (typeof window !== 'undefined' && window.isSecureContext === false) {
          return fallbackCopy(text)
        }
        return false
      }
    }
    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      return fallbackCopy(text)
    }
    return false
  }, [])
}
