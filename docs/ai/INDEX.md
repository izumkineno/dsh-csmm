# AI 索引

> 面向 agent 的仓库地图。**A 层**（本文件）按“我要改什么”路由到实现、契约、测试与约束；**B 层**在 [components/README.md](components/README.md)，每个组件一篇；**C 层** [symbols.json](symbols.json) 由 `npm run symbols:gen` 从 src 导出生成，`npm run symbols:check` 校验与源码一致。
>
> 迁移状态：迁移已完成，生产入口与独立预览均为新 React UI（`src/UI`，antd 6），`index.html` 与 `src/client/index.tsx` 加载同一实现；旧版 UI、旧测试与 `index.next.html` 已在 WP7.2b S12 删除。Phase 0 已完成，Phase 1 的 WP1.0 状态骨架与四页占位、WP1.0.1 单例写队列/作用域契约、WP1.1 主题与 ConfigProvider、WP1.2 Shell、WP1.3 共享 UI/hook、WP1.4 Markdown/frontmatter、WP1.5 Shell 文档种子、WP1.6 共享层冻结、Phase 1 G2（共享组件测试 + a11y 键盘走查 + 冻结复核）、Phase 2 WP2.1 MCP 页与 WP2.2 试点评估/G3 已落地；Phase 3 WP3.1 提示词页已落地（列表/详情/自定义编辑/复制/Markdown）；Phase 4 WP4.1 技能页、WP4.2 S1 技能编辑与 S2 Markdown 导入、WP4.3 S3 DSH 源编辑器与 S4 备份恢复、Phase 5 WP5.1 配置集页与 WP5.2 上下文预览、WP6.2 S5 MCP 尾部 parity（脱敏原文/配置集归属；运行时后收窄）、WP6.1 S6 四页集成与预览三态、WP6.2 S7 全量 parity 矩阵与 R-A4 备份恢复演练（含 dirty guard）、WP6.3 S8 三断点/主题/键盘/200%/CSP/规模走查已落地；WP6.4 S9 组件文档覆盖与索引门禁已落地；WP7.1 S10 symbols 索引生成与例外清单已落地（826 symbols/157 files，空例外）；WP7.2a S11 生产入口切换已落地（pre-ui-switch tag、双入口切新 UI、client bundle 旧 UI 排除 guard、真实宿主四页截图）；WP7.2b S12 已删除旧版 UI/旧测试与 `index.next.html`，新 UI 目录更名为 `src/UI`；S12 后符号索引 571 symbols/113 files、AI 索引 208 链接；S12.1 后为 572 symbols/114 files、209 链接；页签计数预热新增 `useDshCatalogWarmup.ts` 后为 573 symbols/115 files、210 链接；MCP 收窄后为 647 symbols/134 files、225 链接；S17 后当前为 665 symbols/137 files、227 链接。S12.1 UX 加固已完成：四页共享 `useNarrowPanel(1023)` 与页根 `data-narrow` 修复宽屏误走抽屉/空列，详情头换行与标题层级修正，配置集操作条置顶且已选成员改紧凑摘要，列表描述两行截断与中性计数，未信任工作区横幅提供 `trust.set`，页内刷新与抽屉标题去重；主区固定高度、列表与详情各自滚动，四页移除重复大标题并压缩主区/两栏/列表内边距；搜索框经 `createPortal` 到工具栏左侧，窄宽主区内边距压到 8px/10px。
>
> 维护：新增/修改页面、组件、RPC、`Command`，必须更新本文件与组件文档，并跑 `npm run index:check`。

## 先读

- [AGENTS.md](../../AGENTS.md)：硬规则、命令、提交规范。
- [README.md](../../README.md)：安装、存储布局、RPC、限制。
- [components/README.md](components/README.md)：组件文档模板与清单。
- [exceptions.json](exceptions.json)：索引豁免清单（当前为空；每条必须 path/reason，不得用于普通组件）。
- [docs/SKILL-PROMPT-SEMANTICS.md](../SKILL-PROMPT-SEMANTICS.md)：技能与提示词语义。

## 按任务路由

- 四页与 Shell 的快照刷新共用 `usePanelNavigation`；请求标识由 reducer 核对，RPC 会话独立保护缓存。MCP 工具草稿由 Shell 跨页汇总。

### 改 MCP 表单 / 服务器编辑 / 测试连接

- 先读：
  - [src/UI/features/mcp/serverForm.ts](../../src/UI/features/mcp/serverForm.ts)：纯表单模型、名称规则 `MCP_NAME_RE`、记录构造 `buildServerRecord`；只支持 `stdio` 与 `http`。
  - [src/shared/types.ts](../../src/shared/types.ts)：`McpServerRecord`、`McpServerEntry`、`HostMcpServer`、`McpProbeOutcome`、`McpHealth*`、`Command`、`PromptToolSource`。
