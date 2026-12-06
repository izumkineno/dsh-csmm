# dsh-csmm

DSH 插件：在「全局 / 工作区」两个作用域里管理提示词段、技能、MCP 服务器，并把生效配置集实际注入到每个 agent。

- 面板：DSH 侧边栏 `CSMM`（`sidebar.panellist` + `main`）
- 作用域：`global` 与 `workspace:<id>`，工作区同名定义覆盖全局
- 配置集：每作用域一个生效配置集；在「配置集与生效」页勾选资源，开 = 注入，关 = 拦截
- 存储：插件自有 JSON store（全局 + 各工作区），带 revision、原子写、备份、锁
- 生效：按 agent 注册提示词段、注册技能、按组过滤装配结果（contexts 与 `dsh-csmm:*` 始终保留）

## 功能

- **四个标签页**：提示词、技能、MCP、配置集与生效；三张资源页共用四列工作台，选中项跨页保留。
- **资源列表**：提示词、技能、MCP 共用同一套列表壳（搜索行 → 操作行 → 滚动区 → 可选底栏）；顶层分组与 DSH 来源子组都可折叠，搜索时自动展开；折叠状态按列表保存在浏览器本地（同一列表在全局/工作区间保持一致），刷新、切页或切作用域后仍保留；提示词的类型筛选在操作行右侧。
- **配置集管理**：在「配置集与生效」页为每作用域建多个配置集，每层一个生效配置集；顶部下拉可直接切换，也支持继承下层、显式不使用（阻断继承）。编辑器按提示词段 / 工具 / MCP / 技能分栏，支持搜索与只看未包含。勾选只写草稿，点保存才提交；生效配置集的工具勾选就是白名单，一个都不勾选会拒绝所有工具。
- **提示词目录**：插件自有段（`sections/**/*.md`）+ 宿主注册段（`DSH 注册提示词`）+ 运行上下文 + 工具定义统一列在「提示词」页；点击行在中栏看只读全文，行尾显示成员状态（已包含 / 未包含 / 另 N 个配置集），成员写入统一在「配置集与生效」页完成；运行上下文始终注入。
- **自定义提示词**：跟随生效配置集所在作用域，可逐条启用/停用。
- **技能**：作用域感知定义，工作区可覆盖全局；生效组的技能按 agent 注册进宿主（`source/provider: dsh-csmm`）。面板启动即自动读取 DSH 技能注册表（`ctx.skills`），标签页计数无需先打开技能页；技能页复用同一目录并在错误时重试。按来源分组列出全局可见与当前工作区可见的技能（已知 `source`（如 `oh-my-dsh`）用可读标签，未知 `source` 原样显示，`source` 为空才回退 `provider`），显示来源、描述、调用策略与路径；顶部提供刷新、技能/DSH 来源筛选、+ 添加与复制路径入口，DSH 行可勾选后批量复制到当前工作区。标签页计数随启动预热更新。插件技能可编辑 label、描述、正文与调用策略（name 只读），Ctrl+S 保存；DSH 技能在中栏按需加载 SKILL.md 全文（预览/原文，frontmatter 按注册字段重建）。DSH 工作区 project 技能可直接编辑源文件；全局/用户技能只读，可一键复制到当前工作区后再编辑（复制前后校验源 SHA-256，源在复制期间变化则回滚副本）。导入支持 `.md` / `.markdown` 与包含 `SKILL.md` 的目录，读取真实正文；同名同作用域跳过。保存后提示宿主即时重注册存活 agent、模型下一轮生效，已装配进当前轮次的提示词不会中途重写。「配置集与生效」页同步显示同一批 DSH 技能来源组；组头显示启用计数与「全选/清空」（只作用于该组内可停用的技能）；组头操作与行内开关先记入本页草稿（行显示「未保存」），点「保存草稿」或「保存并设为生效」后才写入当前作用域策略；名称右侧显示调用策略，行右侧只保留策略来源与「详情」，继承/恢复默认与详细策略在详情中调整，但 DSH 技能仍不参与配置集勾选。DSH 技能另有作用域策略：按 `source` 记录根优先级（project .dsh > project .agents > custom > user .dsh > user .agents > bundled），工作区策略覆盖全局、缺失继承；非 project、非插件运行时技能可启用/停用，停用后注册不可调用的同名遮蔽（提交后宿主即时重注册存活 agent，并广播失效通知让浏览器端重取输入框技能菜单目录，无需刷新页面）。项目 `.agents` 源只读，项目 `.dsh` 源可编辑；中栏显示根优先级与策略来源。
- **MCP 服务器**：按作用域单独定义，工作区继承全局、同名覆盖；配置增删改/启停、按需真实探测（连接 → initialize → `tools/list` 后立即断开）、探测发现的工具启停与白名单、密钥与配置分离存储；工具执行仍由 DSH 宿主负责。
- **陌生工作区信任**：只有 store 里显式记录 `trusted: true` 的工作区才读取其配置；无记录、字段缺失或 `false` 一律按未信任处理，只加载全局层。已信任工作区可在顶栏点「取消信任」切回全局；未信任时工作区的 `disabledPrompts` 不参与过滤，MCP 探测在所有 transport 上直接返回 `E_MCP_WORKSPACE_UNTRUSTED`。
- **上下文预览**：右侧显示当前生效内容，或正在编辑的配置集草稿（按未保存的成员预览）、诊断、token 预算（200K），以及复制生效内容。

