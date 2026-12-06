/** 浅色/深色主题 token 定义。 */

import { theme as antdTheme, type ThemeConfig } from 'antd'

export type ThemeMode = 'light' | 'dark'

export const FONT_FAMILY =
  'system-ui, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif'

export const LIGHT_TOKENS = {
  colorPrimary: '#3f5ef0',
  colorLink: '#3f5ef0',
  colorBgLayout: '#f5f6f8',
  colorBgContainer: '#ffffff',
  colorBgElevated: '#ffffff',
  colorBgSpotlight: '#1b2333',
  colorBorder: '#e3e6eb',
  colorBorderSecondary: '#eef0f4',
  colorText: '#1b2333',
  colorTextLightSolid: '#ffffff',
  colorTextSecondary: '#5f6774',
  colorTextTertiary: '#5c6673',
  colorTextPlaceholder: '#6b7280',
  colorError: '#b42318',
  colorWarning: '#b45309',
  colorSuccess: '#0f7b4f',
  borderRadius: 10,
  fontSize: 13,
  fontFamily: FONT_FAMILY,
} satisfies ThemeConfig['token']

export const DARK_TOKENS = {
  colorPrimary: '#93a7ff',
  colorLink: '#93a7ff',
  colorBgLayout: '#151517',
  colorBgContainer: '#232324',
  colorBgElevated: '#2c2c2e',
  colorBgSpotlight: '#2c2c2e',
  colorBorder: '#3a3a3c',
  colorBorderSecondary: '#2a2a2c',
  colorText: '#f9fafb',
  colorTextLightSolid: '#151517',
  colorTextSecondary: '#cfd3d6',
  colorTextTertiary: '#adb2b8',
  colorTextPlaceholder: '#adb2b8',
  colorError: '#f25a5a',
  colorWarning: '#f59e0b',
  colorSuccess: '#22c55e',
  borderRadius: 10,
  fontSize: 13,
  fontFamily: FONT_FAMILY,
} satisfies ThemeConfig['token']

function buildComponents(
  token: typeof LIGHT_TOKENS,
  dark: boolean,
): NonNullable<ThemeConfig['components']> {
  const solidText = dark ? '#151517' : '#ffffff'
  return {
    Layout: {
      headerBg: token.colorBgContainer,
      headerColor: token.colorText,
      headerHeight: 48,
      headerPadding: '0 16px',
      bodyBg: token.colorBgLayout,
    },
    Tabs: {
      titleFontSize: 13,
      horizontalItemPadding: '8px 0',
    },
    Table: {
      headerBg: token.colorBgLayout,
      headerColor: token.colorTextSecondary,
      borderColor: token.colorBorderSecondary,
    },
    Modal: {
      contentBg: token.colorBgElevated,
      headerBg: token.colorBgElevated,
    },
    Button: {
      primaryColor: solidText,
      dangerColor: solidText,
      solidTextColor: solidText,
    },
  }
}

export function buildThemeConfig(mode: ThemeMode): ThemeConfig {
  const dark = mode === 'dark'
  const token = dark ? DARK_TOKENS : LIGHT_TOKENS
  return {
    algorithm: dark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
    token,
    components: buildComponents(token, dark),
  }
}