- 实现落点（v4 收窄）：
  - [McpPage.tsx](../../src/UI/features/mcp/McpPage.tsx)：页面组合、刷新、窄宽切换与命令队列；[McpList.tsx](../../src/UI/features/mcp/McpList.tsx) 导出 `McpRow`；[McpDetail.tsx](../../src/UI/features/mcp/McpDetail.tsx)；[ServerFormModal.tsx](../../src/UI/features/mcp/ServerFormModal.tsx)；[McpTools.tsx](../../src/UI/features/mcp/McpTools.tsx)（探测发现的工具白名单）；[McpStatusCard.tsx](../../src/UI/features/mcp/McpStatusCard.tsx)；[ProbePanel.tsx](../../src/UI/features/mcp/ProbePanel.tsx)。详情只含配置、真实探测、工具白名单、脱敏原文与配置集归属，不含 OAuth/重启/日志/资源/提示词入口。
  - 纯函数：[serverForm.ts](../../src/UI/features/mcp/serverForm.ts)（表单模型/校验/记录构造）、[selectors.ts](../../src/UI/features/mcp/selectors.ts)（分组/工具/健康态）、[commands.ts](../../src/UI/features/mcp/commands.ts)（`mcp.save/toggle/delete/tools`、`maskedServerDefinition`）、[scope.ts](../../src/UI/features/mcp/scope.ts)（serverKey 归属）、[errors.ts](../../src/UI/features/mcp/errors.ts)（错误码文案）、[hostStatus.ts](../../src/UI/features/mcp/hostStatus.ts)（宿主 MCP 状态文案与颜色，未知状态原样展示）。
  - 页面状态：[mcp/state.ts](../../src/UI/features/mcp/state.ts)；action 与 reducer 在 [app/state/types.ts](../../src/UI/app/state/types.ts)、[app/state/reducer.ts](../../src/UI/app/state/reducer.ts)。探测结果是页面 overlay（`staleProbes`），配置变更即失效；不写 catalog。
  - 传输用 [src/UI/data/host.ts](../../src/UI/data/host.ts) 的 `PanelHost.testConnection(server)`；宿主未接入运行时返回 500 `E_MCP_INTERNAL`，不得显示占位成功。
  - 窄宽详情复用 [PanelDrawer.tsx](../../src/UI/shared/ui/PanelDrawer.tsx)，不新建 Drawer；提示词/技能页抽屉由 `useNarrowDrawer` 显式打开，切页签或首次渲染不自动弹出；配置集页窄宽改单栏切换（列表 ⇄ 内联详情 + 详情顶部「返回列表」），不再使用抽屉；`PreviewDrawer` 保持预览专用。
- 测试：[serverForm.test.ts](../../tests/UI/features/mcp/serverForm.test.ts)（10）、[commands.test.ts](../../tests/UI/features/mcp/commands.test.ts)（5）、[selectors.test.ts](../../tests/UI/features/mcp/selectors.test.ts)（8）、[McpPage.test.tsx](../../tests/UI/features/mcp/McpPage.test.tsx)（23）、[McpPage.identity.test.tsx](../../tests/UI/features/mcp/McpPage.identity.test.tsx)（6）；MCP 合计 52 条；全套数量以 `npm test` 输出为准。
- 测试 SOP：[MCP-MANAGEMENT-SOP.md](../MCP-MANAGEMENT-SOP.md)：自动化门禁、真实 stdio/HTTP 冒烟（`npm run smoke:mcp`）、手工 UI 清单与通过标准；本次基线 2026-12-06。
- 约束：密钥值不回显，只暴露环境变量/请求头名称；名称只允许 `[A-Za-z0-9_-]{1,32}` 且编辑态锁定；保存前不把无效 URL 落盘；写操作一律走 `useCommandQueue`；探测按需短连接，结果只更新展示、配置变更即失效，不写 store；工具搜索/全选只作用于当前结果；工具执行归 DSH，插件不注册工具；宿主已配置、插件注册或 Loader 中以 `@deepseek-ai/dsh-mcp-client` 挂载的 MCP（含 disabled）在页面顶部只读展示，不进配置集勾选；OAuth、resources、prompts、旧 SSE、常驻会话/自动重连均已移除；原文只显示键名与脱敏 URL，绝不输出 env/headers 值；Modal/Drawer 打开时 `.csmm-main` 锁滚动，关闭后焦点回触发控件（G3 证据见 [parity.md](parity.md)）。

### 迁移验收（S7–S8）

