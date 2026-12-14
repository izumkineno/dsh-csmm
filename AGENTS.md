# AGENTS.md

dsh-csmm 是 DSH 插件：在全局 / 工作区两个作用域里管理提示词段、技能与 MCP，并把生效分组注入到每个 agent。

本文件是 agent 入口，只写：现在是什么、怎么跑、不能做什么、怎么提交。实现细节以 [README.md](README.md) 为准。

## 当前状态

- 迁移已完成：生产入口与独立预览均为新 React UI（`src/UI`，Ant Design 6），`index.html` 与 `src/client/index.tsx` 加载同一实现；旧版 UI 与 `index.next.html` 已在 WP7.2b S12 删除（`tests/` 根目录仍残留 5 个旧 UI 测试文件，见「已知残留」）。
- 0.2.0 已发布（2026-12-06，tag `v0.2.0`）：首个带 semver tag 的发布；[CHANGELOG.md](CHANGELOG.md) 记录破坏性变更（工作区信任必须显式 `trusted === true`、旧 UI 移除）与新增/修复。`package.json` 仍为 `private: true`，通过 Git tag / 本地目录分发，不发布 npm。
- MCP 能力边界：只做配置管理 + 按需短连接探测（connect → initialize → `tools/list` 后关闭）+ 工具目录/启停；不提供 OAuth、resources、prompts、旧 HTTP+SSE、`tools/call`、常驻会话或自动重连，也不向宿主注册工具。工具执行仍归 DSH 宿主。
- 已完成 Phase 0 的 WP0.1–WP0.6：基线、host-wire golden、`src/client/rpc.ts` 与 `PanelHost`、ESLint/Prettier/Vitest/RTL/build minify/包体预算、AI 索引 A 层、host 契约测试。
- Phase 1 的 WP1.0 已落地九切片状态层、slice-scoped selectors 与四页占位；WP1.0.1 已完成单例写队列、`CommandInput` 与作用域/迟到响应测试；WP1.1 已完成 antd 6 ConfigProvider、`prefixCls="csmm"`、弹层挂载与浅/深主题 token；WP1.2 已完成 Shell（AppShell/PanelRoot/Bootstrap、四页签、作用域栏、刷新、跳转主内容与窄宽容器查询）；WP1.3 已完成共享 UI/hook（PanelDrawer、ResourceListShell、确认/Toast/本地存储、复制/媒体/快捷键/脏数据守卫与共享原语）；WP1.4 已完成 MarkdownView 与 frontmatter 解析（GFM 表格/任务列表/嵌套列表/围栏语言/外链白名单）；WP1.5 已完成 AppShell/PageTabs/ScopeRail 三篇组件文档；WP1.6 已建立 `.omd/specs/ui-migration-freeze.md` 并签字；Phase 1 G2 已完成（共享组件测试、a11y 键盘走查、WP1.0 账本复核与冻结记录）；Phase 2 WP2.1 MCP 页已完成（列表/搜索/表单/启停/测试连接/工具选择/窄宽 PanelDrawer）；WP2.2 试点评估/G3 已完成（M1–M9 parity、Modal/Drawer 滚动锁与焦点、320 视口、包体与 CSP），WP3.1 提示词页已完成（列表/分组/搜索/详情/自定义新建编辑启停删除/复制/Markdown/三态/窄宽 Drawer）；WP4.1 技能页已完成（插件/DSH 列表与来源分组、详情与 SKILL.md、正文按需加载与作用域迟到丢弃、DSH 策略确认/重注册提示/失败保留、窄宽 Drawer）；WP5.1 配置集页已完成（列表/编辑器/四类成员/DSH 策略草稿/保存并生效/空组与继承提示/存储锁诊断/窄宽 Drawer）；WP5.2 上下文预览已完成（预算/生效摘要/明细/复制/空态/宽窄 Drawer）；WP4.2 S1 技能编辑已完成（Tabs 预览/编辑、草稿与脏标记、继承默认工作区覆盖/显式全局保存、800000 字节拒绝、删除并同步移除配置集引用、复制、启停）；WP4.2 S2 Markdown 导入已完成（多文件/目录预检、逐条保存保留成功项、本层生效组追加、新建/追加失败重试、未受信任禁用）；WP4.3 S3 DSH 源编辑器已完成（预览/源文件 Tabs、工作区 project 源 CAS 保存、空/超 800000 拒绝、冲突保留与 SHA/复制/重载、只读复制入口）；WP4.3 S4 备份恢复已完成（仅工作区 project-dsh、加载/空/错误、二次确认带当前 SHA 恢复、失败保留草稿、迟到响应丢弃）；WP6.2 S5 MCP 尾部 parity 已完成（脱敏原文/复制、配置集归属跳转；MCP 运行时后收窄为配置管理 + 按需短连接探测）；WP6.1 S6 四页集成已完成（四页真实组件切换与关键控件冒烟、预览 loading/error/retry 三态）；WP6.2 S7 全量 parity 与 R-A4 备份恢复演练已完成（55 行矩阵、dirty guard、旧/新 UI 备份恢复证据）；WP6.3 S8 三断点/主题/键盘/200%/CSP/规模走查已完成（320/768/1440 截图与哈希、768 详情抽屉、严格 CSP nonce、500 组/技能 134/300ms）；WP6.4 S9 组件文档覆盖与索引门禁已完成（23 篇组件文档、233 链接、AppRuntime 运行时文档）；WP7.1 S10 symbols 索引生成与例外清单已完成（826 symbols/157 files、稳定生成、空例外清单）；WP7.2a S11 生产入口切换已完成（pre-ui-switch tag、index.html/client 双入口切新 UI、client bundle 旧 UI 排除 guard、真实宿主四页截图）；WP7.2b S12 删除旧版 UI 与旧测试、将新 UI 目录更名为 `src/UI`（S12 后 571 symbols/113 files、208 链接；S12.1 后 572 symbols/114 files、209 链接）。S12.1 UX 加固：四页共享 `useNarrowPanel(1023)`（S12.1 初版为 860，后对齐样式里的容器查询断点）修复宽屏误走抽屉/空列；详情头可换行；配置集操作条置顶、已选成员改紧凑摘要、筛选 ≤760 两行/≤520 单列；列表描述两行截断、计数中性色；未信任工作区横幅提供 `trust.set` 入口；生效切换前确认并展示空组/无工具后果；只读提示词找不到归属时打开回退组并提示；抽屉与页内刷新文案去重；主区固定高度、列表与详情各自滚动；四页去掉重复大标题（保留视觉隐藏 h2），主区/两栏/列表内边距压缩，320 工具条换行后右对齐；资源列表清零 antd Listy 默认 12px/16px 行内边距，只保留行内 4px/6px。四页搜索框经 `createPortal` 门户到工具栏左侧（宽屏与筛选/操作同排，窄宽独占一行）；窄宽主区内边距压到 8px/10px。测试目录统一为 `tests/UI`（当前 50 个测试文件；用例数以 `npm test` 输出为准）；AppShell 挂载即用 `useDshCatalogWarmup` 预热 DSH 技能目录，页签技能计数无需先打开技能/配置集页（MCP 计数仍来自 bootstrap snapshot）。S13 发布验证完成：npm pack 497,846 B、隔离 profile 冒烟、pre-ui-switch 回滚（eb0280a）。S14 完成测试目录并入 `tests/UI` 与生产入口冒烟（df85daf）。S15 终验：`docs/ai/symbols.json` 572 symbols/114 files 与源码一致（重新生成无 diff），exceptions 为空，`index:check` 209 links/23 docs；G5 旧账本 336 条 pending 0（done 244、waived 92）；G6 tag `pre-ui-switch`=1fd52aa → 入口切换 2f30062 → 旧 UI 删除 ec8e7a7 同一发布窗口；最终 verify 与提交证据见 `.omd/specs/ui-migration-s15-evidence.md`。页签计数预热新增 `useDshCatalogWarmup.ts` 后，MCP 收窄后当前 symbols 661/136、AI 索引 227 links。S16 修复：MCP 页顶部只读发现 DSH 宿主 MCP（`ctx.mcpManager`），同作用域快照不再清空 DSH 技能目录。S17 修复：宿主 MCP 发现改为 `ctx.mcpManager.list()` ∪ Loader 中 `@deepseek-ai/dsh-mcp-client` 条目（含 disabled，标「插件」），配置集「技能」lane 同时展示作用域技能策略段（DSH 技能仍不参与组勾选）；当前 symbols 665/137、AI 索引 227 links（23 篇组件文档）。S18：runtime 来源技能可停用——agent 层同名影子遮蔽 global 层原件，注册后回读目录确认赢家、同层 first-wins 时回滚（运行时不会假停用；策略记录仍按界面显示）。
- `npm test` = `test:host` + `test:next`（用例数量以当次输出为准）。旧版 UI 的 336 条测试已逐条登记在 `.omd/specs/ui-migration-test-ledger.md`（done 244、waived 92，其中 90 条随旧 UI 删除由 Captain 签字，pending 0）；该账本是历史记录：表内 `npm run test:legacy` 脚本与 `tests/UI-next/` 目录已随旧 UI 删除，按账本命令无法复跑，当前可核对的是 `npm test` 的实际输出。
- 已知残留：`tests/mock.test.ts`、`tests/model.test.ts`、`tests/viewmodel.test.ts`、`tests/shared.test.ts`、`tests/wiring.test.ts` 是旧 UI 测试遗留文件，引用的 `src/mock`、`src/model`、`src/viewmodel`、`src/composition` 等模块已不存在；它们不在 `npm test` 的 glob 内，也不在任何 tsconfig 的 include 内。清理需单独授权。
- [README.md](README.md) 是当前实现的权威说明（安装、存储、RPC、开发、限制）。
- [docs/ai/INDEX.md](docs/ai/INDEX.md) 是 UI/功能路由的 AI 索引入口；新增或修改界面前先读它。
- [SPEC.md](SPEC.md) 是早期规范草案，仅作设计参考，不再是实现契约。
- [VSCODE-MAPPING.md](VSCODE-MAPPING.md) 只是概念类比，非规范。
- 浏览器测试资料在 `docs/`。

