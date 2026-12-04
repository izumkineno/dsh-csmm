# UI 迁移 parity 矩阵

> 本文件是 WP6.2 全量 parity 的唯一落点。WP2.2/G3 只填 M1–M9（MCP 页）；P/K/GR/V/X 各页在对应 G4/G5 后补齐。
> 状态：`pass` P0 通过；`p1` P1 通过/记录；`gap` 未覆盖，必须在 WP6.2 前处理；`n/a` 不适用。
> 证据列的命令均为 2026-12-02 实跑；截图在 `.omd/baseline/`，已记录字节数与 SHA-256。

## 范围与代码

- 旧行为取证：`src/UI/view/components/McpPane.tsx`、`src/UI/view/components/ItemList.tsx:221-283`、`src/UI/view/components/modals/ServerForm.tsx`、`src/UI/viewmodel/serverForm.ts`。
- 新实现：[McpPage.tsx](../../src/UI-next/features/mcp/McpPage.tsx)、[McpList.tsx](../../src/UI-next/features/mcp/McpList.tsx)、[McpDetail.tsx](../../src/UI-next/features/mcp/McpDetail.tsx)、[ServerFormModal.tsx](../../src/UI-next/features/mcp/ServerFormModal.tsx)、[ToolPicker.tsx](../../src/UI-next/features/mcp/ToolPicker.tsx)、[serverForm.ts](../../src/UI-next/features/mcp/serverForm.ts)、[selectors.ts](../../src/UI-next/features/mcp/selectors.ts)、[commands.ts](../../src/UI-next/features/mcp/commands.ts)。
- 新测试：[McpPage.test.tsx](../../tests/UI-next/features/mcp/McpPage.test.tsx)、[serverForm.test.ts](../../tests/UI-next/features/mcp/serverForm.test.ts)、[commands.test.ts](../../tests/UI-next/features/mcp/commands.test.ts)、[selectors.test.ts](../../tests/UI-next/features/mcp/selectors.test.ts)。
- 测试基线：`npm run test:next` = 31 files / 127 tests；`npm run typecheck`、`npm run lint` exit 0。

## M1–M9