- 试点证据：[parity.md](parity.md)（S1–S6/P1–P8/K1–K10/M1–M9/GR1–GR11/V1–V4/X1–X7 共 55 行，含 R-A4 备份恢复演练）与仓库内 `.omd/specs/ui-migration-pilot.md`。
- S7 导航守卫：`DirtyProvider` 汇总页面/编辑器未保存状态；`PageTabs`、刷新、作用域切换共用 `useDirtyGuard` + antd 确认，放弃后才继续。
- S8 走查：320/768/1440 三断点与 768 四页详情抽屉截图归档 `.omd/baseline`，30 项 `overflowX=false`；浅/深色、Tab/Enter/Escape、200% 缩放无 P0；500 组/技能 134–174/300–318ms；严格 CSP 下 64 个 style 全部带 nonce、console 零违规；滚动条改为细圆角主题色并加稳定 gutter，320/768 新建弹窗无窗口滚动条。

### 改提示词页

- 实现落点（WP3.1 已落地）：
  - [PromptsPage.tsx](../../src/UI/features/prompts/PromptsPage.tsx)：页面组合、live prompts 加载、刷新、两栏/窄宽 Drawer、命令队列；[PromptList.tsx](../../src/UI/features/prompts/PromptList.tsx) 导出 `PromptRow`；[PromptDetail.tsx](../../src/UI/features/prompts/PromptDetail.tsx)；[CustomPromptModal.tsx](../../src/UI/features/prompts/CustomPromptModal.tsx)。
  - 纯函数：[selectors.ts](../../src/UI/features/prompts/selectors.ts)（合并/分组/详情/计数/配置集归属）、[customPrompt.ts](../../src/UI/features/prompts/customPrompt.ts)（默认标题/校验/记录构造）、[commands.ts](../../src/UI/features/prompts/commands.ts)（`custom.save/toggle/delete`）。
  - 页面状态：[prompts/state.ts](../../src/UI/features/prompts/state.ts)；action/reducer 在 [app/state/types.ts](../../src/UI/app/state/types.ts)、[app/state/reducer.ts](../../src/UI/app/state/reducer.ts)；页面文档 [components/PromptPane.md](components/PromptPane.md)。
- 测试：[selectors.test.ts](../../tests/UI/features/prompts/selectors.test.ts)（4）、[customPrompt.test.ts](../../tests/UI/features/prompts/customPrompt.test.ts)（4）、[commands.test.ts](../../tests/UI/features/prompts/commands.test.ts)（2）、[PromptsPage.test.tsx](../../tests/UI/features/prompts/PromptsPage.test.tsx)（8）。
- 测试 SOP：[PROMPT-MANAGEMENT-SOP.md](../PROMPT-MANAGEMENT-SOP.md)：自动化门禁、宿主契约、手工 UI 清单与通过标准；本次基线 2026-12-06。
- 约束：提示词段按作用域合并；保存失败保留草稿；自定义段与插件段的来源/只读边界不能混；写操作一律走 `useCommandQueue`；`expectedRevision` 只在传输层注入；窄宽详情抽屉只在点击行/保存后显式打开，切页签不自动弹。

### 改技能页 / 技能编辑 / 导入 / DSH 源保存

