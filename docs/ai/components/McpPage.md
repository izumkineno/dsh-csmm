# McpPage

MCP 配置管理器（v4 收窄版）。只做配置、真实探测与工具白名单；不呈现资源、提示词、OAuth、运行日志，也不执行工具调用。

页内快照刷新与 Shell 共用 `usePanelNavigation`，迟到的成功和失败结果均不更新界面。

## 路径与导出

- 页面：`src/UI/features/mcp/McpPage.tsx`，具名导出 `McpPage`，无 props。
- 列表行：`McpList.tsx`，导出 `McpRow`。
- 详情：`McpDetail.tsx`，导出 `McpDetail`。
- 状态卡：`McpStatusCard.tsx`，导出 `McpStatusCard`。
- 探测面板：`ProbePanel.tsx`，导出 `ProbePanel`。
- 工具管理：`McpTools.tsx`，导出 `McpTools`。
- 表单：`ServerFormModal.tsx`，导出 `ServerFormModal`。
- 纯函数：`serverForm.ts`（表单模型与校验）、`selectors.ts`（分组/选中/工具/健康/探测）、`scope.ts`（serverKey 作用域辅助）、`commands.ts`（CommandInput 构造与脱敏）、`errors.ts`（错误码文案）、`hostStatus.ts`（宿主 MCP 状态文案与颜色）。
- 页面状态：`state.ts` 的 `McpState`、`createInitialMcpState`；action 定义在 `src/UI/app/state/types.ts`，reducer 分支在 `src/UI/app/state/reducer.ts`。

## 职责

- 管理全局与工作区两个作用域的 MCP 服务器：列表、搜索、新建、编辑、启停、删除、查看脱敏原文、跳转所属配置集。
- 通过宿主 `testConnection` 做真实短连接探测：连接 → 初始化 → `tools/list`，展示健康状态、最近探测时间、工具数与脱敏后的失败原因。
- 维护工具白名单：工具名与描述来自最近一次真实探测；勾选写回 `tools[].on`，保存走 `mcp.tools`。
- 列表与详情默认只显示脱敏地址：`serverAddress` 对 HTTP 调用 `maskedUrl`，账号、密码与敏感 query 值均为 `***`；原始地址只出现在明确的“查看原文”入口，且该入口同样脱敏。
- 顶部「DSH 宿主 MCP」只读区：数据来自快照 `dshMcpServers`，宿主侧合并两个来源——`ctx.mcpManager.list()` 与 Loader 中 `name === '@deepseek-ai/dsh-mcp-client'` 的插件条目（disabled 也列出，`source === 'plugin'` 时标「插件」）；名称、`configured === false` 的「已移除」标记与连接状态照旧展示；`loaded`/`configured`/`disabled` 等状态文案用 `hostMcpStateLabel/Color`，`failed` 的 `error` 放 Tooltip。空态为“未发现已配置或注册的 MCP 服务器。”

不做：资源与资源模板、提示词、OAuth/DCR/PKCE、旧 HTTP+SSE、`tools/call` 执行、常驻会话/自动重连、运行日志、catalog 三页签。这些契约已在 v4 移除，页面与 state 不再引用。

## 身份：serverKey

`serverKey(server, name)` 来自 `src/shared/types.ts`：

- 全局：`global:<name>`
- 工作区：`workspace:<wsId>:<name>`

同一作用域内名称唯一，但全局与工作区可以同名，因此**列表 key、选中态、工具草稿、探测状态、表单回填全部以 serverKey 为键**，不以 name 为键。

- 列表同时渲染 `global:shared` 与 `workspace:w1:shared`，来源徽标分别为 `全局`/`工作区`。
- 写命令（`mcp.toggle`、`mcp.delete`、`mcp.tools`、`mcp.save`）始终携带记录自身的作用域（`scopeOf(entry)`）；编辑继承记录仍写全局，只有显式“复制到工作区”才写入当前工作区。
- 探测结果按 serverKey 存储；requestId 不匹配、作用域切换后的迟到结果由 reducer 丢弃，toast 再用作用域签名守卫一次。
- 配置版本守卫：每次请求探测时同时记下 `probeEpoch[key]` 与 `serverConfigSignature(entry)`；响应到达后若当前配置已变（epoch 递增或签名不同），派发 `mcp/testDropped` 丢弃结果、不写 probes、不清 stale，页面回到“未探测”。宿主侧同样按 `pendingEpoch` 复用/作废旧 promise，旧探测完成不会覆盖新配置的 health。

## Props