## 常用命令

```bash
npm install
npm test                 # 先运行宿主测试，再运行 UI 测试
npm run test:host        # 宿主/共享/传输层契约（tsx --test）
npm run test:next        # Vitest + RTL（jsdom）
npm run smoke:mcp        # 真实 stdio + HTTP MCP 冒烟
npm run typecheck        # 三份 tsc：host / ui / client
npm run lint             # ESLint flat config
npm run format:check     # Prettier
npm run build            # dist/index.js + dist/mcp-runtime.js + dist/client.js（minify）
npm run check:bundle     # raw/gzip 预算
npm run symbols:gen      # 生成 docs/ai/symbols.json
npm run symbols:check    # 校验符号索引与源码一致
npm run index:check      # symbols 校验 + AI 索引链接/必填文件/组件标题
npm run verify           # lint -> format -> typecheck -> test -> build -> bundle -> index
npm run dev              # 开发新 UI：/index.html
```

类型检查以三份分配置为准：`tsconfig.host.json`、`tsconfig.ui.json`、`tsconfig.client.json`。

## 目录

```
src/shared/   类型与作用域解析
src/host/     宿主：store / service / http RPC / materialize / prompts / sections
src/client/   浏览器侧传输层 rpc.ts 与面板挂载
src/UI/       新 React UI（antd 6 / feature folders / app state / shared）
tests/        shared + host + client 单测；tests/UI 为新 UI 的 Vitest/RTL
docs/ai/      AI 索引：INDEX.md、components/、exceptions.json、symbols.json（WP7.1）
```