- 实现落点（WP4.1–4.3 S3 已落地）：[SkillsPage.tsx](../../src/UI/features/skills/SkillsPage.tsx)（DSH 目录加载、正文缓存、两栏/窄宽 Drawer、策略提交、编辑保存/复制/删除/启停、导入编排与配置集追加、DSH 详情回写与复制到工作区）、[SkillList.tsx](../../src/UI/features/skills/SkillList.tsx)、[SkillDetail.tsx](../../src/UI/features/skills/SkillDetail.tsx)（DSH 预览/源文件 Tabs）、[SkillEditor.tsx](../../src/UI/features/skills/SkillEditor.tsx)、[SkillSourceEditor.tsx](../../src/UI/features/skills/SkillSourceEditor.tsx)（七态、CAS 保存、冲突/重载/只读）、[SkillBackups.tsx](../../src/UI/features/skills/SkillBackups.tsx)（备份列表/二次确认恢复/迟到丢弃）、[SkillPolicyModal.tsx](../../src/UI/features/skills/SkillPolicyModal.tsx)、[ImportDialog.tsx](../../src/UI/features/skills/ImportDialog.tsx)。
- 纯函数：[selectors.ts](../../src/UI/features/skills/selectors.ts)（可见性/筛选/分组/详情/计数/策略动作/配置集归属、草稿偏离/预览/记录构造）、[sourceLabels.ts](../../src/UI/features/skills/sourceLabels.ts)、[commands.ts](../../src/UI/features/skills/commands.ts)（`skill.policy/toggle/delete/save/copy`）、[importSkills.ts](../../src/UI/features/skills/importSkills.ts)（来源选择/候选/跳过与拒绝/唯一 ASCII 名）。
- 页面状态：[skills/state.ts](../../src/UI/features/skills/state.ts)；action/reducer 在 [app/state/types.ts](../../src/UI/app/state/types.ts)、[app/state/reducer.ts](../../src/UI/app/state/reducer.ts)；页面文档 [components/SkillPane.md](components/SkillPane.md)。
- WP4.3 进度：S3 源编辑与 S4 备份恢复已落地（仅当前工作区 project-dsh；SHA-256 CAS、冲突保留、脏草稿重载确认、只读复制入口；备份列表/二次确认恢复/迟到丢弃）；不要把备份入口塞进导入路径。
- 测试：[selectors.test.ts](../../tests/UI/features/skills/selectors.test.ts)（6）、[commands.test.ts](../../tests/UI/features/skills/commands.test.ts)（3）、[SkillEditor.test.tsx](../../tests/UI/features/skills/SkillEditor.test.tsx)（4）、[importSkills.test.ts](../../tests/UI/features/skills/importSkills.test.ts)（11）、[SkillSourceEditor.test.tsx](../../tests/UI/features/skills/SkillSourceEditor.test.tsx)（9）、[SkillBackups.test.tsx](../../tests/UI/features/skills/SkillBackups.test.tsx)（10）、[SkillsPage.test.tsx](../../tests/UI/features/skills/SkillsPage.test.tsx)（30），加 [reducer.test.ts](../../tests/UI/app/state/reducer.test.ts) 的 4 条技能相关用例，合计 76 条。
- 测试 SOP：[SKILL-MANAGEMENT-SOP.md](../SKILL-MANAGEMENT-SOP.md)：自动化门禁、宿主契约、手工 UI 清单与通过标准；本次基线 2026-12-06。
- 约束：窄宽详情抽屉只在点击技能行后显式打开，切页签或首次渲染不自动弹；保存技能必须显式构造 `SkillRecord`，不得把 `tokens` 写回 store；正文超过 800000 字节拒绝保存；继承技能默认保存为当前工作区覆盖，全局保存需确认；删除本层技能同批移除配置集引用；导入只读 Markdown、逐条保存且保留成功项，只追加本层生效组并给新建/追加失败重试；DSH 源保存必须 SHA-256 CAS；只写当前工作区 project 来源 `.dsh/skills/**/SKILL.md`；冲突时保留本地文本且禁止继续保存，重载脏草稿需二次确认；只读来源不渲染可保存编辑器；备份最多 20 份；插件/用户/全局源只读。

### 改配置集 / 组编辑 / 生效组

- 实现落点（WP5.1 已落地）：
  - [GroupsPage.tsx](../../src/UI/features/groups/GroupsPage.tsx)：两栏/窄宽单栏切换（内联详情 + 返回列表）、生效切换、提示词与 DSH 目录加载、存储锁入口；[GroupEditor.tsx](../../src/UI/features/groups/GroupEditor.tsx)；[GroupList.tsx](../../src/UI/features/groups/GroupList.tsx)；[StoreLocksModal.tsx](../../src/UI/features/groups/StoreLocksModal.tsx)。
  - 纯函数：[selectors.ts](../../src/UI/features/groups/selectors.ts)（资源合并/计数/筛选/策略草稿/生效值/`groupToolsBySource`）、[commands.ts](../../src/UI/features/groups/commands.ts)（`group.save/activate/delete/inherit/none`、`skill.policy`）。
  - 工具来源分类：[toolSource.ts](../../src/shared/toolSource.ts)（`classifyToolSource`；插件/内置按命名推断，MCP 精确；预设归属由宿主合并目录填入 `source.presets`）。
  - 页面状态：[groups/state.ts](../../src/UI/features/groups/state.ts)；action/reducer 在 [app/state/types.ts](../../src/UI/app/state/types.ts)、[app/state/reducer.ts](../../src/UI/app/state/reducer.ts)；页面文档 [components/GroupsPage.md](components/GroupsPage.md)。
- 测试：[selectors.test.ts](../../tests/UI/features/groups/selectors.test.ts)（5）、[commands.test.ts](../../tests/UI/features/groups/commands.test.ts)（2）、[GroupsPage.test.tsx](../../tests/UI/features/groups/GroupsPage.test.tsx)（28，其中预览 6），加上 reducer 1 条。
- 测试 SOP：[GROUP-MANAGEMENT-SOP.md](../GROUP-MANAGEMENT-SOP.md)：自动化门禁、宿主契约、手工 UI 清单与通过标准；本次基线 2026-12-06。
- 约束：窄宽只渲染一栏——点行/新建组后详情顶替列表，详情顶部「返回列表」回列表并把焦点还给原行（Esc 同效），宽屏保持两栏与空态；空组即白名单；组头全选/清空只作用当前可见匹配；跨作用域只提示先切换；技能开关先草稿后保存；「技能」lane 同时展示 DSH 作用域策略段（DSH 技能仍不参与勾选）；保存顺序 group→policy→activate；锁清理要二次确认与指纹 CAS；生效切换后由快照刷新摘要；工具候选目录不可用时，保存会把“放行 0 个工具”的组再确认一次（显式确认后仍可保存，避免白名单被静默清零）。

