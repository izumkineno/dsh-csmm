# UI 迁移 parity 矩阵

> 本文件是 WP6.2 全量 parity 的唯一落点。范围覆盖 S1–S6、P1–P8、K1–K10、M1–M9、GR1–GR11、V1–V4、X1–X7；每行绑定旧行为、新实现与可复现证据。
> 状态：`pass` 已验证；`p1` 有记录的差异（含理由与 acceptedBy）；`n/a` 不适用。本表没有未覆盖项。
> 证据命令于 2026-12-04 实跑（S11 切换前）：`npm run verify` exit 0；test:next 48 files / 268 tests；test:legacy 357 pass；typecheck/lint/format/index 通过。S12 删除旧 UI 后改为 `test:host` 154 条（16 files）+ `test:next` 268 条，完整门禁见 `.omd/specs/ui-migration-s12-evidence.md`。S12.1 UX 加固新增 1 条 `Shell` 信任横幅用例；页签技能计数启动预热新增 1 条 Shell 用例，当前为 `test:next` 271 条（48 files，合计 425）。截图在 `.omd/baseline/`。

## 范围与代码

- Shell/跨页：`src/UI/app/{AppShell,PageTabs,ScopeRail,TopBar,DirtyState,usePanelNavigation}.tsx`；测试 `tests/UI/app/{Shell,PageTabs,NextApp,PreviewDrawer,ErrorBoundary}.test.tsx`、`tests/UI/shared/ui/a11y.test.tsx`。
- 提示词：`src/UI/features/prompts/**`；测试 `PromptsPage.test.tsx`、`selectors.test.ts`、`customPrompt.test.ts`、`commands.test.ts`。
- 技能：`src/UI/features/skills/**`；测试 `SkillsPage.test.tsx`、`SkillEditor.test.tsx`、`SkillSourceEditor.test.tsx`、`SkillBackups.test.tsx`、`importSkills.test.ts`、三个纯函数测试。
- MCP：`src/UI/features/mcp/**`；测试 `McpPage.test.tsx`、`serverForm.test.ts`、`commands.test.ts`、`selectors.test.ts`。
- 配置集/预览：`src/UI/features/groups/**`、`features/preview/**`；测试 `GroupsPage.test.tsx`、`PreviewPanel.test.tsx`、`selectors.test.ts`、`tokenEstimate.test.ts`。
- 宿主/旧 UI：旧行为取证见 tag `pre-ui-switch`（`src/UI/view/**` 与 `src/UI/viewmodel/**` 已在 S12 删除）；当前实现只读 `src/client/rpc.ts` 与 `src/UI/data/host.ts`。

## S1–S6 Shell

| ID  | 旧行为                                              | 新实现                                                                                                                            | 状态 | 验证方式与证据                                                                                                                                                         |
| --- | --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1  | 顶栏/作用域栏切换全局或工作区，数据重载；当前页保留 | `ScopeRail`/`ScopeSelect` 调 `usePanelNavigation.switchScope`；先确认未保存更改，再 dispatch `scope/changed` 并带工作区 root 重载 | pass | `Shell.test.tsx` “refreshes in place, switches scope with the workspace root and focuses the main region”；dirty guard 由同文件“asks before refreshing…”覆盖           |
| S2  | 页签切换保留页面状态；有脏草稿时拦截                | `PageTabs` 受控 `activeKey`；`DirtyProvider` 汇总页面 dirty，切换前 antd `useConfirm` 询问“继续编辑/放弃更改并切换”               | pass | `PageTabs.test.tsx` “asks before switching away from a dirty page”；`NextApp.test.tsx` “switches across all four real pages”                                           |
| S3  | 刷新重新 load；失败保留旧内容并显示错误             | `AppShell` 刷新前确认 dirty；`bootstrap/loading` 不清 catalog，失败保留旧数据并置错误，页面提供重试                               | pass | `Shell.test.tsx` 刷新用例；`McpPage.test.tsx` “shows loading, then an error with retry, then recovers”；`reducer.test.ts` bootstrap 语义                               |
| S4  | 预览开关打开右栏/Drawer，不触发加载                 | `GroupsPage` 打开 `PreviewDrawer`（`PanelDrawer`）；数据由 `selectPreviewModel` 本地计算                                          | pass | `GroupsPage.test.tsx` “opens the preview drawer with budget and effective summary”；`PreviewDrawer.test.tsx` “composes PanelDrawer with a preview title and content”   |
| S5  | 宿主不可达显示错误与重试，不显示 mock               | `ResourceListShell` 错误优先；页面用 `ErrorState`/Alert + 重试，所有数据来自 `PanelHost`                                          | pass | `McpPage.test.tsx` “shows loading, then an error with retry, then recovers”；`ResourceListShell.test.tsx`；`PromptsPage.test.tsx` live prompt retry                    |
| S6  | 窄宽可用、无横向滚动；200% 可操作                   | 容器查询 767px；MCP/技能/配置集详情用 `PanelDrawer`；表格/编辑器自适应                                                            | pass | `McpPage.test.tsx` “uses a panel drawer for detail at narrow width”；`SkillsPage.test.tsx` narrow drawer；`GroupsPage.test.tsx` narrow drawer；200% 视觉走查在 S8 复核 |

