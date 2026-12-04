# AI 索引

> 面向 agent 的仓库地图。**A 层**（本文件）按“我要改什么”路由到实现、契约、测试与约束；**B 层**在 [components/README.md](components/README.md)，每个组件一篇；**C 层** [symbols.json](symbols.json) 由 `npm run symbols:gen` 从 src 导出生成，`npm run symbols:check` 校验与源码一致。
>
> 迁移状态：生产入口已切到新 React UI（`src/UI-next`，antd 6），`index.html` 与 `src/client/index.tsx` 均加载新 UI；旧 MVVM UI（`src/UI`）迁移期只读，待 WP7.2b 删除；`index.next.html` 保留同入口用于对照。Phase 0 已完成，Phase 1 的 WP1.0 状态骨架与四页占位、WP1.0.1 单例写队列/作用域契约、WP1.1 主题与 ConfigProvider、WP1.2 Shell、WP1.3 共享 UI/hook、WP1.4 Markdown/frontmatter、WP1.5 Shell 文档种子、WP1.6 共享层冻结、Phase 1 G2（共享组件测试 + a11y 键盘走查 + 冻结复核）、Phase 2 WP2.1 MCP 页与 WP2.2 试点评估/G3 已落地；Phase 3 WP3.1 提示词页已落地（列表/详情/自定义编辑/复制/Markdown）；Phase 4 WP4.1 技能页、WP4.2 S1 技能编辑与 S2 Markdown 导入、WP4.3 S3 DSH 源编辑器与 S4 备份恢复、Phase 5 WP5.1 配置集页与 WP5.2 上下文预览、WP6.2 S5 MCP 尾部 parity（OAuth/重启/原文/配置集归属）、WP6.1 S6 四页集成与预览三态、WP6.2 S7 全量 parity 矩阵与 R-A4 备份恢复演练（含 dirty guard）、WP6.3 S8 三断点/主题/键盘/200%/CSP/规模走查已落地；WP6.4 S9 组件文档覆盖与索引门禁已落地；WP7.1 S10 symbols 索引生成与例外清单已落地（826 symbols/157 files，空例外）；WP7.2a S11 生产入口切换已落地（pre-ui-switch tag、双入口切新 UI、client bundle 旧 UI 排除 guard、真实宿主四页截图）。路线以“旧 UI 当前实现 + 新 UI 目标落点”并列给出。
>
> 维护：新增/修改页面、组件、RPC、`Command`，必须更新本文件与组件文档，并跑 `npm run index:check`。

## 先读

- [AGENTS.md](../../AGENTS.md)：硬规则、命令、提交规范。
- [README.md](../../README.md)：安装、存储布局、RPC、限制。
- [components/README.md](components/README.md)：组件文档模板与清单。
- [exceptions.json](exceptions.json)：索引豁免清单（当前为空；每条必须 path/reason，不得用于普通组件）。
- [docs/SKILL-PROMPT-SEMANTICS.md](../SKILL-PROMPT-SEMANTICS.md)：技能与提示词语义。

## 按任务路由

### 改 MCP 表单 / 服务器编辑 / 测试连接

- 先读：
  - [src/UI/viewmodel/serverForm.ts](../../src/UI/viewmodel/serverForm.ts)：纯表单模型、名称规则 `MCP_NAME_RE`、`${ENV}` → `!!js` 线格式、`buildServerInput`。
  - [src/UI/contracts.ts](../../src/UI/contracts.ts)：`McpServer`、`ServerFormInput`、`ServerFormModal`、`HostPort.testConnection`。
  - [src/shared/types.ts](../../src/shared/types.ts)：`McpServerRecord`、`Command`、`ConnectionOutcome`。
- 旧 UI 实现：
  - [McpPane.tsx](../../src/UI/view/components/McpPane.tsx)：服务器详情、工具白名单、测试连接、启停/删除、编辑配置入口。
  - [ServerForm.tsx](../../src/UI/view/components/modals/ServerForm.tsx)：添加/编辑表单、密钥只写不读、删除密钥二次确认。
  - [actions/modals.ts](../../src/UI/viewmodel/actions/modals.ts) 的 `openServerForm` / `saveServer`（:165）：`openServerForm` / `saveServer` 与作用域覆盖逻辑。