### 改预览 / token 估算

- 实现落点（WP5.2 已落地）：[PreviewPanel.tsx](../../src/UI/features/preview/PreviewPanel.tsx)、[selectors.ts](../../src/UI/features/preview/selectors.ts)、[tokenEstimate.ts](../../src/UI/features/preview/tokenEstimate.ts)、[PreviewDrawer.tsx](../../src/UI/app/PreviewDrawer.tsx)；页面文档 [components/PreviewPane.md](components/PreviewPane.md)。
- 纯函数：`selectPreviewModel`（预算/摘要/覆盖层/明细）、`buildEffectiveText`（缺技能正文返回 null）、`tokenEstimate` / `formatWindow` / `budgetLevel`。
- 测试：[tokenEstimate.test.ts](../../tests/UI/features/preview/tokenEstimate.test.ts)（4）、[selectors.test.ts](../../tests/UI/features/preview/selectors.test.ts)（6）、[GroupsPage.test.tsx](../../tests/UI/features/groups/GroupsPage.test.tsx) 中预览 6 条，合计 16 条。
- 约束：估算只用于展示，不参与注入决策；预算六段与旧 Preview 同口径；复制不含工具、缺技能正文中止；显式不使用配置集时预览为空且无覆盖层；宽 640/窄 420 共用 Drawer。

### 改错误码 / 警告码 / 日志

- 先读：[docs/ERROR-CODES.md](../ERROR-CODES.md)（码表、HTTP 映射、提示格式）与 [docs/LOGGING.md](../LOGGING.md)（JSON 行字段、事件命名、脱敏）。
- 目录与提示：[src/shared/issues.ts](../../src/shared/issues.ts)（`ISSUES`、`issueMessage`）、[src/shared/lib/errors.ts](../../src/shared/lib/errors.ts)（`AppError`、`formatHostError`、`toAppError`）、[src/shared/lib/logger.ts](../../src/shared/lib/logger.ts)（`createLogger`、sink 注入与脱敏）。
- 边界：宿主用 `AppError` + `RpcError.code`，传输层用 `HostError.code`，UI 展示一律经 `formatHostError`；error 日志必须带 `code`，无码补 `E_UNEXPECTED`。
- 测试：`tests/shared/errors.test.ts`、`tests/shared/logger.test.ts`；码值发布后只改文案，不改码值。

### 改 RPC / 传输 / 宿主契约

- 先读：[src/client/rpc.ts](../../src/client/rpc.ts)（唯一传输实现）、[src/UI/data/host.ts](../../src/UI/data/host.ts)（`PanelHost` 领域封装）。
- 宿主：[src/host/http.ts](../../src/host/http.ts)（路由/错误映射）、[src/host/service.ts](../../src/host/service.ts)（命令分派）。
- 契约：[src/shared/types.ts](../../src/shared/types.ts)（`Command`/快照/DTO）。
- 测试：[tests/client/panelHost.test.ts](../../tests/client/panelHost.test.ts)、[tests/client/rpc-contract.test.ts](../../tests/client/rpc-contract.test.ts)（revision/root/commandScope）、[tests/client/wire-harness.ts](../../tests/client/wire-harness.ts)（fetch 捕获与断言）、[tests/fixtures/host-wire/manifest.json](../../tests/fixtures/host-wire/manifest.json)、[tests/host/http.test.ts](../../tests/host/http.test.ts)、[tests/host/service.test.ts](../../tests/host/service.test.ts)。历史 host 差分 golden 已随旧 UI 删除，取证见 tag `pre-ui-switch`。
- 约束：改 RPC/Command 必须四端同步；`expectedRevision` 在 `rpc.ts` 发送前盖当前快照值（UI 可显式带上做纵深防御）；错误用 `HostError` + `formatHostError`；host-wire fixtures 在 `tests/fixtures/host-wire/`。
- 传输守卫（T1）：`/dsh-csmm/rpc` 只接受回环 Host（`127.0.0.1` / `localhost` / `[::1]`）、带 Origin 时必须与 Host 同源、必须带 `x-dsh-csmm-rpc: 1`、`content-type` 必须为 `application/json`；拒绝走既有错误信封（E_ORIGIN 403 / E_CONTENT_TYPE 415）。残余风险：挡不住本机任意进程伪造请求头。
- `trust.set` 必须带 `expectedRevision`，且 `workspaceId` 必须在宿主工作区注册表内（注册表不可用时 fail-closed）；两者分别由 `tests/host/service.test.ts` 断言。
- 失败不等于空（T2）：`promptList` 在宿主未接入提示词目录、`systemPrompt.assemble` 缺失或组装失败时返回错误（E_STATE），不再回空数组；`skillCatalog` 在 DSH 技能注册表读取失败时同样返回错误，只有真空目录才是 `skills: []` + `errors: []`。客户端 `listPrompts` 缺 `prompts` 字段抛 `E_PROTOCOL`；UI 收到带 `errors` 的目录仍进 `dshCatalog.status='error'`（保留已读条目并可重试）。