## P1–P8 提示词

| ID  | 旧行为                             | 新实现                                                                          | 状态 | 验证方式与证据                                                                                                                                                         |
| --- | ---------------------------------- | ------------------------------------------------------------------------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | 按来源分组、计数、折叠             | `selectPromptGroups` + `ResourceListShell`；组计数 Badge/折叠持久化，搜索时展开 | pass | `PromptsPage.test.tsx` “groups the catalog, shows details and copies the full text”；`selectors.test.ts` “merges own, live, context and tool entries into four groups” |
| P2  | 搜索过滤、清空、空态               | `prompts/queryChanged` + selector 过滤；空结果由 ResourceListShell 空态呈现     | pass | `selectors.test.ts` “filters by type and query and counts scoped entries”；`PromptsPage.test.tsx` 分组搜索与 live retry                                                |
| P3  | 选中详情：标题/描述/来源/正文/标签 | `PromptDetail` + `MarkdownView`；来源/启用/选中态 Tag                           | pass | `PromptsPage.test.tsx` 首条详情断言；`MarkdownView.test.tsx` GFM/外链/任务列表                                                                                         |
| P4  | 新建自定义：校验、保存、列表更新   | `CustomPromptModal` + `custom.save`；标题必填、同作用域重名校验                 | pass | `PromptsPage.test.tsx` “validates and saves a new custom prompt”；`customPrompt.test.ts` 校验/构造                                                                     |
| P5  | 编辑自定义：初始值、保存、取消     | `CustomPromptModal` 以 `base` 回填；保存走 `custom.save`，取消不写              | pass | `PromptsPage.test.tsx` “edits an existing custom prompt with its initial values”；`customPrompt.test.ts`                                                               |
| P6  | 删除自定义：确认、删除、失败提示   | `useConfirm` + `custom.delete`；失败保留详情                                    | pass | `PromptsPage.test.tsx` “toggles and deletes a custom prompt after confirmation”；`commands.test.ts`                                                                    |
| P7  | 复制正文，成功/失败反馈            | `useCopy` + “复制全文”；失败 toast                                              | pass | `PromptsPage.test.tsx` 首条复制与失败；`useCopy` 由共享 hook；legacy 旧行为对等                                                                                        |
| P8  | 空/错/载三态齐全                   | `ResourceListShell` loading/error/empty；live prompt 读取失败显示可重试 Alert   | pass | `PromptsPage.test.tsx` “shows a retry when the live prompt read fails”；`ResourceListShell.test.tsx`                                                                   |

## K1–K10 技能