## 作用域与信任

- 身份：技能/MCP 按名称解析，工作区定义优先于全局。
- 生效配置集：`activeGroup[scopeKey]` 缺键 = 继承下层；`''` = 显式不用配置集；有 id = 该配置集生效（含空配置集）。
- 空配置集语义：生效配置集存在即按白名单过滤——开着的段才放行，勾选的工具才放行（工具一个都不勾选就拒绝全部工具）；没有生效配置集时不过滤。
- `disabledPrompts`：按作用域持久化的禁用段清单，与白名单叠加（禁用优先）。
- 信任：全局 store 记录 `workspaces[].trusted`，只有显式 `true` 才进入链路；未信任工作区在 `chainFor`、`disabledPrompts`、`skillPolicy` 与 `effectiveView` 中一律只看全局。顶栏可取消信任并切回全局；该开关只覆盖本插件的读取、注入、探测与写入路径，不改变 DSH 原生 `AGENTS.md` 或项目技能的加载。

## 数据落盘

```
$DSH_HOME/dsh-csmm/
  store.json        # 全局：配置集/自定义/技能/MCP/信任/activeGroup/disabledPrompts/skillPolicy/revision
  secrets.json      # 全局密钥（0600，只有宿主可读）
  backups/          # 覆盖前备份，保留最近 10 份
  store.lock        # 写锁（pid + 时间；残留/损坏可在顶部「存储锁」诊断）
  sections/**/*.md  # 插件自有提示词段（name = 相对路径去 .md）

<workspace-root>/.dsh/<workspace-id>/
  store.json / secrets.json / backups / store.lock   # 同上，工作区作用域
  skill-backups/    # DSH 工作区源技能保存/恢复前的旧字节（0600，按技能名前缀隔离，保留最近 20 份；详情「历史版本」可列出/恢复）
```

- `workspace-id` 来自 `workspaceRegistry.resolveByPath(root)`，不是目录名。
- 写操作：`expectedRevision` 乐观并发 → 临时文件 → 落盘 → 原子改名；冲突报 `E_REVISION`。
- 快照永不含密钥明文；客户端只见 `envKeys/headerKeys`，写回用 `null` 删、`""` 保留。
- 源技能备份可在技能详情的「历史版本」里列出并恢复：恢复前按当前正文 SHA-256 做 CAS，当前内容与预期不符返回 409；恢复前会先把当前字节写成新的历史备份。备份不自动回滚；恢复只影响当前工作区源文件。没有 UI 时，可在确认没有并发写后把 `skill-backups/` 中对应旧文件复制回原 `SKILL.md`，再重开会话。