| 组件              | 名称                                              | 类型                                        | 必填 | 语义                                |
| ----------------- | ------------------------------------------------- | ------------------------------------------- | ---- | ----------------------------------- |
| `McpRow`          | entry                                             | McpServerEntry                              | 是   | 行服务器（含 serverKey 与健康快照） |
| `McpRow`          | scope                                             | Scope                                       | 是   | 视图作用域，用于标记继承            |
| `McpRow`          | probe                                             | ProbeEntry                                  | 否   | 最近一次探测结果，覆盖健康徽标      |
| `McpRow`          | testing                                           | boolean                                     | 否   | 探测中，徽标显示“探测中”            |
| `McpRow`          | selected                                          | boolean                                     | 是   | 当前选中态                          |
| `McpRow`          | onSelect                                          | (key: string) => void                       | 是   | 按 serverKey 选中                   |
| `McpRow`          | actions                                           | ReactNode                                   | 是   | 行内探测/编辑动作                   |
| `McpDetail`       | entry                                             | McpServerEntry                              | 是   | 详情主体                            |
| `McpDetail`       | scope                                             | Scope                                       | 是   | 判断本层/继承                       |
| `McpDetail`       | tools                                             | ToolRecord[]                                | 是   | 工具草稿或已保存白名单              |
| `McpDetail`       | probe                                             | ProbeEntry                                  | 否   | 最近一次探测                        |
| `McpDetail`       | testing                                           | boolean                                     | 是   | 探测按钮 loading                    |
| `McpDetail`       | toolQuery / toolDirty / savingTools               | string / boolean / boolean                  | 是   | 工具区搜索、脏标记、保存中          |
| `McpDetail`       | onEdit/onCopyToWorkspace/onToggle/onDelete/onTest | () => void                                  | 是   | 详情动作                            |
| `McpDetail`       | onToolQueryChange/onToolsChange/onSaveTools       | 函数                                        | 是   | 工具区动作                          |
| `McpDetail`       | groups                                            | GroupRecord[]                               | 是   | 引用该服务器的配置集                |
| `McpDetail`       | onFocusGroup                                      | (group: GroupRecord) => void                | 是   | 跳转配置集                          |
| `McpStatusCard`   | entry                                             | McpServerEntry                              | 是   | 健康快照回退值                      |
| `McpStatusCard`   | probe / testing                                   | ProbeEntry / boolean                        | 否   | 最近探测覆盖与探测中态              |
| `ProbePanel`      | entry                                             | McpServerEntry                              | 是   | 当前服务器                          |
| `ProbePanel`      | probe                                             | ProbeEntry                                  | 否   | 本次探测结果                        |
| `ProbePanel`      | testing                                           | boolean                                     | 是   | 显示“正在探测”                      |
| `ProbePanel`      | onTest                                            | () => void                                  | 是   | 重试探测                            |
| `McpTools`        | entry                                             | McpServerEntry                              | 是   | 持久化白名单来源                    |
| `McpTools`        | probe / testing                                   | ProbeEntry / boolean                        | 否   | 发现工具与加载态                    |
| `McpTools`        | tools / toolQuery / toolDirty / savingTools       | 见类型                                      | 是   | 草稿、搜索、脏标记、保存中          |
| `McpTools`        | onToolQueryChange/onToolsChange/onSaveTools       | 函数                                        | 是   | 搜索、勾选、保存                    |
| `ServerFormModal` | open                                              | boolean                                     | 是   | 是否显示                            |
| `ServerFormModal` | base                                              | McpServerRecord \| null                     | 是   | null 为新建，否则编辑/复制          |
| `ServerFormModal` | existingNames                                     | string[]                                    | 是   | 同作用域名称重复校验                |
| `ServerFormModal` | onCancel                                          | () => void                                  | 是   | 关闭                                |
| `ServerFormModal` | onSubmit                                          | (values: ServerFormValues) => Promise<void> | 是   | 校验通过后保存                      |

## State / 副作用