| ID  | 旧行为                                   | 新实现                                                                                | 状态 | 验证方式与证据                                                                                                                          |
| --- | ---------------------------------------- | ------------------------------------------------------------------------------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------- |
| K1  | 插件/DSH 三来源、分组、计数、筛选        | `selectPluginSkillRows`/`selectDshRows`；来源分组与筛选                               | pass | `SkillsPage.test.tsx` “lists plugin and DSH skills…”；`selectors.test.ts` 两条筛选/分组用例                                             |
| K2  | 选中加载正文、切换、缓存、错误           | `skills.texts` 缓存；按 scopeKey + name 丢弃迟到响应；失败重试                        | pass | `SkillsPage.test.tsx` “discards a plugin text response after the scope changed”“retries a failed plugin text read…”                     |
| K3  | 策略草稿/保存/放弃/继承只读              | `SkillPolicyModal` + `skill.policy`；草稿按技能/动作保存，失败保留；继承来源只读      | pass | `SkillsPage.test.tsx` “saves a DSH policy…” “keeps the policy dialog open…”；`selectors.test.ts` policy actions                         |
| K4  | 文件/目录导入、重名、预览、结果          | `ImportDialog` + `planSkillImport`；逐条 `skill.save`、失败汇总、重名跳过             | pass | `importSkills.test.ts` 11 条；`SkillsPage.test.tsx` 导入成功/部分失败/untrusted/cancel/组追加                                           |
| K5  | 插件技能编辑：表单、校验、保存、列表更新 | `SkillEditor` 五字段草稿；字节上限、Ctrl+S、保存/还原                                 | pass | `SkillEditor.test.tsx` 4 条；`SkillsPage.test.tsx` “edits and saves a plugin skill”“saves a dirty plugin skill with Ctrl+S”             |
| K6  | 策略保存后宿主重注册、UI 提示、缓存失效  | `skill.policy` 由宿主重注册；页面刷新目录并提示                                       | pass | `SkillsPage.test.tsx` “saves a DSH policy after confirmation and refreshes the catalog”；`tests/host/skillPolicy.test.ts`               |
| K7  | 源编辑 SHA 冲突：提示、重载、不覆盖      | `SkillSourceEditor` 七态；CAS 冲突保留本地文本、显示 SHA、禁止保存，提供复制/重载     | pass | `SkillSourceEditor.test.tsx` “keeps the local text and shows the current SHA after a conflict”                                          |
| K8  | 备份列表、确认、恢复、失败               | `SkillBackups` 列表/二次确认/CAS 恢复；失败保留草稿；迟到丢弃                         | pass | `SkillBackups.test.tsx` 10 条；`SkillSourceEditor.test.tsx` adopt/失败 2 条；R-A4 实跑                                                  |
| K9  | 只读/权限错误：禁用或错误，不写          | 非工作区/未信任/project-agents/缺 SHA 显示只读原因；不渲染可保存编辑器                | pass | `SkillSourceEditor.test.tsx` “shows the read-only reason and copy entry for project .agents skills”；`SkillBackups.test.tsx` 只读不请求 |
| K10 | 脏状态导航拦截/放弃/继续                 | `useDirtyGuard` + `DirtyProvider`；页签/刷新/作用域切换统一确认；源编辑器重载自身确认 | pass | `PageTabs.test.tsx` dirty 用例；`Shell.test.tsx` dirty 刷新；`SkillSourceEditor.test.tsx` 脏草稿重载确认                                |

## M1–M9 MCP