### 改状态 / 命令队列 / 作用域

- 新 UI 状态层（WP1.0 已落地）：[types.ts](../../src/UI/app/state/types.ts)、[reducer.ts](../../src/UI/app/state/reducer.ts)、[selectors.ts](../../src/UI/app/state/selectors.ts)、[DispatchContext.tsx](../../src/UI/app/state/DispatchContext.tsx)、[StateContext.tsx](../../src/UI/app/state/StateContext.tsx)、[AppStateProvider.tsx](../../src/UI/app/state/AppStateProvider.tsx)。
- 页面切片：[prompts/state.ts](../../src/UI/features/prompts/state.ts)、[skills/state.ts](../../src/UI/features/skills/state.ts)、[mcp/state.ts](../../src/UI/features/mcp/state.ts)、[groups/state.ts](../../src/UI/features/groups/state.ts)、[preview/state.ts](../../src/UI/features/preview/state.ts)。
- 入口：生产 slot 由 [src/client/index.tsx](../../src/client/index.tsx) 注册，内部用 `createPanelHost` + [PanelRoot.tsx](../../src/UI/app/PanelRoot.tsx) + [NextApp.tsx](../../src/UI/app/NextApp.tsx)，首快照前显示 `Bootstrap`，`ensureStyles()` 注入 [styles/index.css](../../src/UI/styles/index.css)；独立入口 [view/main.tsx](../../src/UI/view/main.tsx) 复用同一 `PanelRoot`，先渲染 loading 再取快照（不再是模块级 await）。
- 队列（WP1.0.1 已落地）：[commandQueue.ts](../../src/UI/app/commandQueue.ts)、[CommandQueueProvider.tsx](../../src/UI/app/CommandQueueProvider.tsx)、[useCommandQueue.ts](../../src/UI/shared/hooks/useCommandQueue.ts)；命令类型用 [shared/types.ts](../../src/shared/types.ts) 的 `CommandInput`，`expectedRevision` 默认由 [rpc.ts](../../src/client/rpc.ts) 发送前盖当前值（`trust.set` 在 UI 侧也显式带一份）；测试见 [commandQueue.test.ts](../../tests/UI/app/commandQueue.test.ts) 与 [useCommandQueue.test.tsx](../../tests/UI/shared/hooks/useCommandQueue.test.tsx)。
- 历史旧 UI 状态层已随 S12 删除；行为取证见 tag `pre-ui-switch`。
- 测试：[reducer.test.ts](../../tests/UI/app/state/reducer.test.ts)、[selectors.test.ts](../../tests/UI/app/state/selectors.test.ts)、[immutable.test.ts](../../tests/UI/shared/lib/immutable.test.ts)、[NextApp.test.tsx](../../tests/UI/app/NextApp.test.tsx)。
- 约束：禁止 render 期写 ref；selector 接收各自 slice；`scopeKey` 必须等于 `${kind}:${id ?? ''}`；作用域切换丢弃迟到响应；异步放事件/自定义 Hook。

### 改 Shell / 主题 / 共享组件