## 架构

```
src/shared/   类型 + 作用域解析（resolve.ts：winningLayer/visible*/budget/tokenEstimate）
src/host/     宿主：store ｜ service（snapshot/dispatch/listDshSkills/getSkillTexts/getDshSkill） ｜ http（RPC） ｜
              materialize（按 agent 注入/过滤） ｜ sections ｜ prompts ｜ paths
src/client/   浏览器侧：rpc.ts（传输与错误映射）｜ index.tsx（面板挂载）
src/UI/       新 React UI（antd 6：app state ｜ features ｜ shared ｜ theme ｜ styles）
```

- RPC：`POST /dsh-csmm/rpc`，`{ method: 'snapshot' | 'dispatch' | 'testConnection' | 'promptList' | 'skillCatalog' | 'skillDetail' | 'skillTexts' | 'skillSourceSave' | 'skillSourceBackups' | 'skillSourceRestore' | 'storeLocks' | 'storeLockClear' }`。
- `snapshot(scope, workspaceRoot?)` 返回 `{ revision, bootstrap, diagnostics }`；`bootstrap.skills` 只含技能元数据与 `tokens`，不含正文；正文由 `skillTexts` 按需读取。
- `dispatch` 是唯一写通道，共 20 条命令（`src/shared/types.ts` 的 `Command` 联合类型）：
  `group.save/activate/effective/inherit/none/delete`、`custom.save/toggle/delete`、
  `skill.save/toggle/delete/copy/policy`、`mcp.save/toggle/delete/tools`、`prompt.toggle`、`trust.set`。
  `skill.policy` 按 `scope + cwd + name + source` 写入 `on` / `off`，`inherit` 删除本层覆盖。
- 每次 `dispatch` 成功后刷新 materialize；agent 级注册随 agent 释放。
- `promptList(sessionId?, presetId?)`：有 live agent 按 agent 装配，否则按默认 preset 装配，
  返回 sections + contexts + tool schemas（`standard` 下约 144 项）。