- 新 UI 落点（WP2.1 已落地）：
  - [McpPage.tsx](../../src/UI-next/features/mcp/McpPage.tsx)：页面组合、刷新、窄宽切换与命令队列；[McpList.tsx](../../src/UI-next/features/mcp/McpList.tsx) 导出 `McpRow`；[McpDetail.tsx](../../src/UI-next/features/mcp/McpDetail.tsx)；[ServerFormModal.tsx](../../src/UI-next/features/mcp/ServerFormModal.tsx)；[ToolPicker.tsx](../../src/UI-next/features/mcp/ToolPicker.tsx)；详情含 OAuth/重启/脱敏原文/配置集归属。
  - 纯函数：[serverForm.ts](../../src/UI-next/features/mcp/serverForm.ts)（表单模型/校验/记录构造）、[selectors.ts](../../src/UI-next/features/mcp/selectors.ts)（分组/工具/状态）、[commands.ts](../../src/UI-next/features/mcp/commands.ts)（`mcp.save/toggle/delete/tools`、`toggleOAuthCommand`、`maskedServerDefinition`）。
  - 页面状态：[mcp/state.ts](../../src/UI-next/features/mcp/state.ts)；action 与 reducer 在 [app/state/types.ts](../../src/UI-next/app/state/types.ts)、[app/state/reducer.ts](../../src/UI-next/app/state/reducer.ts)。
  - 传输用 [src/UI-next/data/host.ts](../../src/UI-next/data/host.ts) 的 `PanelHost.testConnection(server)`；不要直接调 `fetch`。
  - 窄宽详情复用 [PanelDrawer.tsx](../../src/UI-next/shared/ui/PanelDrawer.tsx)，不新建 Drawer；`PreviewDrawer` 保持预览专用。
- 测试：
  - 旧：无 `serverForm` 直接单测；[tests/UI/viewmodel/trust.test.ts](../../tests/UI/viewmodel/trust.test.ts) 只覆盖 modal 打开。
  - 新：[serverForm.test.ts](../../tests/UI-next/features/mcp/serverForm.test.ts)（9）、[commands.test.ts](../../tests/UI-next/features/mcp/commands.test.ts)（4）、[selectors.test.ts](../../tests/UI-next/features/mcp/selectors.test.ts)（5）、[McpPage.test.tsx](../../tests/UI-next/features/mcp/McpPage.test.tsx)（18）；MCP 合计 36 条，加 `ResourceListShell` 1 条为 37 条；全套 48 files / 268 tests（含 S7 dirty guard 2 条、提示词编辑 1 条、S8 CSP nonce 1 条、WP3.1 提示词 18 条、WP4.1 技能页 14 条、WP4.2 技能编辑 19 条、WP4.2 导入 20 条、WP4.3 源编辑 8 条、WP4.3 备份 12 条、WP5.1 配置集 24 条、WP5.2 预览 15 条、S6 预览三态 3 条）。
  - 试点证据：[parity.md](parity.md)（S1–S6/P1–P8/K1–K10/M1–M9/GR1–GR11/V1–V4/X1–X7 共 55 行，含 R-A4 备份恢复演练）与仓库内 `.omd/specs/ui-migration-pilot.md`。
- S7 导航守卫：`DirtyProvider` 汇总页面/编辑器未保存状态；`PageTabs`、刷新、作用域切换共用 `useDirtyGuard` + antd 确认，放弃后才继续。
- S8 走查：320/768/1440 三断点与 768 四页详情抽屉截图归档 `.omd/baseline`，30 项 `overflowX=false`；浅/深色、Tab/Enter/Escape、200% 缩放无 P0；500 组/技能 134–174/300–318ms；严格 CSP 下 64 个 style 全部带 nonce、console 零违规；滚动条改为细圆角主题色并加稳定 gutter，320/768 新建弹窗无窗口滚动条。
- 约束：密钥值不回显，只暴露环境变量/请求头名称；名称只允许 `[A-Za-z0-9_-]{1,32}` 且编辑态锁定；保存前不把无效 URL 落盘；写操作一律走 `useCommandQueue`；测试连接结果不直接写 catalog；工具搜索/全选只作用于当前结果；OAuth 切换走 `mcp.save` 且继承定义保存为本层副本；重启只反馈不调宿主；原文只显示键名与脱敏 URL，绝不输出 env/headers 值；Modal/Drawer 打开时 `.csmm-main` 锁滚动，关闭后焦点回触发控件（G3 证据见 [parity.md](parity.md)）。

