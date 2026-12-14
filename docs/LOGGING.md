# 日志规范

宿主、浏览器传输层与 UI 共用一套 JSON 行日志。日志是诊断通道，不是用户提示通道；用户提示统一走 [ERROR-CODES.md](ERROR-CODES.md)。

## 输出形态

每行一个 JSON 对象，字段固定，按需附加：

~~~json
{
  "time": "2026-12-06T08:00:00.000Z",
  "level": "error",
  "service": "dsh-csmm-host",
  "event": "mcp.probe_failed",
  "message": "MCP 探测失败",
  "code": "E_MCP_TIMEOUT",
  "scope": "workspace:w1",
  "context": { "server": "github" },
  "details": { "latencyMs": 30000 },
  "error": {
    "name": "McpRuntimeError",
    "message": "连接超时：检查网络、地址与服务器启动参数（E_MCP_TIMEOUT）",
    "code": "E_MCP_TIMEOUT",
    "stack": "…",
    "detail": "connect ETIMEDOUT"
  }
}
~~~

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| time | 是 | ISO 8601 UTC；由 logger 生成 |
| level | 是 | debug / info / warn / error |
| service | 是 | dsh-csmm-host / dsh-csmm-client / dsh-csmm-ui |
| event | 是 | 稳定事件名，domain.action，如 mcp.command_failed |
| message | 是 | 中文短句；不得含密钥 |
| code | error 必填 | 已登记的 IssueCode；无码错误自动补 E_UNEXPECTED |
| scope | 否 | global 或 workspace:<id> |
| context | 否 | 低基数字段（组件、服务器名、槽位名等）；子 logger 合并 |
| details | 否 | 高基数或结构化诊断信息 |
| error | 否 | 序列化异常：name/message/code/stack/detail/cause |

## 级别

- debug：开发期细节，默认不用于生产排查。
- info：生命周期与状态变化，如目录加载完成。
- warn：可降级但需要关注的失败。
- error：请求失败、注册失败、渲染失败；必须带码。

## 事件命名

使用小写 domain.action，domain 稳定、action 用过去式或失败语义：

- mcp.runtime_unavailable
- mcp.command_failed
- mcp.docs_load_failed
- agent.register_failed
- agent.tool_names_unavailable
- agent.skill_shadow_unverified
- client.slot_register_failed
- ui.render_failed

不要用自由文本当事件名；不要按用户输入生成事件名。

### 事件：agent.skill_shadow_unverified

停用技能影子注册后回读目录失败或为空时触发（`W_PARTIAL`）：影子可能没压过原件，
“已停用”只是看起来生效。生产装配有两条路径，都由 `src/host/index.ts` 注入回调上报。

| 字段 | 值 | 说明 |
| --- | --- | --- |
| level | warn | 可降级但需要关注；不阻断请求 |
| service | dsh-csmm-host | 宿主进程 |
| event | agent.skill_shadow_unverified | 稳定事件名 |
| message | `<detail>（W_PARTIAL）` | detail 含失败阶段与原因，如 `读取 DSH 技能目录失败，停用策略未注册：<error>` / `停用技能影子注册后回读目录失败，停用可能未生效：<error>` / `停用技能影子注册后回读目录为空，无法确认停用已生效` |
| context.trigger | agent/created、skill.refresh | 新建 agent 装配、或提交策略后的重注册；缺少该字段说明调用方未注入回调，走的是 `src/host/materialize.ts` 兜底日志（生产装配不会出现） |
| code | 无 | 事件不带 code 字段，`W_PARTIAL` 只出现在 message 里 |

该事件**只有宿主日志出口**：UI 没有 toast、横幅或面板项，用户不会在界面上看到它；
排查时读宿主 stderr 的 JSON 行。`String(error)` 只保留错误的文本表示，密钥仍按下方
统一规则脱敏。

## 脱敏

- 键名命中 token / secret / password / authorization / api_key / cookie / headers / env 时，值整体替换为 [redacted]。
- Bearer <token> 文本会被替换为 Bearer [redacted]。
- 字符串最长保留 4000 字符；对象递归深度上限 6，循环引用记为 [circular]。
- 密钥只写 secrets.json（0600）；日志、store、快照都不得出现密钥值。
- 日志 sink 自身异常会被吞掉，不得让日志失败拖垮请求。

## 使用

宿主：

~~~ts
import { hostLogger } from './logger'

hostLogger.error('mcp.command_failed', 'MCP 运行时命令失败', { error })
~~~

UI：

~~~ts
import { uiLogger } from '../shared/lib/logger'

uiLogger.error('ui.render_failed', '面板区域渲染失败', {
  code: 'E_UI_RENDER',
  error,
  details: { componentStack: info.componentStack ?? '' },
})
~~~

子 logger 与级别：

~~~ts
const log = hostLogger.child({ feature: 'mcp' })
log.warn('probe.slow', '探测耗时偏高', { details: { latencyMs: 1200 } })
~~~

createLogger({ minLevel: 'warn' }) 可抑制低级别日志；sink 由调用方注入，测试用数组收集。

## 与 OpenTelemetry 的对应

| 本规范 | OTel Logs Data Model |
| --- | --- |
| time | Timestamp |
| level | SeverityText / SeverityNumber |
| service | Resource service.name |
| event | EventName |
| message | Body |
| code / context / details | Attributes |
| error.name/message/stack | exception.type / exception.message / exception.stacktrace |

当前不引入 OTel SDK 或 pino；需要接入时保持同一字段名，把 sink 换成 OTel exporter 即可。

## 验证

~~~bash
npm run test:host    # tests/shared/logger.test.ts
npm run typecheck
~~~