- `McpState`：`selectedKey`、`query`、`toolDrafts`/`toolQueries`/`filterDirty`（均以 serverKey 为键）、`testing`（serverKey → requestId）、`probes`（serverKey → {requestId, at, outcome}）、`form`。
- MCP 相关 action：`mcp/queryChanged`、`mcp/selected`、`mcp/formOpened|formClosed`、`mcp/toolQueryChanged`、`mcp/toolToggled|toolDraftLoaded|toolDraftChanged|toolsSaved`、`mcp/testingStarted|mcp/tested`。
- 状态卡健康视图由 `healthState(entry, probe, testing)` 派生：停用 → disabled；探测中 → probing；有本次探测 → connected 映射 ready、timeout/auth/error 映射 error 并带上 `lastError`、`lastProbeAt` 与 `toolCount`；否则回退 bootstrap 的 `entry.health`。徽标文案固定为“已停用 / 未探测 / 探测中 / 可用 / 失败”。
- 测试连接：`test(entry)` 先按 `enabled === false` 拦截（toast“服务器已停用，启用后才能探测”，行按钮与详情按钮同时 disabled），再捕获 `probeEpoch[key]` 与配置签名、派发 `mcp/testingStarted`，调用 `host.testConnection(entry)`（PanelHost 唯一 MCP 方法）；成功与异常都先经 `configStillCurrent()`（epoch 与当前 entriesRef 配置签名一致）判断，失效则 `mcp/testDropped` 并 return，否则派发 `mcp/tested`。reducer 只在 `testing[key] === requestId` 时写入，作用域切换后迟到结果被丢弃；异常折叠成 `E_MCP_INTERNAL` 的失败 outcome。
- 未受信任工作区：`scope.kind === 'workspace' && workspace.trusted === false` 时新建按钮禁用并给出 title；行内探测仍由宿主返回 `E_MCP_WORKSPACE_UNTRUSTED`（先信任工作区），页面展示该 toast，不伪造成功。
- 探测结果失效：`mcp.save`、`mcp.toggle`、`mcp.delete` 成功后，`markProbeStale` 把该 serverKey 的旧 probe 从展示层隔离并递增 `probeEpoch`；in-flight 请求返回时会被 `configStillCurrent()` 丢弃，只有按当前配置重新探测完成才恢复。避免旧 pending 完成时把旧 tools/health 盖回新配置。列表行与详情共用同一 overlay。
- 工具区：`McpTools` 把已保存白名单与最近探测到的工具合并展示（名称 + 描述），搜索匹配名称或描述；勾选只改草稿，`保存工具选择` 经 `mcp.tools` 全量写回。关闭未持久化的探测新增项会从草稿移除；持久化项保留为 off 墓碑。空列表、未探测、探测失败、加载中各有独立文案。
- 写操作全部走 `useCommandQueue().run([...])`：`mcp.save`、`mcp.toggle`、`mcp.delete`、`mcp.tools`。保存/启停/删除使用记录自身作用域；编辑缺陷/继承记录写全局；`复制到工作区` 以 create 模式打开表单并写当前工作区。
- 删除：继承记录会明确提示删除的是全局定义（含已保存密钥）；本层记录提示本层定义与密钥都会被删除。确认后发 `mcp.delete`；不修改配置集成员。删除当前选中项后关闭抽屉、清空选中并请求主区回焦（`ui/focusRequested`）。
- 表单：transport 仅 `stdio` 与 `http`；`stdio` 填命令/参数/工作目录/env 键值，`http` 填地址/auth(`none`|`bearer`)/headers 键值。密钥值只进 secrets 补丁，不回显、不写入记录。名称保存后锁定，规则 `/^[A-Za-z0-9_-]{1,32}$/`。
- 表单弹窗：`ServerFormModal` 以初始 `serverFormFrom(base)` / `defaultServerForm()` 做 JSON 脏检查；有改动时取消（按钮、Escape、遮罩）走“放弃未保存的修改？”确认，遮罩默认不可关闭，提交中禁用关闭。
- 启停：成功用 `toast.undo` 提供撤销；撤销再次发 `mcp.toggle` 并把该 key 的 probe 标 stale。
- 零工具：探测 `connected` 但 `toolCount === 0` 时 `ProbePanel` 用 warning 而非 success，提示确认服务器已启用工具或检查启动参数。
- 脱敏原文：`maskedServerDefinition` 只输出配置与键名；URL userinfo 与敏感 query 值替换为 `***`，env/headers 不输出值；复制走 `useCopy`。
- 窄宽：`useNarrowPanel(1023)` 以页面容器宽度判定，页根写 `data-narrow`；窄宽时详情进入 `PanelDrawer`（标题“服务器详情”，420），宽屏为右侧内联详情。抽屉只在点击服务器行或保存/新建后显式打开，切页签/首次渲染不自动弹出。
- 焦点：打开新建/编辑前记录 `document.activeElement`，弹层全部关闭后归还焦点。
- 宿主只读区不参与 `selectedKey`、探测或工具草稿：没有 serverKey、不可编辑、不进配置集勾选；宿主新增/移除服务器只随快照刷新。
- “重新加载本页”先 `host.load(scope, root)` 再 `host.snapshot()`，派发 `bootstrap/loading|loaded|failed`；无渲染期 RPC，也不轮询健康状态。

## 依赖

- antd 6：`Button`、`Space`、`Typography`、`Alert`、`Descriptions`、`Switch`、`Modal`、`Form`、`Input`/`Input.Search`、`Select`、`Checkbox`、`Collapse`、`Empty`、`Pagination`、`Spin`、`Tag`。
- 共享 UI：`ResourceListShell`、`PanelDrawer`、`EntityRow`、`DetailHeader`、`StatusTag`、`EmptyState`、`IconButton`、`KeyValueEditor`；hooks：`useCommandQueue`、`useConfirm`、`useToast`、`useCopy`、`useNarrowPanel`。
- 传输：`src/UI/data/host.ts` 的 `PanelHost.load/snapshot/testConnection`；不直接 `fetch`。
- 类型：`src/shared/types.ts` 的 `McpServerEntry`、`McpProbeOutcome`、`McpHealthState`、`McpServerRecord`、`ToolRecord`、`GroupRecord`、`CommandInput`、`serverKey`。