| ID  | 旧行为                                           | 新实现                                                                            | 状态 | 验证方式与证据                                                                                                                                                    |
| --- | ------------------------------------------------ | --------------------------------------------------------------------------------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1  | 全局/工作区分组、搜索、状态、工具数、传输/作用域 | `McpList` + `ResourceListShell`；本层在前、继承追加；`StatusTag` 与地址           | pass | `selectors.test.ts` 5 条；`McpPage.test.tsx` 列表+搜索+详情；截图 `next-wp22-new-mcp.png`                                                                         |
| M2  | 新建：名称/重复、stdio/http 必填、env/header     | `ServerFormModal` + `serverForm.ts`；`mcp.save`，密钥只进 secrets                 | pass | `serverForm.test.ts` 10 条；`commands.test.ts`；McpPage 新建用例                                                                                                  |
| M3  | 编辑回填、名称锁定、Bearer 不回显、取消不写      | 编辑模式 name disabled；空密钥保留；取消只关闭                                    | pass | `McpPage.test.tsx` “edits a server and saves through mcp.save without a status field”；serverForm 用例                                                            |
| M4  | 删除确认、删除/本层停用、失败保留                | `useConfirm` + `mcp.delete`；继承定义走本层停用；失败 toast                       | pass | `McpPage.test.tsx` 删除确认/继承停用/删除失败 3 条                                                                                                                |
| M5  | 测试连接结果只更新展示，不写配置                 | `host.testConnection` → `mcp/tested`；展示协议/服务器信息/工具数/耗时，不写 store | pass | `McpPage.test.tsx` “shows real probe facts and discovered tools with descriptions”；“invalidates the previous probe after a configuration change”；断言未发写命令 |
| M6  | 测试失败/超时可重试                              | `mcp.testStatuses` + Alert + 重试按钮；不写 server                                | pass | `McpPage.test.tsx` “reports a failed connection and allows retry”                                                                                                 |
| M7  | 工具搜索、全选、清空、保存                       | `McpTools`；工具名/描述来自最近探测，全选当前结果、清空、`mcp.tools` 保存         | pass | `McpPage.test.tsx` “saves tool selection through mcp.tools in the record scope”；`selectors.test.ts` 工具草稿/探测 overlay                                        |
| M8  | 启停开关；继承定义先复制到本层                   | `mcp.toggle`；开关 aria-label 随状态变化                                          | pass | `McpPage.test.tsx` “toggles a server from the detail switch”；`commands.test.ts`                                                                                  |
| M9  | 空/错/载三态                                     | `ResourceListShell` 三态 + 空提示；错误重试                                       | pass | `McpPage.test.tsx` 三态与空态；`ResourceListShell.test.tsx`；截图 `next-wp22-narrow-320-list.png`                                                                 |

## GR1–GR11 配置集

| ID   | 旧行为                             | 新实现                                                    | 状态 | 验证方式与证据                                                                                                                                   |
| ---- | ---------------------------------- | --------------------------------------------------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| GR1  | 组列表、活跃标记、成员计数         | `GroupsPage` + `GroupList`；`GroupStatus`/计数            | pass | `GroupsPage.test.tsx` “lists groups, selects the first one, and renders member counts”                                                           |
| GR2  | 新建组：校验、保存、选中           | `createEmptyGroup` + `group.save`；自动唯一名并选中       | pass | `GroupsPage.test.tsx` “creates an empty group with the next unique name”；`commands.test.ts`                                                     |
| GR3  | 重命名：校验、保存                 | 名称输入 + `groupSaveCommand` 带新名称                    | pass | `GroupsPage.test.tsx` “toggles a tool into the draft and saves it through the queue”（含“重命名组”）；`commands.test.ts` “saves renamed groups…” |
| GR4  | 删除组确认、活跃组处理             | `useConfirm` + `group.delete`；删除后清空编辑器           | pass | `GroupsPage.test.tsx` “deletes the selected group after confirmation and clears the editor”                                                      |
| GR5  | 四类成员选择/取消、计数、保存      | `GroupEditor` 四类集合；section/tool/mcp/skill 勾选与计数 | pass | `GroupsPage.test.tsx` 工具勾选；`selectors.test.ts` 四类合并/计数；预览打开摘要                                                                  |
| GR6  | 全选/清空/搜索                     | `GroupEditor` 工具全选/清空；搜索过滤当前结果             | pass | `GroupsPage.test.tsx` “全选工具/清空工具”；`selectors.test.ts` “filters by query and selection”                                                  |
| GR7  | 保存/放弃、命令、反馈、dirty 清除  | 保存走队列，成功刷新；还原清 drafts                       | pass | `GroupsPage.test.tsx` “reverts unsaved member and policy changes”“toggles a tool…saves”；`commands.test.ts`                                      |
| GR8  | 活跃组切换，生效摘要/预览更新      | `group.activate`；保存后激活，激活不保存                  | pass | `GroupsPage.test.tsx` “confirms activation and writes the group before activating it”“activates without saving when nothing is dirty”            |
| GR9  | 继承只读、来源说明、不可改         | 非本作用域组只读 Alert；禁止编辑                          | pass | `GroupsPage.test.tsx` “renders inherited groups read-only in a workspace scope”                                                                  |
| GR10 | 空组即白名单提示，工具全拒语义不变 | 空组成员提示“所有提示词段与工具都会被拒绝”；宿主语义不变  | pass | `GroupsPage.test.tsx` “warns that an empty group rejects every prompt and tool”；`tests/host/materialize.test.ts` 空组拒绝                       |
| GR11 | store 锁列表、清除确认、结果       | `listStoreLocks`/`clearStoreLock`；锁表 Modal + 二次确认  | pass | P1 行；`GroupsPage.test.tsx` 锁表 4 条（缺失接口/读取失败/清除失败/成功）                                                                        |