| ID  | 旧行为                                                                        | 新实现                                                                                                                     | 状态 | 验证方式与证据                                                                                                                                                                                                                                                                                                                    |
| --- | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1  | 全局/工作区分组；搜索；状态点；工具数；传输/作用域标记                        | `ResourceListShell` + `McpRow`；本层在前、工作区继承组追加；`StatusTag`、传输、`on/total 工具`、地址、继承标签             | pass | `selectors.test.ts` 5 条（分组/过滤/按名选中/工具计数/地址回退）；`McpPage.test.tsx` 列表+搜索+详情；截图 `next-wp22-old-mcp.png`（123,199 B，sha256 `49d57cc4…6a48`）与 `next-wp22-new-mcp.png`（63,436 B，sha256 `31db7b44…baacd`）                                                                                             |
| M2  | 新建：名称格式/重复、stdio/http 必填、env/header 键值、超时；保存后刷新       | `ServerFormModal` + `serverForm.ts`；`MCP_NAME_RE=/^[A-Za-z0-9_-]{1,32}$/`；`mcp.save` 经写队列；密钥只进 `secrets`        | pass | `serverForm.test.ts` 9 条（默认值、名称重复/改名、stdio/http 必填、键重复、重连窗口、secrets 删除/保留）；`commands.test.ts` 4 条（secrets 不出现在 server JSON）；真实 store 由旧 UI 建 `pilot-compare` 后，新 UI 正确读取并展示；新 UI 新建保存由 RTL 覆盖；截图 `next-wp22-modal-dark.png`（84,701 B，sha256 `6ede88c1…04d8`） |
| M3  | 编辑回填；名称锁定；Bearer 令牌不回显；取消不写                               | `serverFormFrom` + 编辑模式；名称 input `disabled`；令牌留空表示保留；保存走队列，取消只关闭                               | pass | `serverForm.test.ts` 的 `serverFormFrom` 用例（oauth 优先、Authorization 去重、空值保留旧密钥）；`McpPage.test.tsx` “edits a server through the modal”；真实浏览器编辑 Modal 名称 input `disabled=true`                                                                                                                           |
| M4  | 删除确认；删除本层定义清同 scope 分组引用；继承定义改为本层停用；失败保留详情 | `useConfirm` + `deleteServerCommand` → `mcp.delete`；继承服务器文案“停用”但同一命令由宿主转本层停用；失败 toast 且不清选中 | pass | `McpPage.test.tsx` 删除确认、继承服务器“停用”、删除失败保留 server 3 条；confirm 实测 x=551 y=292 w=416 h=135，z-index 2000，mask `rgba(0,0,0,0.45)`                                                                                                                                                                              |
| M5  | 测试连接返回状态/工具/消息；只更新展示，不写配置                              | `host.testConnection` → `mcp/tested`（`updateServer:false`）；`Alert`/`Tag` 呈现                                           | p1   | `McpPage.test.tsx` “tests a connection and reports the result in the detail pane”；该用例断言未发写命令，连接结果只进测试状态；M5 是 P1 行，G3 不要求，本次记录为通过；最终 P1 签字留 WP6.2                                                                                                                                       |
| M6  | 宿主不可达显示错误与重试，不显示假数据                                        | `ResourceListShell` 的 `error` 优先分支；`Alert` + 重试                                                                    | pass | `McpPage.test.tsx` “shows loading, then an error with retry, then recovers”；`ResourceListShell.test.tsx` 错误/重试；`npm run test:next` 31 files/127 tests                                                                                                                                                                       |
| M7  | 工具选择：搜索、全选、清空、勾选、保存；写回工具列表                          | `ToolPicker`；搜索、全选当前结果、全部不选、勾选、保存；保存走 `mcp.tools`                                                 | pass | `McpPage.test.tsx` “saves tool selection from the picker”；`selectors.test.ts` 工具搜索/计数；RTL 在 320 窄宽覆盖抽屉；真实 320 时按钮 disabled（未连接/0 tools），由 RTL 补足                                                                                                                                                    |
| M8  | 启停开关；继承服务器先复制到当前 scope 再取反                                 | `mcp.toggle` → 宿主 `localServer`；开关 `aria-label` 随状态变“启用/停用服务器”                                             | pass | `McpPage.test.tsx` “toggles a server”；`commands.test.ts` toggle；真实探针点击后 `aria-checked=false`                                                                                                                                                                                                                             |
| M9  | 加载/错误/空态；列表骨架与空提示                                              | `ResourceListShell` 三态；错误优先、Skeleton、`EmptyState`                                                                 | pass | `McpPage.test.tsx` 空态、加载、错误重试；`ResourceListShell.test.tsx` 搜索清空恢复折叠；截图 `next-wp22-narrow-320-list.png` 320 列表（1 行 pilot-compare，67,936 B，sha256 `f40cea61…eeb`）                                                                                                                                      |

## G3 之外的待办（WP6.2 前必须处理）

以下行为不在 M1–M9，不能因为 G3 通过就认为 MCP 页 parity 已全量：

| 项                   | 旧 UI 行为                                 | 当前状态                      | 计划                                                  |
| -------------------- | ------------------------------------------ | ----------------------------- | ----------------------------------------------------- |
| OAuth 登录/刷新/断开 | 详情提供 OAuth 操作与状态                  | pass（S5）                    | `McpDetail` 登录/断开、`toggleOAuthCommand`；RTL 覆盖 |
| 重启连接/进程态      | 连接后显示重启、常驻进程提示               | pass（S5，文案反馈）          | `McpDetail` 重启连接、只 toast 不调 host；RTL 覆盖    |
| 查看原文/复制配置    | 详情可查看服务器原文并复制                 | pass（S5）                    | `maskedServerDefinition` 脱敏、Modal + 复制；RTL 覆盖 |
| 配对段/配置集归属    | 详情显示被哪些配置集包含、可在配置集内编辑 | pass（S5）                    | 归属列表 + `groups/focusItem` 跳 manage；RTL 覆盖     |
| 工具选择生效方式     | 旧 UI 勾选可能即时写入                     | 新 UI 草稿+保存（spec 6.8.4） | 属有意差异，WP6.2 记录                                |

## 结论

M1–M9 的 P0 行全部通过，M5（P1）记录为通过；未发现 P0 级阻断。G3 通过；WP6.2 S5 已补齐上表 OAuth/重启/原文/配置集归属 4 项 gap，工具选择草稿+保存为有意差异。MCP 页的全量 parity 可在 WP6.2 重新签字。
