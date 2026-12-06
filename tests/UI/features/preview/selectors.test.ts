import { describe, expect, it } from 'vitest'
import { createAppStateFromSnapshot, appReducer } from '../../../../src/UI/app/state/reducer'
import type { AppState } from '../../../../src/UI/app/state/types'
import {
  buildEffectiveText,
  previewChain,
  selectPreviewModel,
} from '../../../../src/UI/features/preview/selectors'
import type {
  CustomPromptRecord,
  GroupRecord,
  McpServerRecord,
  PromptSectionView,
  Scope,
  SectionRecord,
  SkillSummary,
} from '../../../../src/shared/types'
import { createSnapshot } from '../../fixtures/snapshot'

const globalScope: Scope = { kind: 'global' }
const workspaceScope: Scope = { kind: 'workspace', id: 'w1' }

function section(patch: Partial<SectionRecord> = {}): SectionRecord {
  return { name: 'own', source: 'prompt', tokens: 10, kind: 'section', text: '自有段落', ...patch }
}

function skill(patch: Partial<SkillSummary> = {}): SkillSummary {
  return {
    name: 'alpha',
    label: 'Alpha 技能',
    scope: 'global',
    bytes: 1024,
    model: true,
    user: true,
    desc: '插件技能',
    tokens: 12,
    ...patch,
  }
}

function server(patch: Partial<McpServerRecord> = {}): McpServerRecord {
  return {
    name: 'local',
    label: '本地文件',
    scope: 'global',
    transport: 'stdio',
    tokens: 100,
    auth: 'none',
    tools: [
      { name: 'read_file', on: true },
      { name: 'write_file', on: false },
    ],
    instructions: '本地文件系统工具',
    command: 'npx',
    args: ['server'],
    ...patch,
  }
}

function custom(patch: Partial<CustomPromptRecord> = {}): CustomPromptRecord {
  return {
    id: 'c1',
    title: '自定义提示词',
    scope: globalScope,
    text: '自定义',
    enabled: true,
    ...patch,
  }
}

function group(patch: Partial<GroupRecord> = {}): GroupRecord {
  return {
    id: 'g1',
    name: '默认组',
    scope: globalScope,
    enabled: true,
    items: [
      { kind: 'section', name: 'own' },
      { kind: 'tool', name: 'read' },
      { kind: 'skill', name: 'alpha' },
      { kind: 'mcp', name: 'local' },
    ],
    ...patch,
  }
}

const live: PromptSectionView[] = [
  { name: 'tool-schema:read', kind: 'tool', tokens: 30, text: '读取工具' },
]

function makeState(
  scope: Scope,
  data: {
    groups?: GroupRecord[]
    activeGroup?: Record<string, string>
    workspaces?: Array<{ id: string; title: string; path: string; trusted: boolean }>
  } = {},
): AppState {
  const snapshot = createSnapshot({
    bootstrap: {
      groups: data.groups ?? [group()],
      activeGroup: data.activeGroup ?? {},
      workspaces: data.workspaces ?? [],
      contextWindow: 1000,
      sections: [
        section(),
        section({ name: 'ctx', kind: 'context', tokens: 5, text: '运行上下文' }),
      ],
      skills: [skill()],
      servers: [server()],
      customs: [custom()],
    },
  })
  return appReducer(createAppStateFromSnapshot(snapshot, scope), {
    type: 'prompts/liveLoaded',
    prompts: live,
  })
}