- `skillCatalog(scope, workspaceRoot?)`：经宿主 `ctx.skills.list()` 读取当前作用域可见的技能；全局不带 `cwd`，受信任工作区带工作区根；未信任工作区回落全局并带 `restricted: true`。返回 `scannedAt / skills / errors`；每条带 `rootPriority / rootLabel / canDisable / policy / policyFrom / disabled`。被策略停用但当前目录已不可见的条目会合成 `provider: dsh-csmm:policy` 的停用项；不写 store、不导入技能。
- `skillDetail(skillName, scope, workspaceRoot?)`：经宿主 `ctx.skills.get()` 按需读取单个技能，返回 `{ skill, errors, restricted? }`；缺 `skillName` 返回 400。可读的工作区 `.dsh` project 源文件会额外返回 `raw`（磁盘原文）与 `sha256`；读取失败时降级为 `content` 与其 UTF-8 SHA-256，并把原因写进 `errors`。不写 store。
- `skillSourceSave(skillName, scope, text, expectedSha256)`：只接受 `workspace` 作用域。校验当前工作区绑定、技能 origin 为 `workspace`、源文件为工作区内真实的 `SKILL.md`；按 `expectedSha256` 做乐观并发（不匹配返回 409 `E_SKILL_CONFLICT`），保存前把旧字节备份到工作区 `skill-backups/`，再用同目录临时文件 + 原子改名写入。文本限制 800000 UTF-8 字节；不写全局/用户源，也不写项目 `.agents` 源；不改 store/revision。错误码：400（载荷/编码/超限）、403（未信任/只读/越界）、404（技能或源缺失）、409（SHA 冲突）、423（写锁）。
- `skillTexts(names, scope?, workspaceRoot?)`：只读。`names` 为 1…500 个非空技能名；按 `snapshot` 同一作用域解析返回可见技能的正文，未信任工作区回落全局；返回 `{ texts, missing }`，缺失名进 `missing`。不写 store/文件。按需下发只减小 `snapshot` 体积，正文仍以明文存在 store 中，不做加密/脱敏。
- `skillSourceBackups(skillName, scope, workspaceRoot?)`：只读。只接受受信任工作区；列出 `<workspace>/.dsh/<workspace-id>/skill-backups/` 中按该技能名前缀隔离的 `.md` 备份，按修改时间倒序返回 `{ file, bytes, modifiedAt, contentSha256Prefix }`；不写文件。
- `skillSourceRestore(skillName, scope, workspaceRoot?, file, expectedSha256)`：受控写。只接受受信任工作区；`file` 必须是该技能前缀的单个 `.md` 备份名；按当前源文件的 `expectedSha256` 做 CAS（不匹配 409 `E_SKILL_CONFLICT`），恢复前先把当前字节写成新的历史备份，再原子写回；不改 store/revision。
- `storeLocks(scope?, workspaceRoot?)`：只读。始终列出全局 `store.lock`；存在当前工作区绑定时再列出工作区锁（`scope` 为 workspace 时 id 必须匹配）。每项含 `status`（`absent`/`held`/`stale`/`corrupt`）、路径、pid/时间（可得时）、`mtimeMs`、`size`、`fingerprint`、`removable`、`reason`。不写文件。
- `storeLockClear(kind, id?, expectedFingerprint)`：受控写。只允许全局或当前绑定工作区的锁；删除前重新读取并用 `mtimeMs:size:ino` 指纹做 CAS。活 pid、无法判断归属、非普通文件、损坏但不足 30 秒、指纹已变化一律拒绝（423 `E_LOCKED`），绝不删活锁；UI 顶部「存储锁」负责二次确认。
- 面板：提示词页的提示词段 / 工具定义 / 运行上下文行在中栏显示只读全文（读取 `promptList` 结果）；成员状态与写入集中在「配置集与生效」页，提示词页只显示状态与跳转；运行上下文始终注入且不参与配置集，同时计入预算与「生效内容」摘要。

## 安装与运行

1. 构建：`npm run build`（产物 `dist/index.js` + `dist/client.js`）
2. 安装到 profile（二选一）：
   - `dsh plugin --profile web add E:\Code\_dev_skill_mcp\dsh-csmm`
   - 或经 `plugin_manager` 的 `install_bundle`，target 填本目录绝对路径
3. 重启该 profile 的 DSH，打开侧边栏 `CSMM` 面板。

说明：不要手工改 profile 的 `package.json` / `cordis.patch.yml`；bundle 声明在[package.json](package.json)的 `dsh` 段与[cordis.patch.yml](cordis.patch.yml)。

## 开发

```bash
npm install
npm run build        # 宿主 + 客户端打包到 dist/
npm test             # 186 host + 292 UI（共 478 条）
npm run dev          # Vite 开发服务器（/index.html），经代理走真实宿主 RPC
```

- `npm run dev` 把 `/dsh-csmm/rpc` 代理到 `DSH_WEB_ORIGIN`（默认 `http://127.0.0.1:62427`），无 mock 数据；宿主不可达时显示错误与重试。
- 类型检查分三份配置：`tsconfig.host.json` / `tsconfig.ui.json` / `tsconfig.client.json`。
- 注意：根目录 `tests/*.test.ts` 是旧夹具，引用已不存在的源码，未纳入 `npm test`；`tsc -p .` 仍会覆盖它们并以非零退出，类型检查以三份分配置为准。

## 验证

