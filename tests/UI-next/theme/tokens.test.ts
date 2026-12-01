import { theme as antdTheme } from 'antd'
import { describe, expect, it } from 'vitest'
import {
  DARK_TOKENS,
  LIGHT_TOKENS,
  buildThemeConfig,
  type ThemeMode,
} from '../../../src/UI-next/theme/tokens'

function luminance(hex: string): number {
  const channels = hex
    .slice(1)
    .match(/../g)!
    .map((part) => Number.parseInt(part, 16) / 255)
  const linear = (value: number) =>
    value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  return 0.2126 * linear(channels[0]) + 0.7152 * linear(channels[1]) + 0.0722 * linear(channels[2])
}

function contrast(foreground: string, background: string): number {
  const a = luminance(foreground)
  const b = luminance(background)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

const MODES: { mode: ThemeMode; tokens: typeof LIGHT_TOKENS | typeof DARK_TOKENS }[] = [
  { mode: 'light', tokens: LIGHT_TOKENS },
  { mode: 'dark', tokens: DARK_TOKENS },
]

describe('theme tokens', () => {
  it.each(MODES)('keeps core text at WCAG AA in $mode mode', ({ tokens }) => {
    const pairs: [string, string][] = [
      [tokens.colorText, tokens.colorBgContainer],
      [tokens.colorTextSecondary, tokens.colorBgContainer],
      [tokens.colorTextTertiary, tokens.colorBgContainer],
      [tokens.colorText, tokens.colorBgLayout],
      [tokens.colorTextSecondary, tokens.colorBgLayout],
      [tokens.colorTextTertiary, tokens.colorBgLayout],
      [tokens.colorTextLightSolid, tokens.colorPrimary],
      [tokens.colorLink, tokens.colorBgContainer],
      [tokens.colorLink, tokens.colorBgLayout],
      [tokens.colorError, tokens.colorBgContainer],
      [tokens.colorWarning, tokens.colorBgContainer],
      [tokens.colorSuccess, tokens.colorBgContainer],
    ]
    for (const [foreground, background] of pairs) {
      expect(
        contrast(foreground, background),
        `${foreground} on ${background}`,
      ).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('builds matching light and dark configs', () => {
    const light = buildThemeConfig('light')
    const dark = buildThemeConfig('dark')
    expect(light.algorithm).toBe(antdTheme.defaultAlgorithm)
    expect(dark.algorithm).toBe(antdTheme.darkAlgorithm)
    expect(light.token).toBe(LIGHT_TOKENS)
    expect(dark.token).toBe(DARK_TOKENS)
    expect(light.components?.Modal?.contentBg).toBe('#ffffff')
    expect(dark.components?.Modal?.contentBg).toBe('#20242b')
    expect(light.components?.Layout?.headerBg).toBe('#ffffff')
    expect(dark.components?.Layout?.bodyBg).toBe('#14161a')
  })
})