## 用法

```tsx
<AppProviders host={host}>
  <McpPage />
</AppProviders>
```

纯函数可独立复用：

```ts
const issues = validateServerForm(values, existingNames, base?.name ?? null)
const command = saveServerCommand(values, base, scopeOf(entry))
const badge = healthBadge(healthState(entry, probe, testing))
```

## 禁忌

- 不以 name 作为列表 key、选中键或探测状态键；同名服务器必须靠 serverKey 区分。
- 不伪造连接状态：未探测显示“未探测”，探测失败显示原因与错误码，绝不显示“已连接”。
- 不把停用服务器送去探测；停用即跳过探测并在按钮上给出提示。
- 不把工具描述写死或从宿主外猜测；描述只能来自最近一次真实探测。
- 不把宿主 MCP 列表混进可勾选列表：它们由宿主注入工具，只读展示；也不要为它伪造 serverKey 或探测状态。Loader 来源只读条目（含 disabled）同样只展示，不写回 store。
- 不恢复资源、提示词、OAuth、日志、`tools/call` 等已删除契约，也不新造自研弹窗/表格交互原语。
- 不让密钥进入记录、快照或日志；原文只显示键名与脱敏地址。
- 不在页面里直接拼 RPC 或绕过 `useCommandQueue`；所有写都必须经过单例队列。
- 写命令不得使用当前视图作用域代替记录自身作用域。

## 测试

- `tests/UI/features/mcp/serverForm.test.ts`（10 条）：默认值、名称规则与重复、编辑回填不回显密钥、stdio/http 必填、键重复、trim 与 secret 删除、bearer 去重。
- `tests/UI/features/mcp/commands.test.ts`（5 条）：`mcp.save` secrets 边界、toggle/delete 作用域、`mcp.tools` 全量、地址回退与脱敏。
- `tests/UI/features/mcp/selectors.test.ts`（8 条）：分组、按 serverKey 选中、工具搜索/计数、探测状态、五态徽标、探测覆盖健康视图、来源徽标、地址回退。
- `tests/UI/features/mcp/McpPage.test.tsx`（21 条）：列表与 keyed 详情、编辑保存、焦点归还、真实探测成功（协议/服务器/工具数/耗时 + 工具描述与勾选保存）、配置变更后旧探测失效、取消已保存工具时保留探测草稿、停用不探测、失败错误码与重试、启停、继承删除写全局、脱敏原文（列表/详情不含原始 URL）、配置集跳转、工具保存、新建、列表 loading/error+retry/空态、窄宽抽屉。
- `tests/UI/features/mcp/McpPage.identity.test.tsx`（6 条）：同名全局/工作区各一行、各自写回源作用域、配置集按生效记录归属、切换作用域后迟到探测丢弃、继承记录编辑写全局、显式复制到工作区。
- `tests/UI/app/state/mcp.test.ts`（5 条）：keyed 草稿/脏标记、探测 requestId 守卫、保存清理、作用域切换重置。
- 本页相关合计 55 条；`npm run typecheck`、`npm run test:next`、`npm run format:check`、`npm run build` 必须通过。

## 变更记录

- WP2.1：新增 MCP 页、表单纯函数、命令构造、页面 selectors 与 25 条测试；窄宽复用 `PanelDrawer`。
- WP2.2 / WP6.2 S5：补 G3 证据、Modal 焦点与滚动锁、OAuth/重启/脱敏原文/配置集跳转。
- S12.1/S13：搜索框门户到工具栏、窄宽与焦点加固，测试并入 `tests/UI`。
- v4 收窄（t19/t20）：删除资源、提示词、OAuth、日志、catalog 三页签与 `tools/call`；健康状态改为“已停用/未探测/探测中/可用/失败”；探测改为真实短连接；工具区改为“探测发现 + 白名单启停”；全页以 serverKey 为身份；删除 `McpServerRecord.status` 的 UI 依赖。
- t25 修复：默认展示地址全部脱敏（原始 URL 不进列表/详情）；保存、启停、删除后旧 probe 立即失效；取消已保存工具不再丢弃未保存的探测草稿；补列表 loading/error+retry/空态测试。
- 2026-12-06 批判修复：探测按配置 epoch + 签名丢弃过期结果（宿主 `pendingEpoch` 同规则）；未信任工作区先拒绝探测；启停加撤销；0 工具改 warning；表单/名称/传输等字段做脏确认与 label 关联；窄宽阈值对齐 1023；新建按钮在未信任作用区禁用，空态补“新建服务器”。