### 改提示词页

- 旧 UI：[PromptPane.tsx](../../src/UI/view/components/PromptPane.tsx)、[ItemList.tsx](../../src/UI/view/components/ItemList.tsx)、[DetailView.tsx](../../src/UI/view/components/DetailView.tsx)、[useAppViewModel.tsx](../../src/UI/viewmodel/useAppViewModel.tsx)。
- 新 UI 落点（WP3.1 已落地）：
  - [PromptsPage.tsx](../../src/UI-next/features/prompts/PromptsPage.tsx)：页面组合、live prompts 加载、刷新、两栏/窄宽 Drawer、命令队列；[PromptList.tsx](../../src/UI-next/features/prompts/PromptList.tsx) 导出 `PromptRow`；[PromptDetail.tsx](../../src/UI-next/features/prompts/PromptDetail.tsx)；[CustomPromptModal.tsx](../../src/UI-next/features/prompts/CustomPromptModal.tsx)。
  - 纯函数：[selectors.ts](../../src/UI-next/features/prompts/selectors.ts)（合并/分组/详情/计数/配置集归属）、[customPrompt.ts](../../src/UI-next/features/prompts/customPrompt.ts)（默认标题/校验/记录构造）、[commands.ts](../../src/UI-next/features/prompts/commands.ts)（`custom.save/toggle/delete`）。
  - 页面状态：[prompts/state.ts](../../src/UI-next/features/prompts/state.ts)；action/reducer 在 [app/state/types.ts](../../src/UI-next/app/state/types.ts)、[app/state/reducer.ts](../../src/UI-next/app/state/reducer.ts)；页面文档 [components/PromptPane.md](components/PromptPane.md)。
- 测试：旧 [tests/UI/viewmodel/drafts.test.ts](../../tests/UI/viewmodel/drafts.test.ts)、[tests/UI/viewmodel/persist.test.ts](../../tests/UI/viewmodel/persist.test.ts)；新 [selectors.test.ts](../../tests/UI-next/features/prompts/selectors.test.ts)（4）、[customPrompt.test.ts](../../tests/UI-next/features/prompts/customPrompt.test.ts)（4）、[commands.test.ts](../../tests/UI-next/features/prompts/commands.test.ts)（2）、[PromptsPage.test.tsx](../../tests/UI-next/features/prompts/PromptsPage.test.tsx)（8）。
- 约束：提示词段按作用域合并；保存失败保留草稿；自定义段与插件段的来源/只读边界不能混；写操作一律走 `useCommandQueue`；`expectedRevision` 只在传输层注入。

### 改技能页 / 技能编辑 / 导入 / DSH 源保存

