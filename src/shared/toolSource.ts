/** 工具来源分类：按命名/内置清单推断；MCP 由命名契约确定。 */

import type { PromptToolSource } from './types'

interface Provider {
  id: string
  label: string
}

const PROVIDERS = {
  builtin: { id: 'dsh', label: 'DSH 内置' },
  ops: { id: 'dsh-ops', label: 'dsh-ops' },
  omd: { id: 'oh-my-dsh', label: 'oh-my-dsh' },
  teams: { id: 'agent-teams', label: 'agent-teams' },
  browser: { id: 'builtin-browser', label: 'builtin-browser' },
  drawai: { id: 'drawai', label: 'drawai' },
  office: { id: 'office', label: 'office' },
  acp: { id: 'acp', label: 'acp' },
  sidebar: { id: 'better-sidebar', label: 'better-sidebar' },
  actionCards: { id: 'action-cards', label: 'action-cards' },
  freeSearch: { id: 'free-search', label: 'free-search' },
  billionContext: { id: 'billion-context', label: 'billion-context' },
  worktree: { id: 'worktree', label: 'worktree' },
  cordis: { id: 'cordis', label: 'cordis' },
  pluginMarket: { id: 'plugin-market', label: 'plugin-market' },
  windows: { id: 'windows-mcp', label: 'windows-mcp' },
} satisfies Record<string, Provider>

const PLUGIN_PREFIXES: ReadonlyArray<{ prefix: string; provider: Provider }> = [
  { prefix: 'ops_', provider: PROVIDERS.ops },
  { prefix: 'omd_', provider: PROVIDERS.omd },
  { prefix: 'agent_teams_', provider: PROVIDERS.teams },
  { prefix: 'team_task_', provider: PROVIDERS.teams },
  { prefix: 'dsh_browser_', provider: PROVIDERS.browser },
  { prefix: 'motion_', provider: PROVIDERS.drawai },
  { prefix: 'diagram_', provider: PROVIDERS.drawai },
  { prefix: 'shotcraft_', provider: PROVIDERS.drawai },
  { prefix: 'mg_', provider: PROVIDERS.drawai },
  { prefix: 'office_', provider: PROVIDERS.office },
  { prefix: 'acp_', provider: PROVIDERS.acp },
  { prefix: 'cordis_inspect_', provider: PROVIDERS.cordis },
  { prefix: 'windows_', provider: PROVIDERS.windows },
]

const PLUGIN_TOOLS: Readonly<Record<string, Provider>> = {
  audio_asset: PROVIDERS.drawai,
  sidebar_open: PROVIDERS.sidebar,
  propose_action: PROVIDERS.actionCards,
  advanced_search: PROVIDERS.freeSearch,
  cache_search: PROVIDERS.freeSearch,
  domain_search: PROVIDERS.freeSearch,
  free_search_test: PROVIDERS.freeSearch,
  multi_search: PROVIDERS.freeSearch,
  platform_search: PROVIDERS.freeSearch,
  research: PROVIDERS.freeSearch,
  search_context: PROVIDERS.freeSearch,
  video_search: PROVIDERS.freeSearch,
  weather: PROVIDERS.freeSearch,
  compress: PROVIDERS.billionContext,
  decompress: PROVIDERS.billionContext,
  create_worktree: PROVIDERS.worktree,
  load_workspace_dependencies: PROVIDERS.worktree,
  plugin_market: PROVIDERS.pluginMarket,
}

const BUILTIN_TOOLS: ReadonlySet<string> = new Set([
  'ask_user_question',
  'bash',
  'bash_persistent',
  'create_goal',
  'edit',
  'exit_plan_mode',
  'get_goal',
  'glob',
  'grep',
  'job_kill',
  'job_list',
  'job_output',
  'list_agents',
  'list_mcp_resource_templates',
  'list_mcp_resources',
  'list_subagent_models',
  'plugin_manager',
  'present',
  'pwsh',
  'pwsh_persistent',
  'read',
  'read_image',
  'read_mcp_resource',
  'run_code',
  'schedule_create',
  'schedule_edit',
  'schedule_list',
  'schedule_view',
  'send_message',
  'skill',
  'subagent',
  'subagent_fork',
  'todo_write',
  'update_goal',
  'wait_agent',
  'web_fetch',
  'web_search',
  'workflow',
  'working_directory',
  'write',
])

const MCP_PATTERN = /^mcp__([^_].*?)__/

/**
 * 推断一个工具定义的来源。
 *
 * 宿主没有把注册者暴露到工具 schema，因此插件/内置归属只能按命名约定和
 * 已知清单推断（inferred=true）；MCP 的 mcp__<server>__<tool> 是契约命名，
 * 可以精确解析（inferred=false）。预设归属由宿主在合并目录时单独填入。
 */
export function classifyToolSource(name: string): PromptToolSource {
  const mcp = MCP_PATTERN.exec(name)
  if (mcp) {
    const server = mcp[1]!
    return { kind: 'mcp', id: server, label: 'MCP · ' + server, inferred: false }
  }
  const exact = PLUGIN_TOOLS[name]
  if (exact) return { kind: 'plugin', id: exact.id, label: exact.label, inferred: true }
  for (const entry of PLUGIN_PREFIXES) {
    if (name.startsWith(entry.prefix)) {
      return {
        kind: 'plugin',
        id: entry.provider.id,
        label: entry.provider.label,
        inferred: true,
      }
    }
  }
  if (BUILTIN_TOOLS.has(name)) {
    return { kind: 'builtin', id: PROVIDERS.builtin.id, label: PROVIDERS.builtin.label, inferred: true }
  }
  return { kind: 'unknown', id: 'unknown', label: '未分类', inferred: true }
}
