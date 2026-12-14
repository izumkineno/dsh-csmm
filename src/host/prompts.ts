/** 提示词段/上下文读取与组装辅助。 */

import { AppError } from '../shared/lib/errors'
import { tokenEstimate } from '../shared/resolve'
import { hostLogger } from './logger'
import { classifyToolSource } from '../shared/toolSource'
import type { PromptSectionView } from '../shared/types'

/** 一个预设的目录切片；id 用于工具来源里的预设归属。 */
export interface PresetCatalogSlice {
  id: string
  prompts: readonly PromptSectionView[]
}

/**
 * 合并多个预设目录里的工具定义，供配置集的工具白名单编辑器展示。
 *
 * 基础目录的段/上下文与工具优先；其余目录只追加基础目录没有的工具。
 * 每个工具记录暴露它的预设 id，UI 可以按来源/预设分类。
 *
 * @param base - 默认预设的目录切片。
 * @param extras - 其余预设的目录切片。
 * @returns 基础目录 + 去重后的工具定义（source.presets 已合并）。
 */
export function mergeToolCatalogs(
  base: PresetCatalogSlice,
  extras: readonly PresetCatalogSlice[],
): PromptSectionView[] {
  const out = base.prompts.map((entry) => withPreset(entry, base.id))
  const index = new Map<string, number>()
  for (let at = 0; at < out.length; at += 1) {
    const entry = out[at]!
    if (entry.kind === 'tool') index.set(entry.name, at)
  }
  for (const slice of extras) {
    for (const entry of slice.prompts) {
      if (entry.kind !== 'tool') continue
      const existingIndex = index.get(entry.name)
      if (existingIndex === undefined) {
        out.push(withPreset(entry, slice.id))
        index.set(entry.name, out.length - 1)
        continue
      }
      const existing = out[existingIndex]!
      const source = existing.source ?? classifyToolSource(toolName(existing))
      const presets = source.presets ?? []
      if (!presets.includes(slice.id)) {
        out[existingIndex] = {
          ...existing,
          source: { ...source, presets: [...presets, slice.id] },
        }
      }
    }
  }
  return out
}

function withPreset(entry: PromptSectionView, id: string): PromptSectionView {
  if (entry.kind !== 'tool') return entry
  const source = entry.source ?? classifyToolSource(toolName(entry))
  const presets = source.presets ?? []
  return presets.includes(id)
    ? { ...entry, source: { ...source, presets } }
    : { ...entry, source: { ...source, presets: [...presets, id] } }
}

function toolName(entry: PromptSectionView): string {
  const prefix = 'tool-schema:'
  return entry.name.startsWith(prefix) ? entry.name.slice(prefix.length) : entry.name
}

/** 读取一次汇编所需的宿主 `systemPrompt` 服务最小切片。 */
export interface SystemPromptAssembler {
  assemble?: (context?: Record<string, unknown>) => Promise<{
    sections: Array<{ name: string; text: string }>
    contexts?: Array<{ name: string; text: string }>
    tools?: Array<{ name: string; description?: string; parameters?: unknown }>
  }>
}

/**
 * 读取汇编上下文对应的宿主已注册提示词段/上下文。传入活动 agent（如
 * dsh-context 的采样器）可获得与真实请求相同的 agent 作用域呈现，包括工具
 * 指令段；空上下文只能看到全局注册。
 */
export async function listRegisteredPrompts(
  systemPrompt: SystemPromptAssembler,
  context: Record<string, unknown> = {},
): Promise<PromptSectionView[]> {
  // 没有 assemble 等于读不到目录；返回空数组会被上层当成“没有提示词/工具”。
  if (!systemPrompt.assemble) {
    throw new AppError('E_STATE', '宿主 systemPrompt 未提供 assemble，无法读取提示词目录')
  }
  const assembly = await systemPrompt.assemble(context)
  const out: PromptSectionView[] = []
  for (const section of assembly.sections ?? []) {
    // dsh-csmm 自己物化的段是内部段，始终受保护；它不得作为用户可选的宿主
    // 提示词出现。
    if (section.name.startsWith('dsh-csmm:')) continue
    out.push({
      name: section.name,
      text: section.text,
      tokens: tokenEstimate(section.text),
      kind: 'section',
    })
  }
  for (const entry of assembly.contexts ?? []) {
    out.push({
      name: entry.name,
      text: entry.text,
      tokens: tokenEstimate(entry.text),
      kind: 'context',
    })
  }
  for (const tool of assembly.tools ?? []) {
    const text = [
      tool.description ?? '',
      tool.parameters === undefined ? '' : JSON.stringify(tool.parameters, null, 2),
    ]
      .filter((part) => part.length > 0)
      .join('\n\n')
    out.push({
      name: `tool-schema:${tool.name}`,
      text,
      tokens: tokenEstimate(text),
      kind: 'tool',
      source: classifyToolSource(tool.name),
    })
  }
  return out
}