- 旧 UI：[SkillPane.tsx](../../src/UI/view/components/SkillPane.tsx)、[GroupEditor.tsx](../../src/UI/view/components/GroupEditor.tsx)、[Modals.tsx](../../src/UI/view/components/Modals.tsx)。
- 新 UI 落点（WP4.1–4.3 S3 已落地）：[SkillsPage.tsx](../../src/UI-next/features/skills/SkillsPage.tsx)（DSH 目录加载、正文缓存、两栏/窄宽 Drawer、策略提交、编辑保存/复制/删除/启停、导入编排与配置集追加、DSH 详情回写与复制到工作区）、[SkillList.tsx](../../src/UI-next/features/skills/SkillList.tsx)、[SkillDetail.tsx](../../src/UI-next/features/skills/SkillDetail.tsx)（DSH 预览/源文件 Tabs）、[SkillEditor.tsx](../../src/UI-next/features/skills/SkillEditor.tsx)、[SkillSourceEditor.tsx](../../src/UI-next/features/skills/SkillSourceEditor.tsx)（七态、CAS 保存、冲突/重载/只读）、[SkillBackups.tsx](../../src/UI-next/features/skills/SkillBackups.tsx)（备份列表/二次确认恢复/迟到丢弃）、[SkillPolicyModal.tsx](../../src/UI-next/features/skills/SkillPolicyModal.tsx)、[ImportDialog.tsx](../../src/UI-next/features/skills/ImportDialog.tsx)。
- 纯函数：[selectors.ts](../../src/UI-next/features/skills/selectors.ts)（可见性/筛选/分组/详情/计数/策略动作/配置集归属、草稿偏离/预览/记录构造）、[sourceLabels.ts](../../src/UI-next/features/skills/sourceLabels.ts)、[commands.ts](../../src/UI-next/features/skills/commands.ts)（`skill.policy/toggle/delete/save/copy`）、[importSkills.ts](../../src/UI-next/features/skills/importSkills.ts)（来源选择/候选/跳过与拒绝/唯一 ASCII 名）。
- 页面状态：[skills/state.ts](../../src/UI-next/features/skills/state.ts)；action/reducer 在 [app/state/types.ts](../../src/UI-next/app/state/types.ts)、[app/state/reducer.ts](../../src/UI-next/app/state/reducer.ts)；页面文档 [components/SkillPane.md](components/SkillPane.md)。
- WP4.3 进度：S3 源编辑与 S4 备份恢复已落地（仅当前工作区 project-dsh；SHA-256 CAS、冲突保留、脏草稿重载确认、只读复制入口；备份列表/二次确认恢复/迟到丢弃）；不要把备份入口塞进导入路径。
- 测试：旧 [tests/UI/viewmodel/skills.test.ts](../../tests/UI/viewmodel/skills.test.ts)、[tests/UI/view/skillEditors.test.ts](../../tests/UI/view/skillEditors.test.ts)、[tests/UI/model/sourceDiff.test.ts](../../tests/UI/model/sourceDiff.test.ts)；新 [selectors.test.ts](../../tests/UI-next/features/skills/selectors.test.ts)（6）、[commands.test.ts](../../tests/UI-next/features/skills/commands.test.ts)（3）、[SkillEditor.test.tsx](../../tests/UI-next/features/skills/SkillEditor.test.tsx)（4）、[importSkills.test.ts](../../tests/UI-next/features/skills/importSkills.test.ts)（11）、[SkillSourceEditor.test.tsx](../../tests/UI-next/features/skills/SkillSourceEditor.test.tsx)（9）、[SkillBackups.test.tsx](../../tests/UI-next/features/skills/SkillBackups.test.tsx)（10）、[SkillsPage.test.tsx](../../tests/UI-next/features/skills/SkillsPage.test.tsx)（28），加 [reducer.test.ts](../../tests/UI-next/app/state/reducer.test.ts) 的 2 条技能相关用例，合计 73 条。
- 约束：保存技能必须显式构造 `SkillRecord`，不得把 `tokens` 写回 store；正文超过 800000 字节拒绝保存；继承技能默认保存为当前工作区覆盖，全局保存需确认；删除本层技能同批移除配置集引用；导入只读 Markdown、逐条保存且保留成功项，只追加本层生效组并给新建/追加失败重试；DSH 源保存必须 SHA-256 CAS；只写当前工作区 project 来源 `.dsh/skills/**/SKILL.md`；冲突时保留本地文本且禁止继续保存，重载脏草稿需二次确认；只读来源不渲染可保存编辑器；备份最多 20 份；插件/用户/全局源只读。

### 改配置集 / 组编辑 / 生效组

- 旧 UI：[ManageList.tsx](../../src/UI/view/components/ManageList.tsx)、[GroupEditor.tsx](../../src/UI/view/components/GroupEditor.tsx)、[Modals.tsx](../../src/UI/view/components/Modals.tsx)、[useAppViewModel.tsx](../../src/UI/viewmodel/useAppViewModel.tsx)。
- 新 UI 落点（WP5.1 已落地）：
  - [GroupsPage.tsx](../../src/UI-next/features/groups/GroupsPage.tsx)：两栏/窄宽 Drawer、生效切换、提示词与 DSH 目录加载、存储锁入口；[GroupEditor.tsx](../../src/UI-next/features/groups/GroupEditor.tsx)；[GroupList.tsx](../../src/UI-next/features/groups/GroupList.tsx)；[StoreLocksModal.tsx](../../src/UI-next/features/groups/StoreLocksModal.tsx)。
  - 纯函数：[selectors.ts](../../src/UI-next/features/groups/selectors.ts)（资源合并/计数/筛选/策略草稿/生效值）、[commands.ts](../../src/UI-next/features/groups/commands.ts)（`group.save/activate/delete/inherit/none`、`skill.policy`）。
  - 页面状态：[groups/state.ts](../../src/UI-next/features/groups/state.ts)；action/reducer 在 [app/state/types.ts](../../src/UI-next/app/state/types.ts)、[app/state/reducer.ts](../../src/UI-next/app/state/reducer.ts)；页面文档 [components/GroupsPage.md](components/GroupsPage.md)。
