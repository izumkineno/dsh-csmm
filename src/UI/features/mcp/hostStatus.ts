/** DSH 宿主 MCP 状态名到中文标签与 antd Tag 颜色的映射。 */

const LABELS: Record<string, string> = {
  connected: '已连接',
  connecting: '连接中',
  reconnecting: '重连中',
  'waiting-credentials': '等待凭据',
  closed: '已关闭',
  disabled: '已停用',
  loaded: '已加载',
  configured: '已配置',
  failed: '失败',
  unknown: '未知',
}

const COLORS: Record<string, string> = {
  connected: 'green',
  connecting: 'blue',
  reconnecting: 'gold',
  'waiting-credentials': 'orange',
  disabled: 'default',
  loaded: 'green',
  configured: 'blue',
  failed: 'red',
}

/** 未知状态原样显示，避免把宿主新增状态误标成失败。 */
export function hostMcpStateLabel(state: string): string {
  return LABELS[state] ?? state
}

export function hostMcpStateColor(state: string): string {
  return COLORS[state] ?? 'default'
}