describe('preview selectors', () => {
  it('breaks down the winning group budget and rows', () => {
    const state = makeState(globalScope, { activeGroup: { 'global:': 'g1' } })
    const model = selectPreviewModel(state.session, state.catalog)

    expect(model.breakdown).toMatchObject({
      context: 5,
      section: 10,
      tool: 30,
      skill: 12,
      mcp: 100,
      custom: 3,
      total: 160,
      counts: { section: 1, tool: 1, skill: 1, mcp: 1 },
    })
    expect(model.percent).toBe(16)
    expect(model.level).toBe('ok')
    expect(model.contextWindow).toBe(1000)
    expect(model.empty).toBe(false)
    expect(model.sections[0].source).toBe('prompt')
    expect(model.tools[0].tokens).toBe(30)
    expect(model.skills[0].loadable).toBe(true)
    expect(model.mcp[0].meta).toContain('1 个工具已停用')
    expect(model.customs[0].tokens).toBe(3)
  })

  it('reports the inherited winner and the covered lower layer', () => {
    const state = makeState(workspaceScope, {
      groups: [
        group(),
        group({
          id: 'g2',
          name: '工作区组',
          scope: workspaceScope,
          items: [{ kind: 'section', name: 'ws-section' }],
        }),
      ],
      activeGroup: { 'global:': 'g1', 'workspace:w1': 'g2' },
      workspaces: [{ id: 'w1', title: '工作区一', path: 'E:/repo', trusted: true }],
    })
    const snapshot = createSnapshot({
      bootstrap: {
        groups: state.catalog.groups,
        activeGroup: state.session.activeGroup,
        workspaces: state.session.workspaces,
        contextWindow: 1000,
        sections: [
          section(),
          section({ name: 'ws-section', tokens: 20, text: '工作区段落' }),
          section({ name: 'ctx', kind: 'context', tokens: 5, text: '运行上下文' }),
        ],
        skills: [skill()],
        servers: [server()],
        customs: [],
      },
    })
    const full = appReducer(createAppStateFromSnapshot(snapshot, workspaceScope), {
      type: 'prompts/liveLoaded',
      prompts: live,
    })
    const model = selectPreviewModel(full.session, full.catalog)

    expect(model.viewGroup?.group.id).toBe('g2')
    expect(model.viewGroup?.inherited).toBe(true)
    expect(model.covered.map((entry) => entry.group.id)).toEqual(['g1'])
    expect(model.covered[0].items).toBe(4)
    expect(model.sections[0].name).toBe('ws-section')
    expect(model.breakdown.total).toBe(25)
  })

  it('keeps untrusted and unknown workspaces out of the preview chain', () => {
    const untrusted = makeState(workspaceScope, {
      workspaces: [{ id: 'w1', title: '工作区一', path: 'E:/repo', trusted: false }],
    })
    expect(previewChain(untrusted.session)).toEqual([globalScope])

    const unknown = makeState(workspaceScope, { workspaces: [] })
    expect(previewChain(unknown.session)).toEqual([globalScope])
  })

  it('previews an unsaved override while keeping the real active group', () => {
    const state = makeState(globalScope, {
      groups: [
        group(),
        group({ id: 'g3', name: '编辑中组', items: [{ kind: 'tool', name: 'read' }] }),
      ],
      activeGroup: { 'global:': 'g1' },
    })
    const g1 = state.catalog.groups[0]
    const model = selectPreviewModel(state.session, state.catalog, {
      group: g1,
      items: [{ kind: 'tool', name: 'read' }],
    })

    expect(model.viewGroup?.draft).toBe(true)
    expect(model.viewGroup?.active).toBe(false)
    expect(model.activeGroup?.group.id).toBe('g1')
    expect(model.breakdown.counts).toMatchObject({ tool: 1, section: 0, skill: 0, mcp: 0 })
    expect(model.breakdown.total).toBe(38)
  })

  it('treats an explicit empty active group as no preview and no covered layers', () => {
    const state = makeState(workspaceScope, {
      activeGroup: { 'global:': 'g1', 'workspace:w1': '' },
      workspaces: [{ id: 'w1', title: '工作区一', path: 'E:/repo', trusted: true }],
    })
    const model = selectPreviewModel(state.session, state.catalog)

    expect(model.empty).toBe(true)
    expect(model.viewGroup).toBeNull()
    expect(model.covered).toEqual([])
  })

  it('builds the effective text only when enabled skill bodies are available', () => {
    const state = makeState(globalScope, { activeGroup: { 'global:': 'g1' } })
    const model = selectPreviewModel(state.session, state.catalog)

    const text = buildEffectiveText(model, { alpha: '技能正文' })
    expect(text).toContain('# 运行上下文')
    expect(text).toContain('# 配置集：默认组')
    expect(text).toContain('## own（prompt）')
    expect(text).toContain('## 技能：alpha\n技能正文')
    expect(text).toContain('## MCP：local')
    expect(text).not.toContain('## 工具')
    expect(buildEffectiveText(model, {})).toBeNull()
  })
})