## 硬规则

1. **不手改 profile**：不直接编辑 profile 的 `package.json` / `cordis.patch.yml`；安装用 `dsh plugin add` 或 `plugin_manager install_bundle`。
2. **密钥不进 store / 日志 / 快照**：密钥只写入 `secrets.json`（0600），快照只暴露 `envKeys` / `headerKeys`。
3. **作用域只有两个**：`global` 与 `workspace:<id>`；不引入会话层。工作区同名定义覆盖全局。
4. **空组即白名单**：存在生效组时，只有组内选中的提示词段与工具放行；工具名单为空即拒绝全部工具；但 `contexts` 与 `dsh-csmm:*` 始终保留。
5. **写路径受限**：只写 `$DSH_HOME/dsh-csmm/` 与 `<workspace>/.dsh/<workspace-id>/`；`.dsh/` 不入库。唯一受控例外：`skillSourceSave` 可改写当前工作区 project 来源的 `.dsh/skills/**/SKILL.md`（必须位于该工作区内、非符号链接）；写入前按 SHA-256 校验并在 `<workspace>/.dsh/<workspace-id>/skill-backups/` 留旧字节（0600，最多 20 份），原子写。项目 `.agents` 技能归 Git 管理，插件只读；不得写全局/用户技能源。`skillPolicy` 只写插件 store，不改 DSH 源。
6. **契约同步**：改 RPC 或 `Command` 时，同时更新 `src/shared/types.ts`、host、client 与 UI，避免两侧漂移。
7. **不要复活 mock**：面板数据只来自宿主 RPC；宿主不可达时显示错误与重试。
8. **声称完成前必须实跑**：`npm run verify`（含 `npm test`、三份 `tsc`、`npm run build`）；只报实际命令与结果。
9. **不主动做兼容**：没有明确要求兼容旧版本 / 旧数据时，禁止添加迁移、回退、双读双写、特性探测等兼容代码；旧字段直接删，旧语义直接用新规则替换，旧数据由用户自行处理。确需兼容时先问清范围与期限。
10. **UI 先查索引，新 UI 只用 antd**：修改/新增界面前必须先读 [docs/ai/INDEX.md](docs/ai/INDEX.md) 与同类组件文档；新 UI 的按钮、输入、选择、弹窗、抽屉、表单校验、提示、确认、Tabs、Tooltip 一律用 Ant Design 6；自研只保留领域组合（如组规则编辑、技能分栏编辑、预览排版），禁止新造交互原语。
11. **证据不足不下结论**：当结论需要综合多条证据推导时，禁止仅凭少量证据与思维惯性就立即输出结论；先核实证据是否足够支撑，不足就说明缺什么、继续查证或明确标注不确定性，不得把推测写成结论。
12. **单一 UI，禁止复活旧实现**：界面只写 `src/UI/`；生产入口 `index.html`/`src/client/index.tsx` 与独立预览都加载它，旧版 UI 已删除；不得恢复 `index.next.html` 或旧目录。
13. **React 主流规则**：组件/Hook 必须纯；不在 render 期写 ref/state；不就地修改共享快照；状态用 `useReducer` + 不可变 helper；Effect 只同步外部系统；Hooks 只在顶层；props/state 是不可变快照；异步放事件处理器或自定义 Hook。
14. **AI 索引同步**：新增/修改页面、组件、RPC、`Command`，必须同步更新 [docs/ai/INDEX.md](docs/ai/INDEX.md) 与对应组件文档；`npm run index:check` 必须通过。