## V1–V4 预览

| ID  | 旧行为                         | 新实现                                                             | 状态 | 验证方式与证据                                                                                      |
| --- | ------------------------------ | ------------------------------------------------------------------ | ---- | --------------------------------------------------------------------------------------------------- |
| V1  | token 预算、百分比、上限一致   | `tokenEstimate` + `selectPreviewModel` + Progress                  | pass | `tokenEstimate.test.ts` 4 条；`selectors.test.ts` 预算分解；`GroupsPage.test.tsx` 预览预算          |
| V2  | 生效摘要：活跃组/覆盖层/条目数 | `PreviewPanel` 摘要 + `previewWinningLayer`/`previewCoveredLayers` | pass | `selectors.test.ts` “reports the inherited winner and the covered lower layer”；GroupsPage 预览摘要 |
| V3  | 复制生效文本与反馈             | `buildEffectiveText` + `useCopy`；技能正文缺失中止                 | pass | `GroupsPage.test.tsx` 复制成功/缺失/失败 3 条；`selectors.test.ts` 复制文本                         |
| V4  | 空态引导                       | “当前作用域没有生效配置集” Empty；加载/错误也有独立态              | pass | `PreviewPanel.test.tsx` 3 条；`GroupsPage.test.tsx` “shows the preview empty state…”                |

## X1–X7 跨页

| ID  | 旧行为                              | 新实现                                                                       | 状态 | 验证方式与证据                                                                                                                                                                          |
| --- | ----------------------------------- | ---------------------------------------------------------------------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| X1  | 错误展示 code/message、重试、不泄露 | `formatHostError` + `ErrorState`/Alert；页面错误可重试                       | pass | `McpPage.test.tsx` 失败重试；`PromptsPage.test.tsx` live retry；`SkillSourceEditor.test.tsx` 非冲突错误；`errors.test.ts`                                                               |
| X2  | 加载/骨架无布局跳动                 | `ResourceListShell` 固定行 Skeleton；`LoadingState` 固定 rows；预览固定 rows | p1   | `ResourceListShell.test.tsx`、`PreviewPanel.test.tsx`；无独立 CLS 像素测量，记录为无差异（骨架固定高度），acceptedBy：记录无差异，S8 视觉复核（320/768/1440 截图与 768 详情抽屉无跳动） |
| X3  | 键盘/焦点全流程，焦点可见           | antd 原语 + skip link/主区焦点；Drawer 关闭回触发控件；Ctrl+S                | pass | `a11y.test.tsx` 15 控件键盘；`PanelDrawer.test.tsx`；Shell/三页窄宽 Escape 焦点用例                                                                                                     |
| X4  | 深色对比度/边框/弹层                | ThemeBridge token + 面板容器；浅/深截图已归档                                | pass | `ThemeBridge.test.tsx`；`.omd/baseline/next-g2-light.png`、`next-wp22-*.png`、`next-wp31/41/51/52-*.png`；S8 复走查                                                                     |
| X5  | 包体不超预算                        | minify + `check:bundle`；新 UI 由 Vite 构建                                  | pass | `npm run check:bundle`：index 52,760/300,000 B、gzip 16,173/100,000 B；client 1,489,394/1,600,000 B、gzip 472,510/500,000 B                                                             |
| X6  | UI/日志/快照无 secrets              | 密钥只进 secrets；原文 allowlist 仅键名；快照只暴露 envKeys/headerKeys       | pass | `McpPage.test.tsx` 原文脱敏/复制；`commands.test.ts` secrets 不入 server；host secret 测试；`check-fixtures-secrets`                                                                    |
| X7  | 单一 UI，无旧实现残留               | 旧 MVVM UI/旧测试/`index.next.html` 已删除；`src/UI` 为新 React 实现         | pass | 旧 UI 目录/`hostPort`/`index.next.html` tracked 0；`tests/UI` 为新 Vitest/RTL 套件；精确旧术语 grep 0；S12 证据见 `.omd/specs/ui-migration-s12-evidence.md`                             |