- 单测：`npm test`（186 条 host/shared/传输层契约 + 292 条 Vitest/RTL；覆盖 store 原子写/锁/revision、service snapshot/dispatch/skill\*、materialize 注入与过滤、resolve 作用域语义、客户端错误映射与四页交互）。
- 构建：`npm run build` 成功且 `node --check dist/index.js dist/client.js` 通过。
- 真机：装到 `web` profile 后重启，新建会话，在会话日志的 system prompt 里核对 `dsh-csmm` 段与开关过滤效果。
- 浏览器回归：见 [docs/BROWSER-TEST-MATRIX.md](docs/BROWSER-TEST-MATRIX.md)、[docs/TEST-CHECKLIST.md](docs/TEST-CHECKLIST.md)、[docs/BROWSER-TEST-SOP.md](docs/BROWSER-TEST-SOP.md)。

## 发布与回滚

```bash
npm run verify
npm pack --pack-destination .omd/tmp
```

S13 实测产物 `dsh-csmm-0.1.0.tgz` 的旧 UI 体积为 497,846 B；MCP 收窄后包体以当前 `npm pack` 输出为准。运行时文件为 `dist/index.js`、`dist/mcp-runtime.js`、`dist/client.js`、`cordis.patch.yml` 与 `package.json`。安装到隔离 profile 用 `dsh plugin --profile <name> add <tgz>`，启动后核对四页、预览、空态/错误重试、深色与 768 窄宽。

回滚：`git worktree add --detach .omd/tmp/rollback-pre-ui-switch pre-ui-switch`，在该 worktree 执行 `npm run build`，旧入口 `.app` 可启动；演练后 `git worktree remove --force .omd/tmp/rollback-pre-ui-switch`，不修改主工作树。

## 已知限制

