/** 把宿主错误码翻译成用户可执行的下一步；未知错误保留原文并附 code。 */
const KNOWN: Record<string, string> = {
  E_REVISION: '数据已更新请重试',
  E_LOCKED: '存储锁被占用或残留；稍后重试，或打开顶部「存储锁」检查',
  E_TRUST: '先信任工作区',
  E_WORKSPACE_UNTRUSTED: '先信任工作区',
  E_SKILL_CONFLICT: '源文件已在磁盘上变化请重新载入',
  E_PATH_ESCAPE: '路径越界已拒绝',
  E_SOURCE_READONLY: '来源只读不可写',
  E_SKILL_TOO_LARGE: '超过 800000 字节',
  E_NOT_FOUND: '目标不存在请刷新',
  E_SOURCE_MISSING: '目标不存在请刷新',
  E_PROTOCOL: '宿主响应不完整请重试',
}

function rawText(error: unknown): string {
  if (typeof error === 'string') return error
  if (error && typeof error === 'object') {
    const record = error as { message?: unknown; error?: unknown }
    if (typeof record.message === 'string') return record.message
    if (typeof record.error === 'string') return record.error
  }
  return error == null ? '' : String(error)
}

function errorCode(error: unknown): string | null {
  if (error && typeof error === 'object') {
    const code = (error as { code?: unknown }).code
    if (typeof code === 'string' && code.trim()) return code.trim()
  }
  const match = /\b(E_[A-Z][A-Z0-9_]*)\b/.exec(rawText(error))
  return match ? match[1] : null
}

export function formatHostError(error: unknown): string {
  const raw = rawText(error).trim()
  const code = errorCode(error)
  if (!code) return raw || '未知错误'
  const phrase = KNOWN[code]
  if (!phrase) {
    if (raw === code) return code
    if (raw.endsWith('（' + code + '）')) return raw
    return raw ? raw + '（' + code + '）' : code
  }
  return phrase + '（' + code + '）'
}
