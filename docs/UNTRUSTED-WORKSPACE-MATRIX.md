# 未受信任工作区能力矩阵

DSH 插件只区分全局层与工作区层；工作区必须先由用户确认信任，才会被读入链。本文汇总四份 SOP 共用的判定，避免每个页面各写一套说法。

| 能力                       | 全局层   | 未受信任工作区                                                                                                 | 受信任工作区                                              |
| -------------------------- | -------- | -------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| 读取提示词/技能/MCP/配置集 | 可见     | 只读全局层；工作区定义不进入链路                                                                               | 工作区定义可见，同名覆盖全局                              |
| 新建或编辑工作区资源       | 不受影响 | 禁用；入口按钮置灰并说明原因                                                                                   | 允许                                                      |
| 写入 store / 保存配置集    | 允许     | 拒绝                                                                                                           | 允许                                                      |
| 探测工作区 MCP 服务器      | 不适用   | 不显示工作区服务器；若仍发起探测，宿主在所有传输上先返回 `E_MCP_WORKSPACE_UNTRUSTED`，不读 secrets、不启动进程 | 允许                                                      |
| DSH 技能源编辑             | 不适用   | 拒绝（`skillSourceSave` 返回 403）                                                                             | 仅当前工作区 project 来源的 `SKILL.md`，带 SHA 校验与备份 |
| 切换作用域                 | 允许     | 允许切到该作用域，但只读取全局层                                                                               | 允许                                                      |
| 取消信任                   | 不适用   | 不适用（本来就是未信任）                                                                                       | 顶栏「取消信任」；确认后写 `trusted: false` 并切回全局    |

证据与实现位置：

- 信任标志存于全局 `store.json` 的 `workspaces[].trusted`；判定函数是 `src/shared/resolve.ts` 的 `isTrustedWorkspace`，只认显式 `true`，无记录或字段缺失都返回 `false`。
- `src/host/materialize.ts` 的 `disabledPrompts`、`skillPolicyOff` 与 `effectiveView` 共用同一判定；未信任工作区的 `disabledPrompts` 不参与过滤。
- 未信任探测短路在 `src/host/mcp/probe.ts`（`untrustedProbeOutcome`），运行时在读取密钥前再次判断（`src/host/mcp/runtime.ts`）。
- UI 的未信任禁用与横幅在 `src/UI/app/AppShell.tsx` 与 `src/UI/app/TopBar.tsx`，四页各自按 `untrusted` 禁用入口并提供空态 CTA。UI 侧所有信任判断（Shell、作用域栏、四页、预览链与技能生效集）统一只认 `trusted === true`；无记录或未知工作区一律按未信任处理。
- 该信任只覆盖本插件的读取、注入、MCP 探测与技能源写入，不改变 DSH 原生 `AGENTS.md` 或项目技能注册。