## R-A4 备份/恢复演练（2026-12-04）

- 目标：验证配置集/技能源的备份与恢复路径；不改生产 store，使用 OS 临时工作区，演练后删除。
- 旧 UI 路径（S11 前记录，文件已随 S12 删除）：`npx tsx --test tests/UI/viewmodel/skills.test.ts tests/UI/view/skillEditors.test.ts` -> exit 0，105 pass；覆盖 `restoreDshSkillBackup` 成功/失败、备份列表渲染、确认文案与失败态。
- 新 UI 路径：`node node_modules/vitest/vitest.mjs run tests/UI/features/skills/SkillBackups.test.tsx tests/UI/features/skills/SkillSourceEditor.test.tsx` -> exit 0，19 pass（SkillBackups 10、SkillSourceEditor 9）。
- 宿主实跑：`npx tsx .omd/tmp/ra4-drill.ts` -> exit 0；临时工作区 `D:\Temp\dsh-csmm-ra4-DEL8P9`，技能 `ra4-drill`。初始 SHA-256 `67cc8824…d7689`，保存后 `5bd5eae5…f8bce8`，备份文件 `ra4-drill-6ad83120-67cc8824-2026-12-04T12-02-37-267Z.md`（31 B），恢复后 SHA 回到初始值，恢复前当前正文又生成 1 份备份（共 2 份），文件内容与初始一致。
- 清理：演练临时目录 `cleaned=true`（已删除）；未访问 `$DSH_HOME` 或真实 profile；演练脚本随后删除。工作树只保留新 UI 改动与文档。

## 结论与 G5

- 全表 55 行：S1–S6、P1–P8、K1–K10、M1–M9、GR1–GR11、V1–V4、X1–X7 均有旧行为、新实现、状态与证据；未覆盖项 0。
- P0 行全部 pass；M5 与旧 UI 一致（只显示宿主 testMsg，无耗时字段），未发现 P0 差异。X2 是唯一记录为 p1 的跨页视觉项：骨架行数固定，未做 CLS 像素测量，S8 视觉走查复核。
- S5 的 MCP 4 项尾部行为已关闭；S6 四页/预览三态已通过；S7 新增的 dirty guard 覆盖页签、刷新、作用域切换与源编辑器。
- S8 复核：320/768/1440 与 768 详情抽屉 30 项 `overflowX=false`；浅/深色、键盘、200% 缩放无 P0；X2 维持 p1（无 CLS 像素测量，视觉复核无跳动）；严格 CSP nonce 实测见 `.omd/specs/ui-migration-s8-evidence.md`。
- S11 复核：生产入口已切到 UI（`index.html` + `src/client/index.tsx`）；真实宿主 3080 在 1440×900 下四页可用、四页 `overflowX=false`，提示词与配置集抽屉正常；截图与哈希见 `.omd/specs/ui-migration-s11-evidence.md`。
- S12.1 复核：四页共享 `useNarrowPanel(860)`（S12.1 当时阈值；后统一为 1023，见 `src/UI/shared/hooks/useNarrowPanel.ts`）按容器判定，1440 真实宿主 shell 1160 为两栏、768 shell 488 为单列；配置集摘要替代标签墙、操作条置顶、筛选 ≤760 两行/≤520 单列；生效切换前确认；只读提示词无归属时打开回退组并提示；主区固定高度、列表与详情各自滚动，四页移除重复大标题并压缩主区/两栏/列表内边距。截图与哈希见 `.omd/specs/ui-ux-hardening-evidence.md`。
- 2026-12-05 搜索框上移：四页 `ResourceListShell` 经 `createPortal` 把搜索框投送到工具栏左侧；1440 搜索与筛选/操作同排，768/320 搜索独占一行、操作换行右对齐；窄宽主区内边距 8px/10px。`documentElement.scrollWidth==clientWidth` 在 768/320 实测。截图与哈希见 `.omd/specs/ui-ux-hardening-evidence.md`。
- G4：行为 parity 通过。G5：行为 parity 通过；S8 的 320/768/1440、浅/深色、键盘、200% 缩放、CSP 与规模走查已完成，最终签字等待 S15 后的独立 verifier。
