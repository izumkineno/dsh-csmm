/** 提示词段/上下文读取与组装辅助。 */

import { tokenEstimate } from '../shared/resolve'
import type { PromptSectionView } from '../shared/types'

/**
 * 合并多个预设目录里的工具定义，供配置集的工具白名单编辑器展示。
 *
 * 全局配置集的工具白名单跨会话、跨预设生效；只取默认预设会漏掉其它预设
 * 才会注册的工具。这里保留基础目录的段、上下文与工具，只把其余目录里的
 * 工具按名称追加；同名工具保留基础目录的定义。
 *
 * @param base - 默认预设的目录（段、上下文与工具）。
 * @param extras - 其余预设的目录。
 * @returns 基础目录 + 去重后的工具定义。
 */
export function mergeToolCatalogs(
  base: readonly PromptSectionView[],
  extras: readonly (readonly PromptSectionView[])[],
): PromptSectionView[] {
  const out = [...base]
  const seen = new Set<string>()
  for (const entry of out) if (entry.kind === 'tool') seen.add(entry.name)
  for (const catalog of extras) {
    for (const entry of catalog) {
      if (entry.kind !== 'tool' || seen.has(entry.name)) continue
      seen.add(entry.name)
      out.push(entry)
    }
  }
  return out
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
  if (!systemPrompt.assemble) return []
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
  const readPreset = async (id?: string): Promise<PromptSectionView[] | undefined> => {
    let scope: PresetCatalogScope | undefined
    try {
      if (!id) return undefined
      scope = await presets?.acquireScope?.(id)
    } catch {
      return undefined
    }
    try {
      return await listRegisteredPrompts(systemPrompt, scope ? { scope: scope.key } : {})
    } catch {
      return undefined
    } finally {
      try {
        await scope?.[Symbol.asyncDispose]?.()
      } catch {
        // 释放只读作用域不得让读取失败
      }
    }
  }

  if (presetId !== undefined) return (await readPreset(presetId)) ?? []

  let rows: Array<{ id: string; isDefault?: boolean }> = []
  try {
    rows = (await presets?.remoteExportList?.())?.presets ?? []
  } catch {
    rows = []
  }
  if (rows.length === 0) return listRegisteredPrompts(systemPrompt, {})

  const defaultId = rows.find((row) => row.isDefault)?.id ?? rows[0]?.id
  let base: PromptSectionView[] = []
  const extras: PromptSectionView[][] = []
  const seenPresets = new Set<string>()
  for (const row of rows) {
    if (seenPresets.has(row.id)) continue
    seenPresets.add(row.id)
    const prompts = await readPreset(row.id)
    if (!prompts) continue
    if (row.id === defaultId) base = prompts
    else extras.push(prompts)
  }
  if (base.length === 0) {
    try {
      base = await listRegisteredPrompts(systemPrompt, {})
    } catch {
      base = []
    }
  }
  return mergeToolCatalogs(base, extras)
}
