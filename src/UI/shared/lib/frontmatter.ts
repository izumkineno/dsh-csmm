/** 解析与序列化 Markdown frontmatter。 */

export type FrontmatterValue = string | boolean | number | string[]

export type FrontmatterData = Record<string, FrontmatterValue>

export interface FrontmatterSuccess {
  ok: true
  present: boolean
  data: FrontmatterData
  body: string
}

export interface FrontmatterFailure {
  ok: false
  present: true
  data: FrontmatterData
  body: string
  error: string
}

export type FrontmatterResult = FrontmatterSuccess | FrontmatterFailure

type ParsedValue = { ok: true; value: FrontmatterValue } | { ok: false; error: string }

function unquote(raw: string): string {
  const value = raw.trim()
  if (value.length < 2) return value
  const first = value[0]
  const last = value[value.length - 1]
  if (first === '"' && last === '"') {
    return value.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\')
  }
  if (first === "'" && last === "'") {
    return value.slice(1, -1).replace(/''/g, "'")
  }
  return value
}

function parseArray(raw: string, lineNumber: number): ParsedValue {
  if (!raw.endsWith(']')) {
    return { ok: false, error: `第 ${lineNumber} 行数组未闭合` }
  }
  const inner = raw.slice(1, -1)
  const parts: string[] = []
  let current = ''
  let quote: '"' | "'" | null = null
  for (let index = 0; index < inner.length; index += 1) {
    const char = inner[index]
    if (quote) {
      current += char
      if (char === quote && inner[index - 1] !== '\\') quote = null
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      current += char
      continue
    }
    if (char === ',') {
      parts.push(current)
      current = ''
      continue
    }
    current += char
  }
  if (quote) return { ok: false, error: `第 ${lineNumber} 行数组引号未闭合` }
  parts.push(current)
  return {
    ok: true,
    value: parts.map((part) => unquote(part)).filter((part) => part.length > 0),
  }
}

function parseValue(raw: string, lineNumber: number): ParsedValue {
  const value = raw.trim()
  if (value === '') return { ok: true, value: '' }
  if (value.startsWith('[')) return parseArray(value, lineNumber)
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return { ok: true, value: unquote(value) }
  }
  if (/^(true|false)$/i.test(value)) {
    return { ok: true, value: value.toLowerCase() === 'true' }
  }
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value)) {
    return { ok: true, value: Number(value) }
  }
  return { ok: true, value }
}

function failure(text: string, error: string): FrontmatterFailure {
  return { ok: false, present: true, data: {}, body: text, error }
}

/**
 * 解析展示用 frontmatter。只接受文件开头以 --- 包围的块，支持字符串、数字、布尔与
 * 方括号数组；解析失败时 body 保留整段原文，由 MarkdownView 渲染提示。
 */
export function parseFrontmatter(text: string): FrontmatterResult {
  const source = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const lines = source.split('\n')
  if (lines[0]?.trim() !== '---') {
    return { ok: true, present: false, data: {}, body: source }
  }

  let close = -1
  for (let index = 1; index < lines.length; index += 1) {
    if (lines[index].trim() === '---') {
      close = index
      break
    }
  }
  if (close === -1) {
    return failure(source, 'frontmatter 未闭合（缺少结束的 ---）')
  }

  const data: FrontmatterData = {}
  for (let index = 1; index < close; index += 1) {
    const line = lines[index]
    if (line.trim() === '' || line.trim().startsWith('#')) continue
    const match = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line)
    if (!match) {
      return failure(source, `第 ${index + 1} 行不是 key: value`)
    }
    const parsed = parseValue(match[2], index + 1)
    if (!parsed.ok) return failure(source, parsed.error)
    data[match[1]] = parsed.value
  }

  return {
    ok: true,
    present: true,
    data,
    body: lines
      .slice(close + 1)
      .join('\n')
      .replace(/^\n/, ''),
  }
}