- 测试：[selectors.test.ts](../../tests/UI-next/features/groups/selectors.test.ts)（4）、[commands.test.ts](../../tests/UI-next/features/groups/commands.test.ts)（2）、[GroupsPage.test.tsx](../../tests/UI-next/features/groups/GroupsPage.test.tsx)（23，其中预览 6），加上 reducer 1 条；配置集 24 + 预览 15 = 39 条。
- 约束：空组即白名单；组头全选/清空只作用当前可见匹配；跨作用域只提示先切换；技能开关先草稿后保存；保存顺序 group→policy→activate；锁清理要二次确认与指纹 CAS；生效切换后由快照刷新摘要。

### 改预览 / token 估算

- 旧 UI：[Preview.tsx](../../src/UI/view/components/Preview.tsx)、[DetailView.tsx](../../src/UI/view/components/DetailView.tsx)。
- 新 UI 落点（WP5.2 已落地）：[PreviewPanel.tsx](../../src/UI-next/features/preview/PreviewPanel.tsx)、[selectors.ts](../../src/UI-next/features/preview/selectors.ts)、[tokenEstimate.ts](../../src/UI-next/features/preview/tokenEstimate.ts)、[PreviewDrawer.tsx](../../src/UI-next/app/PreviewDrawer.tsx)；页面文档 [components/PreviewPane.md](components/PreviewPane.md)。
- 纯函数：`selectPreviewModel`（预算/摘要/覆盖层/明细）、`buildEffectiveText`（缺技能正文返回 null）、`tokenEstimate` / `formatWindow` / `budgetLevel`。
- 测试：[tokenEstimate.test.ts](../../tests/UI-next/features/preview/tokenEstimate.test.ts)（4）、[selectors.test.ts](../../tests/UI-next/features/preview/selectors.test.ts)（5）、[GroupsPage.test.tsx](../../tests/UI-next/features/groups/GroupsPage.test.tsx) 中预览 6 条，合计 15 条。
- 约束：估算只用于展示，不参与注入决策；预算六段与旧 Preview 同口径；复制不含工具、缺技能正文中止；显式不使用配置集时预览为空且无覆盖层；宽 640/窄 420 共用 Drawer。

### 改 RPC / 传输 / 宿主契约

- 先读：[src/client/rpc.ts](../../src/client/rpc.ts)（唯一传输实现）、[src/client/hostPort.ts](../../src/client/hostPort.ts)（旧 UI 薄适配）、[src/UI-next/data/host.ts](../../src/UI-next/data/host.ts)（新 UI `PanelHost`）。
- 宿主：[src/host/http.ts](../../src/host/http.ts)（路由/错误映射）、[src/host/service.ts](../../src/host/service.ts)（命令分派）。
- 契约：[src/shared/types.ts](../../src/shared/types.ts)（`Command`/快照/DTO）。
- 测试：[tests/client/hostPort.test.ts](../../tests/client/hostPort.test.ts)、[tests/client/panelHost.test.ts](../../tests/client/panelHost.test.ts)、[tests/client/host-diff.test.ts](../../tests/client/host-diff.test.ts)（7 个 golden case 新旧 host 差分）、[tests/client/rpc-contract.test.ts](../../tests/client/rpc-contract.test.ts)（revision/root/commandScope）、[tests/client/wire-harness.ts](../../tests/client/wire-harness.ts)（fetch 捕获与断言）、[tests/fixtures/host-wire/manifest.json](../../tests/fixtures/host-wire/manifest.json)、[tests/host/http.test.ts](../../tests/host/http.test.ts)、[tests/host/service.test.ts](../../tests/host/service.test.ts)。
- 约束：改 RPC/Command 必须四端同步；`expectedRevision` 只在 `rpc.ts` 注入；错误用 `HostError` + `formatHostError`；host-wire fixtures 在 `tests/fixtures/host-wire/`。

### 改状态 / 命令队列 / 作用域

