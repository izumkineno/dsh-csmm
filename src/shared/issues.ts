/** 全项目统一的错误/警告码目录：级别、HTTP 状态、用户提示与可重试性。 */

export type IssueSeverity = 'error' | 'warning' | 'info'

export interface IssueDefinition {
  readonly severity: IssueSeverity
  readonly httpStatus: number
  /** 面向用户的短句；技术细节由调用方放在 detail，不进入这里。 */
  readonly message: string
  readonly retryable: boolean
}

/**
 * 码值一旦发布就视为契约：改文案可以，改码值会破坏调用方与测试。
 * 新增码时同时补 docs/ERROR-CODES.md 与对应测试。
 */
const ISSUES = {
  E_APPLY: { severity: 'error', httpStatus: 500, message: '应用变更失败，请重试', retryable: true },
  E_DUP: {
    severity: 'error',
    httpStatus: 409,
    message: '存在重复项，请调整后重试',
    retryable: false,
  },
  E_HTTP: {
    severity: 'error',
    httpStatus: 502,
    message: '宿主请求失败，请检查连接后重试',
    retryable: true,
  },
  E_INTERNAL: {
    severity: 'error',
    httpStatus: 500,
    message: '宿主内部错误，请重试',
    retryable: true,
  },
  E_KIND: { severity: 'error', httpStatus: 400, message: '请求类型不受支持', retryable: false },
  E_LOCKED: {
    severity: 'error',
    httpStatus: 423,
    message: '存储锁被占用或残留；稍后重试，或到配置集页工具栏打开「存储锁」检查',
    retryable: true,
  },
  E_MCP_AUTH: {
    severity: 'error',
    httpStatus: 401,
    message: '认证失败：更新 Bearer 令牌或请求头后重试',
    retryable: false,
  },
  E_MCP_CANCELLED: { severity: 'error', httpStatus: 499, message: '操作已取消', retryable: true },
  E_MCP_INTERNAL: {
    severity: 'error',
    httpStatus: 500,
    message: '宿主内部错误：复制诊断信息后重试',
    retryable: true,
  },
  E_MCP_LIMIT: {
    severity: 'error',
    httpStatus: 413,
    message: '内容超过上限，已截断',
    retryable: false,
  },
  E_MCP_NOT_FOUND: {
    severity: 'error',
    httpStatus: 404,
    message: '服务器不存在：刷新列表',
    retryable: false,
  },
  E_MCP_SECRET: {
    severity: 'error',
    httpStatus: 400,
    message: '密钥缺失或不可读：回到编辑页重新保存密钥',
    retryable: false,
  },
  E_MCP_TIMEOUT: {
    severity: 'error',
    httpStatus: 504,
    message: '连接超时：检查网络、地址与服务器启动参数',
    retryable: true,
  },
  E_MCP_TRANSPORT: {
    severity: 'error',
    httpStatus: 502,
    message: '传输失败：无法建立或保持连接，请重试连接',
    retryable: true,
  },
  E_MCP_WORKSPACE_UNTRUSTED: {
    severity: 'error',
    httpStatus: 403,
    message: '工作区未信任：先信任工作区',
    retryable: false,
  },
  E_METHOD: { severity: 'error', httpStatus: 405, message: '请求方法不受支持', retryable: false },
  E_CONTENT_TYPE: {
    severity: 'error',
    httpStatus: 415,
    message: 'RPC 只接受 application/json 请求体',
    retryable: false,
  },
  E_NOT_FOUND: {
    severity: 'error',
    httpStatus: 404,
    message: '目标不存在请刷新',
    retryable: false,
  },
  E_ORIGIN: {
    severity: 'error',
    httpStatus: 403,
    message: '请求来源不受信任：RPC 只接受本机同源请求',
    retryable: false,
  },
  E_PARSE: { severity: 'error', httpStatus: 400, message: '无法解析请求或数据', retryable: false },
  E_PATH_ESCAPE: {
    severity: 'error',
    httpStatus: 403,
    message: '路径越界已拒绝',
    retryable: false,
  },
  E_PAYLOAD: {
    severity: 'error',
    httpStatus: 400,
    message: '请求参数不完整或不合法',
    retryable: false,
  },
  E_PROFILE: { severity: 'error', httpStatus: 400, message: '当前操作不受支持', retryable: false },
  E_PROTOCOL: {
    severity: 'error',
    httpStatus: 502,
    message: '宿主响应不完整请重试',
    retryable: true,
  },
  E_REVISION: { severity: 'error', httpStatus: 409, message: '数据已更新请重试', retryable: true },
  E_SCHEMA: {
    severity: 'error',
    httpStatus: 400,
    message: '数据格式不合法，请检查后重试',
    retryable: false,
  },
  E_SKILL_CONFLICT: {
    severity: 'error',
    httpStatus: 409,
    message: '源文件已在磁盘上变化请重新载入',
    retryable: true,
  },
  E_SKILL_ENCODING: {
    severity: 'error',
    httpStatus: 400,
    message: '文本不是合法的 UTF-8',
    retryable: false,
  },
  E_SKILL_TOO_LARGE: {
    severity: 'error',
    httpStatus: 400,
    message: '超过 800000 字节',
    retryable: false,
  },
  E_SOURCE_MISSING: {
    severity: 'error',
    httpStatus: 404,
    message: '目标不存在请刷新',
    retryable: false,
  },
  E_SOURCE_READONLY: {
    severity: 'error',
    httpStatus: 403,
    message: '来源只读不可写',
    retryable: false,
  },
  E_STATE: {
    severity: 'error',
    httpStatus: 409,
    message: '宿主状态未就绪，请刷新后重试',
    retryable: true,
  },
  E_TRUST: { severity: 'error', httpStatus: 403, message: '先信任工作区', retryable: false },
  E_UNEXPECTED: {
    severity: 'error',
    httpStatus: 500,
    message: '发生未预期错误，请重试',
    retryable: true,
  },
  E_UI_RENDER: {
    severity: 'error',
    httpStatus: 500,
    message: '界面渲染失败，请重试',
    retryable: true,
  },
  E_CLIENT_REGISTER: {
    severity: 'error',
    httpStatus: 500,
    message: '面板注册失败，请刷新页面',
    retryable: true,
  },
  E_CLIPBOARD: {
    severity: 'error',
    httpStatus: 500,
    message: '无法写入剪贴板，请检查浏览器权限',
    retryable: true,
  },
  E_WORKSPACE_UNTRUSTED: {
    severity: 'error',
    httpStatus: 403,
    message: '先信任工作区',
    retryable: false,
  },
  W_COPY: {
    severity: 'warning',
    httpStatus: 200,
    message: '没有可复制的生效内容',
    retryable: false,
  },
  W_DUP: {
    severity: 'warning',
    httpStatus: 200,
    message: '同名技能已存在，已跳过',
    retryable: false,
  },
  W_MCP_DISABLED: {
    severity: 'warning',
    httpStatus: 200,
    message: '服务器已停用，启用后才能探测',
    retryable: false,
  },
  W_PARSE: {
    severity: 'warning',
    httpStatus: 200,
    message: 'frontmatter 解析失败，已按正文显示',
    retryable: false,
  },
  W_SKILL_CONFLICT: {
    severity: 'warning',
    httpStatus: 200,
    message: '源文件已在磁盘上变化，已保留本地文本',
    retryable: false,
  },
  W_PARTIAL: {
    severity: 'warning',
    httpStatus: 200,
    message: '部分条目未完成，请查看明细',
    retryable: false,
  },
  W_TOOL: {
    severity: 'info',
    httpStatus: 200,
    message: '生效配置集限制了部分工具或技能',
    retryable: false,
  },
  W_TRUST: {
    severity: 'warning',
    httpStatus: 200,
    message: '工作区未受信任，当前处于受限模式',
    retryable: false,
  },
} as const satisfies Record<string, IssueDefinition>

export type IssueCode = keyof typeof ISSUES

/** 判断一个运行时字符串是否是已登记的码。 */
export function isIssueCode(value: unknown): value is IssueCode {
  return typeof value === 'string' && Object.hasOwn(ISSUES, value)
}

export function issueDefinition(code: IssueCode): IssueDefinition {
  return ISSUES[code]
}

export function issueHttpStatus(code: IssueCode): number {
  return ISSUES[code].httpStatus
}

/**
 * 统一用户提示：`<细节或目录文案>（CODE）`。
 * 细节已经带码时不重复追加；空细节回退到目录文案。
 */
export function issueMessage(code: IssueCode, detail?: string | null): string {
  const base = ISSUES[code].message
  const suffix = `（${code}）`
  const text = (detail ?? '').trim()
  if (!text || text === code) return base + suffix
  if (text.includes(suffix)) return text
  return text + suffix
}