- 提示词开关只过滤 `sections`；工具 schema（约 107 项，含 MCP 工具）由工具注册表单独下发，不受段开关影响。工具白名单通过 `tools.restrict` 按生效配置集执行：勾选的才放行，空名单会拒绝所有工具；改动只对之后新建的 agent（新会话、子代理）生效。
- MCP 服务器只做配置管理与按需探测：`testConnection` 会真实连接、initialize 并读取 `tools/list`，随后关闭；不常驻、不自动重连、不调用工具。OAuth、resources、prompts 与旧 HTTP+SSE 已移除；工具执行仍由 DSH 宿主负责。宿主未接入 MCP 运行时返回 500 `E_MCP_INTERNAL`。
- `sections/` 为空且配置集无内容时，面板列表为空是正常状态（无内置演示数据）；`DSH 注册提示词` 列表仍可从宿主读取。
- 插件技能编辑只写插件 store，导入只读所选文件并解析正文，不执行脚本；导入不支持 zip，超过 800000 字节拒绝。每次 store 写入成功后宿主侧的 SkillsRefresher（src/host/skillsRefresh.ts）会 dispose 旧注册并重注册所有 tracked 存活 agent，模型下一轮按新定义生效，已装配进当前轮次的提示词不会中途重写；源文件正文读取仍按会话缓存，保存 DSH 源文件后需重新打开/读取正文。导入成功时，若当前作用域有本层生效配置集，技能会自动追加到该组；若生效组继承自全局或没有生效组，导入结果提供“新建配置集并加入”入口，由用户确认后写入本层配置集。
- bootstrap 只下发插件技能元数据与 token 估算；正文在打开详情或复制生效内容时通过 `skillTexts` 按需拉取。仍不要把密钥/内部凭据写进技能正文。插件技能保存、复制与导入同一上限 800000 字节（宿主拒绝并返回 `E_SKILL_TOO_LARGE`）。
- 从全局 DSH 技能复制到工作区时，副本记录复制来源、复制时间与复制时的上游 SHA-256；副本是复制时的快照，不随上游更新，也不保留后续校验链。
- 继承全局技能的详情提供「改为全局保存」：直接用当前草稿写全局定义；普通保存仍在当前工作区创建覆盖。
- store 与 skill-source 写锁记录 pid 和创建时间；获取锁时若记录的 pid 已退出会自动清理残留锁，pid 仍存活或锁内容不可解析时返回 `E_LOCKED`（HTTP 423），不会强删。顶部「存储锁」可只读诊断并二次确认清理已退出 pid 或损坏超过 30 秒的锁，清理前用指纹 CAS，活锁不删。
- DSH 技能目录与正文来自宿主 `ctx.skills`（含 bundled / 用户级 / 项目级等注册来源）；目录走 `list()`，点击某条技能时才用 `get()` 加载正文。技能页与配置集页按来源分组显示（已知来源用可读标签，未知 `source` 原样显示，`source` 为空才回退 `provider`）；目录按默认 agent preset 的 view scope 读取，因此包含 filesystem 的 user-agents / project-agents 来源，只传 `cwd` 会退化为全局层。配置集页可用组头的「全选/清空」与行内开关调整该组内可停用技能；调整先记入本页草稿（行显示「未保存」），点「保存草稿」或「保存并设为生效」后才写入当前作用域策略，写入失败时草稿保留；名称右侧显示调用策略，行右侧只显示策略来源，继承/恢复默认在详情中调整；不能通过配置集成员勾选/拦截（DSH 注册表技能由宿主提供）。全局/用户来源不写回；仅工作区 project 来源的 `.dsh/skills/**/SKILL.md` 可直接保存，项目 `.agents` 源归 Git 管理、插件只读；保存只能写当前工作区内的真实文件（拒绝符号链接/越界路径），每次校验 SHA-256、备份旧字节（最多 20 份）并原子写。本插件技能与注册表同名技能会同时显示并互相标注遮蔽关系，可分别查看；注入时本插件定义优先，注册表条目仍保留。未信任工作区只显示全局可见项。策略写入插件 store，不改 DSH 源；停用靠在该 agent 自己的作用域注册同名不可调用遮蔽，不写 global 层、不影响其他工作区。提交后宿主即时重注册存活 agent，模型侧下一轮即按新策略；并借 DSH 转发的 `plugin-manager/changed` 事件让浏览器端技能菜单缓存失效，已打开会话下一次打开菜单即重取目录，无需刷新页面（副作用：插件管理面板会随之刷新一次；DSH 未提供技能专用的失效事件）。
- `.dsh/` 已加入 `.gitignore`，工作区 store 不入库。

## 文档地图

| 文件                                                             | 性质                                               |
| ---------------------------------------------------------------- | -------------------------------------------------- |
| 本 README                                                        | 当前实现的权威说明（安装/行为/存储/开发）          |
| [AGENTS.md](AGENTS.md)                                           | agent 入口纪律（当前实现、命令与硬规则同步）       |
| [docs/SKILL-PROMPT-SEMANTICS.md](docs/SKILL-PROMPT-SEMANTICS.md) | 技能与提示词的作用域、继承与启停语义               |
| [docs/ERROR-CODES.md](docs/ERROR-CODES.md)                       | 错误/警告码目录、HTTP 映射与提示格式               |
| [docs/LOGGING.md](docs/LOGGING.md)                               | JSON 行日志字段、事件命名与脱敏                    |
| [SPEC.md](SPEC.md)                                               | 早期双作用域规范草案，仅作设计参考，不再是实现契约 |
| [VSCODE-MAPPING.md](VSCODE-MAPPING.md)                           | 与 VS Code 配置模型的概念对照，非规范              |
| [docs/BROWSER-TEST-MATRIX.md](docs/BROWSER-TEST-MATRIX.md)       | 浏览器测试矩阵（129 例）                           |
| [docs/TEST-CHECKLIST.md](docs/TEST-CHECKLIST.md)                 | P0 清单                                            |
| [docs/BROWSER-TEST-SOP.md](docs/BROWSER-TEST-SOP.md)             | 浏览器测试 SOP（含环境/夹具/证据规范）             |
