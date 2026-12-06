/** 提示词段/上下文读取与组装辅助。 */

import { tokenEstimate } from '../shared/resolve'
import type { PromptSectionView } from '../shared/types'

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
