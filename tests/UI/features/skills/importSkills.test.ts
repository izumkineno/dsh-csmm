import { describe, expect, it } from 'vitest'
import type { Scope, SkillSummary } from '../../../../src/shared/types'
import { MAX_SKILL_TEXT_BYTES, byteLengthUtf8 } from '../../../../src/shared/skillMarkdown'
import {
  planSkillImport,
  readSkillFileSources,
  type SkillImportSource,
} from '../../../../src/UI/features/skills/importSkills'

const globalScope: Scope = { kind: 'global' }
const workspaceScope: Scope = { kind: 'workspace', id: 'w1' }

function source(
  path: string,
  text: string,
  size: number = byteLengthUtf8(text),
): SkillImportSource {
  return { path, size, text }
}

function existing(patch: Partial<SkillSummary> = {}): SkillSummary {
  return {
    name: 'alpha',
    label: 'Alpha 技能',
    scope: 'global',
    bytes: 12,
    model: true,
    user: true,
    desc: '',
    tokens: 1,
    ...patch,
  }
}

describe('planSkillImport', () => {
  it('imports a flat markdown file without frontmatter and derives description', () => {
    const plan = planSkillImport([source('plain.md', '第一段正文\n\n第二段正文')], globalScope, [])

    expect(plan.rejected).toEqual([])
    expect(plan.skipped).toEqual([])
    expect(plan.candidates).toHaveLength(1)
    const candidate = plan.candidates[0]
    expect(candidate.path).toBe('plain.md')
    expect(candidate.skill).toMatchObject({
      name: 'plain',
      label: 'plain',
      scope: 'global',
      desc: '第一段正文',
      text: '第一段正文\n\n第二段正文',
      enabled: true,
      model: true,
      user: true,
    })
    expect(candidate.skill.wsId).toBeUndefined()
    expect(candidate.skill.bytes).toBe(byteLengthUtf8('第一段正文\n\n第二段正文'))
  })

  it('unquotes frontmatter and carries model/user switches and whenToUse', () => {
    const plan = planSkillImport(
      [
        source(
          'quoted.md',
          [
            '---',
            'name: "中文 技能"',
            'description: "带 引号 的描述"',
            'when-to-use: "需要时"',
            'disable-model-invocation: true',
            'user-invocable: false',
            '---',
            '',
            '正文',
          ].join('\n'),
        ),
      ],
      globalScope,
      [],
    )

    expect(plan.candidates).toHaveLength(1)
    expect(plan.candidates[0].skill).toMatchObject({
      name: 'skill',
      label: '中文 技能',
      desc: '带 引号 的描述',
      whenToUse: '需要时',
      model: false,
      user: false,
      text: '正文',
    })
  })

  it('rejects zip files and ignores non-markdown files', () => {
    const plan = planSkillImport(
      [
        source('pack.zip', 'not a real zip'),
        source('image.png', 'not an image'),
        source('good.md', '正文'),
      ],
      globalScope,
      [],
    )

    expect(plan.candidates.map((candidate) => candidate.path)).toEqual(['good.md'])
    expect(plan.rejected).toEqual([
      { path: 'pack.zip', reason: 'zip 暂不支持，请解压后导入（E_KIND）' },
    ])
  })

  it('skips an existing display name case-insensitively', () => {
    const plan = planSkillImport(
      [source('alpha.md', '---\nname: alpha 技能\n---\n\n正文')],
      globalScope,
      [existing({ name: 'old', label: 'Alpha 技能' })],
    )

    expect(plan.candidates).toEqual([])
    expect(plan.skipped).toEqual([
      { path: 'alpha.md', reason: '已存在相同显示名「alpha 技能」（W_DUP）' },
    ])
  })

  it('skips an existing ASCII name', () => {
    const plan = planSkillImport(
      [source('alpha.md', '---\nname: alpha\ndescription: x\n---\n\n正文')],
      globalScope,
      [existing({ name: 'alpha', label: '旧技能' })],
    )

    expect(plan.candidates).toEqual([])
    expect(plan.skipped[0]?.reason).toBe('已存在同名技能「alpha」（W_DUP）')
  })

  it('generates a unique ASCII name for a Chinese-only frontmatter name', () => {
    const plan = planSkillImport(
      [source('cn.md', '---\nname: 中文技能\n---\n\n正文')],
      globalScope,
      [existing({ name: 'skill', label: '旧技能' })],
    )

    expect(plan.candidates).toHaveLength(1)
    expect(plan.candidates[0].skill.name).toBe('skill-2')
    expect(plan.candidates[0].skill.label).toBe('中文技能')
  })

  it('rejects an oversized file from the source size before parsing', () => {
    const plan = planSkillImport(
      [source('huge.md', '正文', MAX_SKILL_TEXT_BYTES + 1)],
      globalScope,
      [],
    )

    expect(plan.candidates).toEqual([])
    expect(plan.rejected[0]?.reason).toContain(MAX_SKILL_TEXT_BYTES.toString())
  })

  it('rejects a parsed body over the byte limit even when the reported size is small', () => {
    const plan = planSkillImport(
      [source('lying.md', '---\nname: big\n---\n' + 'x'.repeat(MAX_SKILL_TEXT_BYTES + 1), 1)],
      globalScope,
      [],
    )

    expect(plan.candidates).toEqual([])
    expect(plan.rejected[0]?.reason).toContain('正文超过 800000 字节')
  })

  it('prefers top-level SKILL.md in a directory and rejects ambiguous directories', () => {
    const plan = planSkillImport(
      [
        source('my-skill/SKILL.md', '目录技能'),
        source('my-skill/notes.md', '忽略'),
        source('single/only.md', '单文件目录'),
        source('multi/a.md', 'a'),
        source('multi/b.md', 'b'),
      ],
      globalScope,
      [],
    )

    expect(plan.candidates.map((candidate) => candidate.skill.name)).toEqual(['my-skill', 'only'])
    expect(plan.rejected.map((issue) => issue.path).sort()).toEqual(['multi/a.md', 'multi/b.md'])
    expect(plan.rejected[0]?.reason).toContain('多个 Markdown')
  })

  it('only compares against skills in the target scope', () => {
    const plan = planSkillImport(
      [source('alpha.md', '---\nname: alpha\n---\n\n正文')],
      workspaceScope,
      [
        existing({ name: 'alpha', scope: 'global' }),
        existing({ name: 'other', label: '别的', scope: 'workspace', wsId: 'w2' }),
      ],
    )

    expect(plan.candidates).toHaveLength(1)
    expect(plan.candidates[0].skill).toMatchObject({
      scope: 'workspace',
      wsId: 'w1',
    })
  })
})

describe('readSkillFileSources', () => {
  it('reads files in order and records per-file read failures', async () => {
    const good = {
      name: 'good.md',
      webkitRelativePath: 'folder/good.md',
      size: 4,
      text: async () => '正文',
    } as unknown as File
    const bad = {
      name: 'bad.md',
      webkitRelativePath: '',
      size: 0,
      text: async () => {
        throw new Error('读取中断')
      },
    } as unknown as File

    const result = await readSkillFileSources([good, bad])

    expect(result.sources).toEqual([{ path: 'folder/good.md', size: 4, text: '正文' }])
    expect(result.rejected).toEqual([
      { path: 'bad.md', reason: '读取失败：读取中断（E_SOURCE_MISSING）' },
    ])
  })
})