## 提交规范

使用 Conventional Commits，**冒号后面的摘要用中文**：

```
<type>(<scope>): <中文摘要>
```

- `type` 用英文：`feat` / `fix` / `docs` / `refactor` / `test` / `build` / `chore`。
- `scope` 可选，用英文：`ui` / `host` / `client` / `shared`。
- 冒号后必须中文，简洁说明做了什么；不以句号结尾。
- 一次提交只做一件事；需要时在正文写动机与验证命令。

示例：

```
feat(ui): 支持提示词段开关
fix(host): 修复工作区信任读取
docs: 重写 README
refactor(host): 拆分提示词注入模块
```

## 文档指针

| 需要什么                      | 去哪里                                                                                                                                                             |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 版本变更 / 发布记录           | [CHANGELOG.md](CHANGELOG.md)                                                                                                                                       |
| 安装、存储布局、RPC、限制     | [README.md](README.md)                                                                                                                                             |
| AI 路由 / 组件目录 / 索引规则 | [docs/ai/INDEX.md](docs/ai/INDEX.md)                                                                                                                               |
| 技能与提示词语义              | [docs/SKILL-PROMPT-SEMANTICS.md](docs/SKILL-PROMPT-SEMANTICS.md)                                                                                                   |
| 错误码 / 警告码 / 提示格式    | [docs/ERROR-CODES.md](docs/ERROR-CODES.md)                                                                                                                         |
| 日志字段 / 事件命名 / 脱敏    | [docs/LOGGING.md](docs/LOGGING.md)                                                                                                                                 |
| 早期设计草案（参考）          | [SPEC.md](SPEC.md)                                                                                                                                                 |
| VS Code 配置类比              | [VSCODE-MAPPING.md](VSCODE-MAPPING.md)                                                                                                                             |
| 浏览器回归测试                | [docs/BROWSER-TEST-MATRIX.md](docs/BROWSER-TEST-MATRIX.md)、[docs/TEST-CHECKLIST.md](docs/TEST-CHECKLIST.md)、[docs/BROWSER-TEST-SOP.md](docs/BROWSER-TEST-SOP.md) |
| 未受信任工作区能力            | [docs/UNTRUSTED-WORKSPACE-MATRIX.md](docs/UNTRUSTED-WORKSPACE-MATRIX.md)                                                                                           |