- 新 UI Shell（WP1.2 已落地）：[AppShell.tsx](../../src/UI/app/AppShell.tsx)、[PanelRoot.tsx](../../src/UI/app/PanelRoot.tsx)、[Bootstrap.tsx](../../src/UI/app/Bootstrap.tsx)、[TopBar.tsx](../../src/UI/app/TopBar.tsx)、[PageTabs.tsx](../../src/UI/app/PageTabs.tsx)、[ScopeRail.tsx](../../src/UI/app/ScopeRail.tsx)、[ErrorBoundary.tsx](../../src/UI/app/ErrorBoundary.tsx)、[usePanelNavigation.ts](../../src/UI/app/usePanelNavigation.ts)、[useDshCatalogWarmup.ts](../../src/UI/app/useDshCatalogWarmup.ts)、[PanelHostProvider.tsx](../../src/UI/app/PanelHostProvider.tsx)。
- 新 UI 主题（WP1.1 已落地）：[tokens.ts](../../src/UI/theme/tokens.ts)、[ThemeBridge.tsx](../../src/UI/theme/ThemeBridge.tsx)、[AppProviders.tsx](../../src/UI/app/AppProviders.tsx)、[styles/index.css](../../src/UI/styles/index.css)。
- CSP（S8）：`ThemeBridge` 读取页面首个 `script[nonce]` 并传给 antd `ConfigProvider csp`；严格 `script-src`/`style-src` 只用 nonce 的实测见 `.omd/specs/ui-migration-s8-evidence.md`。宿主需在 HTML/响应头提供同一 nonce。
- 历史旧 UI Shell 已随 S12 删除；行为取证见 tag `pre-ui-switch`。
- 测试：[tokens.test.ts](../../tests/UI/theme/tokens.test.ts)、[ThemeBridge.test.tsx](../../tests/UI/theme/ThemeBridge.test.tsx)、[PanelRoot.test.tsx](../../tests/UI/app/PanelRoot.test.tsx)、[PageTabs.test.tsx](../../tests/UI/app/PageTabs.test.tsx)、[Shell.test.tsx](../../tests/UI/app/Shell.test.tsx)、[ErrorBoundary.test.tsx](../../tests/UI/app/ErrorBoundary.test.tsx)。
- 未信任工作区（S12.1）：`AppShell` 横幅读取 `useSession()` 的 workspace.trusted，确认后经命令队列发 `trust.set`（显式带当前 `expectedRevision`；传输层还会再盖一次）；成功刷新由队列完成，不要再手动 `refresh()`。
- 组件文档（WP1.5 / WP6.4）：[AppShell.md](components/AppShell.md)、[PageTabs.md](components/PageTabs.md)、[ScopeRail.md](components/ScopeRail.md)、[AppRuntime.md](components/AppRuntime.md)。
- 约束：`prefixCls="csmm"`；`getPopupContainer` 挂回面板；共享层无业务语义；Modal/Drawer 焦点与滚动锁走查；严格 CSP 下由宿主提供 `script[nonce]`，不得把 `unsafe-inline` 作为样式来源。

### 改共享 UI / hooks

- 共享组件（WP1.3 已落地）：[PanelDrawer.tsx](../../src/UI/shared/ui/PanelDrawer.tsx)、[ResourceListShell.tsx](../../src/UI/shared/ui/ResourceListShell.tsx)、[PreviewDrawer.tsx](../../src/UI/app/PreviewDrawer.tsx)、[IconButton.tsx](../../src/UI/shared/ui/IconButton.tsx)、[StatusTag.tsx](../../src/UI/shared/ui/StatusTag.tsx)、[EmptyState.tsx](../../src/UI/shared/ui/EmptyState.tsx)、[LoadingState.tsx](../../src/UI/shared/ui/LoadingState.tsx)、[ErrorState.tsx](../../src/UI/shared/ui/ErrorState.tsx)、[TokenStat.tsx](../../src/UI/shared/ui/TokenStat.tsx)、[DetailHeader.tsx](../../src/UI/shared/ui/DetailHeader.tsx)、[EntityRow.tsx](../../src/UI/shared/ui/EntityRow.tsx)、[KeyValueEditor.tsx](../../src/UI/shared/ui/KeyValueEditor.tsx)。
- 共享 hooks：[useConfirm.tsx](../../src/UI/shared/hooks/useConfirm.tsx)、[useToast.tsx](../../src/UI/shared/hooks/useToast.tsx)、[useLocalStorage.ts](../../src/UI/shared/hooks/useLocalStorage.ts)、[useCopy.ts](../../src/UI/shared/hooks/useCopy.ts)、[useMediaQuery.ts](../../src/UI/shared/hooks/useMediaQuery.ts)、[useColorScheme.ts](../../src/UI/shared/hooks/useColorScheme.ts)、[useHotkeys.ts](../../src/UI/shared/hooks/useHotkeys.ts)、[useDirtyGuard.ts](../../src/UI/shared/hooks/useDirtyGuard.ts)、[useNarrowPanel.ts](../../src/UI/shared/hooks/useNarrowPanel.ts)、[useNarrowDrawer.ts](../../src/UI/shared/hooks/useNarrowDrawer.ts)。
- 纯函数：[immutable.ts](../../src/UI/shared/lib/immutable.ts)、[scope.ts](../../src/UI/shared/lib/scope.ts)、[format.ts](../../src/UI/shared/lib/format.ts)、[errors.ts](../../src/UI/shared/lib/errors.ts)。
- 组件文档：[components/README.md](components/README.md) 与各组件页。
- 测试：[useConfirm.test.tsx](../../tests/UI/shared/hooks/useConfirm.test.tsx)、[useToast.test.tsx](../../tests/UI/shared/hooks/useToast.test.tsx)、[useLocalStorage.test.tsx](../../tests/UI/shared/hooks/useLocalStorage.test.tsx)、[useChrome.test.tsx](../../tests/UI/shared/hooks/useChrome.test.tsx)、[format.test.ts](../../tests/UI/shared/lib/format.test.ts)、[errors.test.ts](../../tests/UI/shared/lib/errors.test.ts)、[primitives.test.tsx](../../tests/UI/shared/ui/primitives.test.tsx)、[KeyValueEditor.test.tsx](../../tests/UI/shared/ui/KeyValueEditor.test.tsx)、[PanelDrawer.test.tsx](../../tests/UI/shared/ui/PanelDrawer.test.tsx)、[ResourceListShell.test.tsx](../../tests/UI/shared/ui/ResourceListShell.test.tsx)、[PreviewDrawer.test.tsx](../../tests/UI/app/PreviewDrawer.test.tsx)、[a11y.test.tsx](../../tests/UI/shared/ui/a11y.test.tsx)。
- 约束：共享层不读业务状态、不发 RPC；破坏性操作用 `useConfirm`；提示用 `useToast`；Drawer 焦点与面板滚动锁走 `PanelDrawer`；禁止裸 `Button icon`，用 `IconButton`。窄宽用 `useNarrowPanel(1023)` 量页面容器，不新增按 `window` 宽度分叉的页面 hook；页面根写 `data-narrow`，由 CSS 切单列。
- 无障碍（G2）：[a11y.test.tsx](../../tests/UI/shared/ui/a11y.test.tsx) 覆盖 15 个共享控件的 Tab 顺序与可访问名；`EntityRow` 主按钮 Enter、`IconButton` 空格可激活；`KeyValueEditor` 添加按钮与 `ResourceListShell` 搜索按钮有显式可访问名。