/** 预设目录读取所需的最小作用域与注册表切片。 */
export interface PresetCatalogScope {
  key: unknown
  [Symbol.asyncDispose]?: () => Promise<void>
}

export interface PresetCatalogApi {
  remoteExportList?: () => Promise<{ presets: Array<{ id: string; isDefault?: boolean }> }>
  acquireScope?: (id: string) => Promise<PresetCatalogScope>
}

/**
 * 读取配置集编辑器的目录。
 *
 * 指定 `presetId` 时只汇编该预设；未指定时汇编默认预设的段/上下文，
 * 并把当前 profile 所有预设的工具定义去重合并。没有预设 API 时退回全局汇编。
 */
export async function listPresetCatalogs(
  systemPrompt: SystemPromptAssembler,
  presets: PresetCatalogApi | undefined,
  presetId?: string,
): Promise<PromptSectionView[]> {
  const readPreset = async (
    id?: string,
    onAssembleFailure?: (error: unknown) => void,
  ): Promise<PromptSectionView[] | undefined> => {
    let scope: PresetCatalogScope | undefined
    try {
      if (!id) return undefined
      scope = await presets?.acquireScope?.(id)
    } catch {
      // 作用域拿不到＝该预设不存在或不可用，它本来就不该出现在目录里：静默
      // 跳过是既有语义，缺一个预设不能让整表失败。
      // 与下面的 assemble 失败不同：assemble 失败说明预设存在却没组装出来，
      // 默认预设必须上报；其余预设降级为该切片缺失，但要留下记录。
      return undefined
    }
    try {
      return await listRegisteredPrompts(systemPrompt, scope ? { scope: scope.key } : {})
    } catch (error) {
      if (!onAssembleFailure) throw error
      onAssembleFailure(error)
      return undefined
    } finally {
      try {
        await scope?.[Symbol.asyncDispose]?.()
      } catch {
        // 释放只读作用域不得让读取失败
      }
    }
  }

  if (presetId !== undefined) {
    const prompts = await readPreset(presetId)
    return prompts ? prompts.map((entry) => withPreset(entry, presetId)) : []
  }

  let rows: Array<{ id: string; isDefault?: boolean }> = []
  try {
    rows = (await presets?.remoteExportList?.())?.presets ?? []
  } catch {
    rows = []
  }
  if (rows.length === 0) return listRegisteredPrompts(systemPrompt, {})

  const defaultId = rows.find((row) => row.isDefault)?.id ?? rows[0]?.id ?? 'default'
  let base: PromptSectionView[] = []
  const extras: PresetCatalogSlice[] = []
  const seenPresets = new Set<string>()
  for (const row of rows) {
    if (seenPresets.has(row.id)) continue
    seenPresets.add(row.id)
    const isDefaultPreset = row.id === defaultId
    const prompts = await readPreset(
      row.id,
      isDefaultPreset
        ? undefined
        : (error) => {
            // 非默认预设组装失败只降级该切片：整表照常返回，用户仍能用默认
            // 预设的段与工具；记日志避免看起来“这个预设没有东西”。
            hostLogger.warn('preset.catalog_partial', '预设目录读取失败，已跳过该预设：' + row.id, {
              error,
            })
          },
    )
    if (!prompts) continue
    if (row.id === defaultId) base = prompts
    else extras.push({ id: row.id, prompts })
  }
  if (base.length === 0) {
    base = await listRegisteredPrompts(systemPrompt, {})
  }
  return mergeToolCatalogs({ id: defaultId, prompts: base }, extras)
}
