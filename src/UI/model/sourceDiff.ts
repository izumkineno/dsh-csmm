import { byteLengthUtf8 } from '../../shared/skillMarkdown'

/** 保存前的行级与字节变化摘要。 */
export interface SourceDiffSummary {
  added: number
  removed: number
  bytesBefore: number
  bytesAfter: number
  byteDelta: number
}

function splitLines(text: string): string[] {
  const normalized = text.replace(/\r\n?/g, '\n')
  if (!normalized) return []
  const lines = normalized.split('\n')
  if (lines[lines.length - 1] === '') lines.pop()
  return lines
}

/**
 * 按行多重集比较两个源文件；CRLF 与独立 CR 都按 LF 计算行，字节数仍按原始文本统计。
 */
export function sourceDiffSummary(before: string, after: string): SourceDiffSummary {
  const beforeLines = splitLines(before)
  const afterLines = splitLines(after)
  const counts = new Map<string, number>()
  for (const line of beforeLines) counts.set(line, (counts.get(line) ?? 0) + 1)
  let added = 0
  for (const line of afterLines) {
    const count = counts.get(line) ?? 0
    if (count > 0) counts.set(line, count - 1)
    else added += 1
  }
  let removed = 0
  for (const count of counts.values()) removed += count
  const bytesBefore = byteLengthUtf8(before)
  const bytesAfter = byteLengthUtf8(after)
  return { added, removed, bytesBefore, bytesAfter, byteDelta: bytesAfter - bytesBefore }
}