- 新 UI 状态层（WP1.0 已落地）：[types.ts](../../src/UI-next/app/state/types.ts)、[reducer.ts](../../src/UI-next/app/state/reducer.ts)、[selectors.ts](../../src/UI-next/app/state/selectors.ts)、[DispatchContext.tsx](../../src/UI-next/app/state/DispatchContext.tsx)、[StateContext.tsx](../../src/UI-next/app/state/StateContext.tsx)、[AppStateProvider.tsx](../../src/UI-next/app/state/AppStateProvider.tsx)。
- 页面切片：[prompts/state.ts](../../src/UI-next/features/prompts/state.ts)、[skills/state.ts](../../src/UI-next/features/skills/state.ts)、[mcp/state.ts](../../src/UI-next/features/mcp/state.ts)、[groups/state.ts](../../src/UI-next/features/groups/state.ts)、[preview/state.ts](../../src/UI-next/features/preview/state.ts)。
- 入口：生产 slot 由 [src/client/index.tsx](../../src/client/index.tsx) 注册，内部用 `createPanelHost` + [PanelRoot.tsx](../../src/UI-next/app/PanelRoot.tsx) + [NextApp.tsx](../../src/UI-next/app/NextApp.tsx)，首快照前显示 `Bootstrap`，`ensureStyles()` 注入 [styles/index.css](../../src/UI-next/styles/index.css)；独立入口 [view/main.tsx](../../src/UI-next/view/main.tsx) 复用同一 `PanelRoot`，先渲染 loading 再取快照（不再是模块级 await）。
- 队列（WP1.0.1 已落地）：[commandQueue.ts](../../src/UI-next/app/commandQueue.ts)、[CommandQueueProvider.tsx](../../src/UI-next/app/CommandQueueProvider.tsx)、[useCommandQueue.ts](../../src/UI-next/shared/hooks/useCommandQueue.ts)；命令类型用 [shared/types.ts](../../src/shared/types.ts) 的 `CommandInput`，`expectedRevision` 只在 [rpc.ts](../../src/client/rpc.ts) 发送前盖当前值；测试见 [commandQueue.test.ts](../../tests/UI-next/app/commandQueue.test.ts) 与 [useCommandQueue.test.tsx](../../tests/UI-next/shared/hooks/useCommandQueue.test.tsx)。
- 旧 UI（只读参考）：[useAppViewModel.tsx](../../src/UI/viewmodel/useAppViewModel.tsx)、[state.ts](../../src/UI/viewmodel/state.ts)。
- 测试：[reducer.test.ts](../../tests/UI-next/app/state/reducer.test.ts)、[selectors.test.ts](../../tests/UI-next/app/state/selectors.test.ts)、[immutable.test.ts](../../tests/UI-next/shared/lib/immutable.test.ts)、[NextApp.test.tsx](../../tests/UI-next/app/NextApp.test.tsx)。
- 约束：禁止 `cloneState`；禁止 render 期写 ref；selector 接收各自 slice；`scopeKey` 必须等于 `${kind}:${id ?? ''}`；作用域切换丢弃迟到响应；异步放事件/自定义 Hook。

### 改 Shell / 主题 / 共享组件

- 新 UI Shell（WP1.2 已落地）：[AppShell.tsx](../../src/UI-next/app/AppShell.tsx)、[PanelRoot.tsx](../../src/UI-next/app/PanelRoot.tsx)、[Bootstrap.tsx](../../src/UI-next/app/Bootstrap.tsx)、[TopBar.tsx](../../src/UI-next/app/TopBar.tsx)、[PageTabs.tsx](../../src/UI-next/app/PageTabs.tsx)、[ScopeRail.tsx](../../src/UI-next/app/ScopeRail.tsx)、[ErrorBoundary.tsx](../../src/UI-next/app/ErrorBoundary.tsx)、[usePanelNavigation.ts](../../src/UI-next/app/usePanelNavigation.ts)、[PanelHostProvider.tsx](../../src/UI-next/app/PanelHostProvider.tsx)。
- 新 UI 主题（WP1.1 已落地）：[tokens.ts](../../src/UI-next/theme/tokens.ts)、[ThemeBridge.tsx](../../src/UI-next/theme/ThemeBridge.tsx)、[AppProviders.tsx](../../src/UI-next/app/AppProviders.tsx)、[styles/index.css](../../src/UI-next/styles/index.css)。
- CSP（S8）：`ThemeBridge` 读取页面首个 `script[nonce]` 并传给 antd `ConfigProvider csp`；严格 `script-src`/`style-src` 只用 nonce 的实测见 `.omd/specs/ui-migration-s8-evidence.md`。宿主需在 HTML/响应头提供同一 nonce。
- 旧 UI 参考：[App.tsx](../../src/UI/view/App.tsx)、[styles.css](../../src/UI/styles.css)、[Modals.tsx](../../src/UI/view/components/Modals.tsx)、[Toast.tsx](../../src/UI/view/components/Toast.tsx)。
- 测试：[tokens.test.ts](../../tests/UI-next/theme/tokens.test.ts)、[ThemeBridge.test.tsx](../../tests/UI-next/theme/ThemeBridge.test.tsx)、[PanelRoot.test.tsx](../../tests/UI-next/app/PanelRoot.test.tsx)、[PageTabs.test.tsx](../../tests/UI-next/app/PageTabs.test.tsx)、[Shell.test.tsx](../../tests/UI-next/app/Shell.test.tsx)、[ErrorBoundary.test.tsx](../../tests/UI-next/app/ErrorBoundary.test.tsx)。
- 组件文档（WP1.5 / WP6.4）：[AppShell.md](components/AppShell.md)、[PageTabs.md](components/PageTabs.md)、[ScopeRail.md](components/ScopeRail.md)、[AppRuntime.md](components/AppRuntime.md)。
- 约束：`prefixCls="csmm"`；`getPopupContainer` 挂回面板；共享层无业务语义；Modal/Drawer 焦点与滚动锁走查；严格 CSP 下由宿主提供 `script[nonce]`，不得把 `unsafe-inline` 作为样式来源。

