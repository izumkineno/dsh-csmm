/** 浏览器文件/目录读取与技能导入解析。 */

import { issueMessage } from '../../../shared/issues'
import type { Scope, SkillRecord, SkillSummary } from '../../../shared/types'
import {
  MAX_SKILL_TEXT_BYTES,
  byteLengthUtf8,
  parseSkillMarkdown,
  selectSkillSources,
  uniqueSkillName,
} from '../../../shared/skillMarkdown'

export interface SkillImportSource {
  path: string
  size: number
  text: string
}

export interface ImportIssue {
  path: string
  reason: string
}

export interface ImportCandidate {
  path: string
  skill: SkillRecord
}

export interface ImportPlan {
  candidates: ImportCandidate[]
  skipped: ImportIssue[]
  rejected: ImportIssue[]
}

export interface SkillImportReadResult {
  sources: SkillImportSource[]
  rejected: ImportIssue[]
}

function scopeSkill(skill: SkillSummary, scope: Scope): boolean {
  return scope.kind === 'global'
    ? skill.scope === 'global'
    : skill.scope === 'workspace' && skill.wsId === scope.id
}

/**
 * 把已读取的文件文本规划成可提交的 skill.save 条目。
 *
 * 目录挑选、扩展名、大小与同名跳过规则全部复用 shared/skillMarkdown，避免与
 * 宿主或旧 UI 的导入语义分叉。这里不写命令，失败与跳过都作为结果返回。
 */
export function planSkillImport(
  sources: readonly SkillImportSource[],
  scope: Scope,
  existingSkills: readonly SkillSummary[],
): ImportPlan {
  const byPath = new Map(sources.map((source) => [source.path, source]))
  const selection = selectSkillSources(sources.map(({ path, size }) => ({ path, size })))
  const rejected: ImportIssue[] = selection.rejected.map(({ path, reason }) => ({ path, reason }))
  const skipped: ImportIssue[] = []
  const candidates: ImportCandidate[] = []

  const local = existingSkills.filter((skill) => scopeSkill(skill, scope))
  const existingNames = new Set(local.map((skill) => skill.name))
  const existingLabels = new Set(local.map((skill) => skill.label.toLowerCase()))
  const used = new Set(existingNames)

  for (const picked of selection.picked) {
    const source = byPath.get(picked.path)
    if (!source) {
      rejected.push({
        path: picked.path,
        reason: issueMessage('E_SOURCE_MISSING', '读取失败：缺少文件内容'),
      })
      continue
    }
    let parsed
    try {
      parsed = parseSkillMarkdown(source.text, picked.fallbackName)
    } catch (error) {
      rejected.push({
        path: picked.path,
        reason: issueMessage(
          'E_PARSE',
          '解析失败：' + (error instanceof Error ? error.message : String(error)),
        ),
      })
      continue
    }
    const labelKey = parsed.displayName.toLowerCase()
    if (existingLabels.has(labelKey)) {
      skipped.push({
        path: picked.path,
        reason: issueMessage('W_DUP', '已存在相同显示名「' + parsed.displayName + '」'),
      })
      continue
    }
    if (parsed.name === parsed.displayName && existingNames.has(parsed.name)) {
      skipped.push({
        path: picked.path,
        reason: issueMessage('W_DUP', '已存在同名技能「' + parsed.name + '」'),
      })
      continue
    }
    const bytes = byteLengthUtf8(parsed.text)
    if (bytes > MAX_SKILL_TEXT_BYTES) {
      rejected.push({
        path: picked.path,
        reason: issueMessage(
          'E_SKILL_TOO_LARGE',
          '正文超过 ' + MAX_SKILL_TEXT_BYTES + ' 字节（' + bytes + ' 字节）',
        ),
      })
      continue
    }
    const name = uniqueSkillName(parsed.name, used)
    used.add(name)
    existingLabels.add(labelKey)
    candidates.push({
      path: picked.path,
      skill: {
        name,
        label: parsed.displayName,
        scope: scope.kind,
        ...(scope.kind === 'workspace' ? { wsId: scope.id ?? undefined } : {}),
        bytes,
        model: parsed.model,
        user: parsed.user,
        desc: parsed.description,
        text: parsed.text,
        enabled: true,
        ...(parsed.whenToUse ? { whenToUse: parsed.whenToUse } : {}),
      },
    })
  }

  return { candidates, skipped, rejected }
}

/** 读取浏览器 File；读取失败按文件记录，不中断其余文件。 */
export async function readSkillFileSources(files: readonly File[]): Promise<SkillImportReadResult> {
  const sources: SkillImportSource[] = []
  const rejected: ImportIssue[] = []
  for (const file of files) {
    const path = file.webkitRelativePath || file.name
    try {
      const text =
        typeof file.text === 'function' ? await file.text() : await new Response(file).text()
      sources.push({ path, size: file.size, text })
    } catch (error) {
      rejected.push({
        path,
        reason: issueMessage(
          'E_SOURCE_MISSING',
          '读取失败：' + (error instanceof Error ? error.message : String(error)),
        ),
      })
    }
  }
  return { sources, rejected }
}