### 改 Markdown 展示 / frontmatter

- 组件（WP1.4 已落地）：[MarkdownView.tsx](../../src/UI/shared/ui/MarkdownView.tsx)；解析 [frontmatter.ts](../../src/UI/shared/lib/frontmatter.ts)；样式在 [styles/index.css](../../src/UI/styles/index.css)。
- 测试：[MarkdownView.test.tsx](../../tests/UI/shared/ui/MarkdownView.test.tsx)、[frontmatter.test.ts](../../tests/UI/shared/lib/frontmatter.test.ts)、夹具 [markdown.ts](../../tests/UI/fixtures/markdown.ts)。
- 约束：`skipHtml`；URL 白名单仅 `http:`/`https:`/`mailto:`；外链 `noreferrer noopener`；禁止 `dangerouslySetInnerHTML`；frontmatter 只展示不写回；代码块不做语法高亮；旧 inline 正则的嵌套强调/代码星号 bug 由测试固定。

### 改构建 / 测试 / 规范

- [vite.config.ts](../../vite.config.ts)（单入口 `index.html` + RPC 代理）、[scripts/build.mjs](../../scripts/build.mjs)（host/client 两段 minify + metafile + 旧 UI 排除 guard）、[scripts/check-bundle.mjs](../../scripts/check-bundle.mjs)（预算）、[scripts/gen-ai-symbols.mjs](../../scripts/gen-ai-symbols.mjs)（符号索引生成/校验）、[scripts/check-ai-index.mjs](../../scripts/check-ai-index.mjs)（本索引与 symbols 必填检查）。
- [package.json](../../package.json)：`verify` 是总门禁；`symbols:gen` / `symbols:check` 维护 C 层；`test` 先跑 `test:host` 再跑 `test:next`。
- [eslint.config.js](../../eslint.config.js)、[.prettierrc](../../.prettierrc)、[vitest.config.ts](../../vitest.config.ts)、[tests/setup.ts](../../tests/setup.ts)。
- 约束：新增依赖先量 raw/gzip；client 预算 1.6 MB raw / 500 KB gzip；build 必须 minify；旧版 UI 测试账本在 `.omd/specs/ui-migration-test-ledger.md`（S12 后 pending 为 0）。

### 改 AI 索引 / 文档

- 本文件是 A 层唯一入口；组件文档模板在 [components/README.md](components/README.md)；C 层符号索引在 [symbols.json](symbols.json)；豁免在 [exceptions.json](exceptions.json)。
- 生成器：[scripts/gen-ai-symbols.mjs](../../scripts/gen-ai-symbols.mjs)；修改 `src/` 导出后跑 `npm run symbols:gen`，不要手改 `symbols.json`。
- 检查器：[scripts/check-ai-index.mjs](../../scripts/check-ai-index.mjs)；`npm run index:check` 先跑 `symbols:check`，再检查链接/必填文件/组件标题。
- 规则：新增导出组件必须有组件文档；新增页面必须有路由行；链接必须可点；symbols 必须与源码一致；`npm run index:check` 必须过。