### 改共享 UI / hooks

- 共享组件（WP1.3 已落地）：[PanelDrawer.tsx](../../src/UI-next/shared/ui/PanelDrawer.tsx)、[ResourceListShell.tsx](../../src/UI-next/shared/ui/ResourceListShell.tsx)、[PreviewDrawer.tsx](../../src/UI-next/app/PreviewDrawer.tsx)、[IconButton.tsx](../../src/UI-next/shared/ui/IconButton.tsx)、[StatusTag.tsx](../../src/UI-next/shared/ui/StatusTag.tsx)、[EmptyState.tsx](../../src/UI-next/shared/ui/EmptyState.tsx)、[LoadingState.tsx](../../src/UI-next/shared/ui/LoadingState.tsx)、[ErrorState.tsx](../../src/UI-next/shared/ui/ErrorState.tsx)、[TokenStat.tsx](../../src/UI-next/shared/ui/TokenStat.tsx)、[DetailHeader.tsx](../../src/UI-next/shared/ui/DetailHeader.tsx)、[EntityRow.tsx](../../src/UI-next/shared/ui/EntityRow.tsx)、[KeyValueEditor.tsx](../../src/UI-next/shared/ui/KeyValueEditor.tsx)。
- 共享 hooks：[useConfirm.tsx](../../src/UI-next/shared/hooks/useConfirm.tsx)、[useToast.tsx](../../src/UI-next/shared/hooks/useToast.tsx)、[useLocalStorage.ts](../../src/UI-next/shared/hooks/useLocalStorage.ts)、[useCopy.ts](../../src/UI-next/shared/hooks/useCopy.ts)、[useMediaQuery.ts](../../src/UI-next/shared/hooks/useMediaQuery.ts)、[useColorScheme.ts](../../src/UI-next/shared/hooks/useColorScheme.ts)、[useHotkeys.ts](../../src/UI-next/shared/hooks/useHotkeys.ts)、[useDirtyGuard.ts](../../src/UI-next/shared/hooks/useDirtyGuard.ts)。
- 纯函数：[immutable.ts](../../src/UI-next/shared/lib/immutable.ts)、[scope.ts](../../src/UI-next/shared/lib/scope.ts)、[format.ts](../../src/UI-next/shared/lib/format.ts)、[errors.ts](../../src/UI-next/shared/lib/errors.ts)。
- 组件文档：[components/README.md](components/README.md) 与各组件页。
- 测试：[useConfirm.test.tsx](../../tests/UI-next/shared/hooks/useConfirm.test.tsx)、[useToast.test.tsx](../../tests/UI-next/shared/hooks/useToast.test.tsx)、[useLocalStorage.test.tsx](../../tests/UI-next/shared/hooks/useLocalStorage.test.tsx)、[useChrome.test.tsx](../../tests/UI-next/shared/hooks/useChrome.test.tsx)、[format.test.ts](../../tests/UI-next/shared/lib/format.test.ts)、[errors.test.ts](../../tests/UI-next/shared/lib/errors.test.ts)、[primitives.test.tsx](../../tests/UI-next/shared/ui/primitives.test.tsx)、[KeyValueEditor.test.tsx](../../tests/UI-next/shared/ui/KeyValueEditor.test.tsx)、[PanelDrawer.test.tsx](../../tests/UI-next/shared/ui/PanelDrawer.test.tsx)、[ResourceListShell.test.tsx](../../tests/UI-next/shared/ui/ResourceListShell.test.tsx)、[PreviewDrawer.test.tsx](../../tests/UI-next/app/PreviewDrawer.test.tsx)、[a11y.test.tsx](../../tests/UI-next/shared/ui/a11y.test.tsx)。
- 约束：共享层不读业务状态、不发 RPC；破坏性操作用 `useConfirm`；提示用 `useToast`；Drawer 焦点与面板滚动锁走 `PanelDrawer`；禁止裸 `Button icon`，用 `IconButton`。
- 无障碍（G2）：[a11y.test.tsx](../../tests/UI-next/shared/ui/a11y.test.tsx) 覆盖 15 个共享控件的 Tab 顺序与可访问名；`EntityRow` 主按钮 Enter、`IconButton` 空格可激活；`KeyValueEditor` 添加按钮与 `ResourceListShell` 搜索按钮有显式可访问名。

### 改 Markdown 展示 / frontmatter

- 组件（WP1.4 已落地）：[MarkdownView.tsx](../../src/UI-next/shared/ui/MarkdownView.tsx)；解析 [frontmatter.ts](../../src/UI-next/shared/lib/frontmatter.ts)；样式在 [styles/index.css](../../src/UI-next/styles/index.css)。
- 测试：[MarkdownView.test.tsx](../../tests/UI-next/shared/ui/MarkdownView.test.tsx)、[frontmatter.test.ts](../../tests/UI-next/shared/lib/frontmatter.test.ts)、夹具 [markdown.ts](../../tests/UI-next/fixtures/markdown.ts)。
- 约束：`skipHtml`；URL 白名单仅 `http:`/`https:`/`mailto:`；外链 `noreferrer noopener`；禁止 `dangerouslySetInnerHTML`；frontmatter 只展示不写回；代码块不做语法高亮；旧 inline 正则的嵌套强调/代码星号 bug 由测试固定。

### 改构建 / 测试 / 规范

- [vite.config.ts](../../vite.config.ts)（双入口 + RPC 代理）、[scripts/build.mjs](../../scripts/build.mjs)（host/client 两段 minify + metafile）、[scripts/check-bundle.mjs](../../scripts/check-bundle.mjs)（预算）、[scripts/gen-ai-symbols.mjs](../../scripts/gen-ai-symbols.mjs)（符号索引生成/校验）、[scripts/check-ai-index.mjs](../../scripts/check-ai-index.mjs)（本索引与 symbols 必填检查）。
- [package.json](../../package.json)：`verify` 是总门禁；`symbols:gen` / `symbols:check` 维护 C 层；`test:legacy` 迁移期保留。
- [eslint.config.js](../../eslint.config.js)、[.prettierrc](../../.prettierrc)、[vitest.config.ts](../../vitest.config.ts)、[tests/setup.ts](../../tests/setup.ts)。
- 约束：新增依赖先量 raw/gzip；client 预算 1.6 MB raw / 500 KB gzip；build 必须 minify；旧测试账本在 `.omd/specs/ui-migration-test-ledger.md`。

### 改 AI 索引 / 文档

- 本文件是 A 层唯一入口；组件文档模板在 [components/README.md](components/README.md)；C 层符号索引在 [symbols.json](symbols.json)；豁免在 [exceptions.json](exceptions.json)。
- 生成器：[scripts/gen-ai-symbols.mjs](../../scripts/gen-ai-symbols.mjs)；修改 `src/` 导出后跑 `npm run symbols:gen`，不要手改 `symbols.json`。
- 检查器：[scripts/check-ai-index.mjs](../../scripts/check-ai-index.mjs)；`npm run index:check` 先跑 `symbols:check`，再检查链接/必填文件/组件标题。
- 规则：新增导出组件必须有组件文档；新增页面必须有路由行；链接必须可点；symbols 必须与源码一致；`npm run index:check` 必须过。
