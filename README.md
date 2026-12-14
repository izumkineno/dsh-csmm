# dsh-csmm

> **一个面板，一套配置，让每个项目只拿它需要的提示词、技能和 MCP。**

[![DSH Plugin](https://img.shields.io/badge/DSH-plugin-4C6EF5?style=flat-square)](https://github.com/deepseek-ai/deepseek-harness)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](NOTICE)
[![Status: 0.2.0 preview](https://img.shields.io/badge/status-0.2.0%20preview-orange?style=flat-square)](https://github.com/izumkineno/dsh-csmm/releases/tag/v0.2.0)

dsh-csmm 是 DSH 的配置管理插件。它在 **全局** 与 **工作区** 两个作用域里管理提示词段、技能、MCP 服务器和工具白名单，并通过「配置集」把一组能力绑定到当前项目。

插件不执行 MCP 工具，也不替代 DSH 宿主；它负责把散落的配置整理成可预览、可审计、可切换的生效结果。

> **状态：0.2.0 预览。** 存储格式与 RPC 仍可能调整；升级前请备份 `$DSH_HOME/dsh-csmm`。

## 界面

| 提示词 | 技能 |
| --- | --- |
| ![提示词页：自定义提示词、提示词段、运行上下文与工具定义](docs/images/prompts-light.png) | ![技能页：插件技能与 DSH 技能](docs/images/skills-light.png) |
| **MCP** | **配置集** |
| ![MCP 页：服务器配置、探测结果与工具白名单](docs/images/mcp-light.png) | ![配置集页：成员勾选、生效与预览入口](docs/images/groups-light.png) |

深色主题跟随 DSH 宿主切换，不需要在插件里单独设置：

![深色主题下的配置集页](docs/images/groups-dark.png)

## 为什么用配置集

同一个 DSH，不同项目往往需要不同组合：

- **后端项目**：API 规范 + 数据库 MCP + 发布技能
- **前端项目**：UI 规范 + 设计稿 MCP + 组件技能
- **临时排障**：只放行最小工具集

把这些选择写进全局配置，项目一多就会互相干扰；每个项目手动开关一遍，又很难确认「到底生效了什么」。

dsh-csmm 用配置集解决这件事：

- 每个作用域可以建多个配置集，每层只有一个生效。
- 配置集可以继承全局，也可以显式「不使用配置集」。
- 生效前可以预览命中的提示词、工具、技能与 MCP，连同 token 预算一起核对。
- 没有生效配置集时不过滤，保持 DSH 原样；一旦生效，就按配置集做白名单。

## 功能

| 页面 | 你在这里做什么 |
| --- | --- |
| **提示词** | 看清每轮会注入哪些段、运行上下文和工具定义；管理自定义提示词。 |
| **技能** | 管理插件技能与 DSH 注册表技能；导入、编辑、复制路径、调整作用域策略。 |
| **MCP** | 配置 stdio / HTTP 服务器，按需探测工具并启停；密钥单独存放。 |
| **配置集** | 选择当前作用域生效的提示词段、工具、MCP 与技能；保存、生效、预览。 |

### 提示词

- 聚合插件自有段（`sections/**/*.md`）、DSH 注册提示词、自定义提示词、运行上下文与工具定义。
- 点击行在中栏阅读全文；行尾显示成员状态（已包含 / 未包含 / 另 N 个配置集）。
- 自定义提示词支持新建、编辑、启停与删除；本层没有生效配置集时，会明确提示「尚未生效」并给出跳转。
- 配置集未勾选的提示词段会被过滤；`disabledPrompts` 与配置集白名单叠加，禁用优先。
- 运行上下文始终注入，不参与配置集过滤。

### 技能

- 同时管理两类技能：插件自有技能（存于插件 store）与宿主注册表技能（`ctx.skills`）。
- 插件技能可编辑 label、描述、正文与调用策略；支持导入 `.md` 或包含 `SKILL.md` 的目录，同名同作用域跳过。
- DSH 技能按来源分组展示，启动时预热目录；工作区 project 来源的 `.dsh/skills/**/SKILL.md` 可直接编辑，保存前校验 SHA-256 并保留旧字节备份。
- 全局 / 用户来源只读，可复制到当前工作区后再编辑；项目 `.agents` 来源归 Git 管理，插件只读。
- DSH 技能不参与配置集勾选，只按作用域策略启用 / 停用 / 继承；提交后宿主立即重注册存活 agent。
- 配置集编辑器的「技能」lane 会同时显示该策略段，插件技能为空时不再只剩空态。

### MCP

- 按作用域配置 stdio / HTTP MCP 服务器，工作区同名覆盖全局。
- 「测试连接」真实执行 connect → initialize → `tools/list`，随后立即断开；不常驻、不自动重连、不调用工具。
- 探测结果给出服务器状态、工具目录与耗时；配置变更后，旧的探测响应不会覆盖新配置。
- 密钥只写入 `secrets.json`（0600），store 与快照只暴露 `envKeys` / `headerKeys`。
- MCP 页顶部只读展示 DSH 宿主中的 MCP：`ctx.mcpManager` 管理的服务器，加上 Loader 中以 `@deepseek-ai/dsh-mcp-client` 插件条目挂载的服务器（含 `disabled`，标「插件」）；自动发现但不纳入配置集勾选，工具由宿主注入。
- 插件不向宿主注册 MCP 工具；工具执行仍由 DSH 宿主负责。

### 配置集

- 每个作用域可建多个配置集，顶部下拉切换生效配置集；支持继承下层、显式不使用。
- 编辑器按提示词段 / 工具 / MCP / 技能分栏，支持搜索与「只看未包含」；勾选只写草稿，保存才提交。
- 「保存并立即生效」与「保存草稿」分开，避免误改正在使用的配置。
- 空配置集也是真实生效的一层：所有提示词段与工具都会被拒绝；`contexts`、运行上下文与 `dsh-csmm:*` 始终保留。
- 「预览」抽屉可看当前生效内容，或按正在编辑的草稿预览；包含诊断、token 预算（200K）与复制生效内容。

### 安全与信任

- 只有 store 里显式记录 `trusted: true` 的工作区才会被读取；无记录、字段缺失或 `false` 一律按未信任处理。
- 未信任时只读取全局层；工作区提示词、技能、MCP 与配置集不能新建或编辑，也不会注入 agent 或启动 MCP 探测。
- 未信任工作区的 MCP 探测直接返回 `E_MCP_WORKSPACE_UNTRUSTED`，不读密钥、不启动进程。
- 已信任工作区可在顶栏点「取消信任」并切回全局。
- 信任只覆盖本插件的读取、注入、探测与写入路径，不改变 DSH 原生 `AGENTS.md` 或项目技能的加载。

## 工作原理

```mermaid
flowchart LR
  UI[React 面板] --> RPC[宿主 RPC]
  RPC --> STORE[(配置存储)]
  RPC --> ASSEMBLE[按 agent 装配]
  RPC --> SKILL[技能注册]
  RPC -. 按需探测 .-> MCP[MCP 服务器]
  ASSEMBLE --> AGENT[DSH agent]
  SKILL --> AGENT
```

宿主负责装配、注册与工具执行；插件负责配置、白名单、预览和按需探测。MCP 探测只做 connect → initialize → `tools/list`，随后断开，不常驻。

## 安装

### 前置

- DSH 桌面版或 Web 版，能加载本地 bundle。
- 构建使用 Node.js 22 或更高（当前开发环境）。
- 当前以源码 / 本地目录安装为主；包标记为 `private`，未发布 npm。

### 从源码安装

```bash
git clone git@github.com:izumkineno/dsh-csmm.git
cd dsh-csmm
npm install
npm run build
```

需要可复现版本时，在构建前执行 `git checkout v0.2.0`。

把仓库目录装进 `web` profile：

```bash
# macOS / Linux
dsh plugin --profile web add "$PWD"

# Windows PowerShell
dsh plugin --profile web add (Get-Location).Path
```

也可以让 DSH 插件管理器从本地目录安装，target 填本仓库绝对路径。

重启 DSH，打开侧边栏的 **CSMM**。profile 名不是 `web` 时，替换成实际名称。

> 不要手工修改 profile 的 `package.json` / `cordis.patch.yml`；本插件的 bundle 声明在仓库 `package.json` 的 `dsh` 段与 `cordis.patch.yml`。

## 快速开始

1. **信任工作区**。切到目标工作区，若顶部出现未信任横幅，点「信任此工作区」。
2. **新建配置集**。打开「配置集」页，点「新建配置集」，命名为 `backend`、`frontend` 之类。
3. **选择成员**。在编辑器里勾选提示词段、工具、MCP 与插件技能；DSH 技能只在该页的「作用域技能策略」里启用 / 停用，不进配置集（「技能」lane 也会显示这段策略）。
4. **保存并生效**。点「保存并立即生效」；只改了一部分、暂时不想切换时，用「保存草稿」。
5. **核对预览**。点「预览」，确认命中的提示词、工具、MCP、技能与 token 预算。
6. **新建会话或子代理**。提示词在下一轮装配时可见；工具白名单只对之后新建的 agent 生效。

> 第一次使用建议先建一个只含一两个提示词段的小配置集，确认预览与下一轮注入都符合预期，再逐步加入工具和 MCP。

## 核心概念

### 两个作用域

| 作用域 | 说明 |
| --- | --- |
| `global` | 全局默认层，所有工作区可见。 |
| `workspace:<id>` | 当前工作区层；同名技能 / MCP 覆盖全局。 |

工作区只有在显式受信任时才进入可见链。`workspace-id` 来自 DSH 的工作区注册表，不是目录名。

### 生效配置集

`activeGroup` 有三种状态：

| 值 | 含义 |
| --- | --- |
| 键缺失 | 继承下一层；工作区没有自己的生效集时用全局的。 |
| `''` | 显式「不使用配置集」，阻断继承。 |
| 配置集 id | 该配置集生效；空配置集也生效。 |

有生效配置集时，配置集就是白名单：

- **提示词段**：勾选的才注入，未勾选的被过滤。
- **工具**：勾选的才放行；一个都不勾选就是拒绝全部工具。宿主提供工具视图时，当前 agent 中不存在的名称会被忽略并记录 `agent.tool_names_unavailable`，其余名称照常生效。
- **技能**：插件技能按勾选注册；DSH 注册表技能由宿主提供，不参与勾选。
- **MCP**：勾选且服务器自身启用时，其说明与已启用工具会写入生效提示词；探测独立于配置集。

无论白名单如何，`contexts` 与 `dsh-csmm:*` 始终保留；`run_code` 由宿主保留，不能靠白名单重新打开。

配置集编辑器的工具目录合并当前 profile 所有 agent 预设的工具定义（按名称去重）；白名单仍按每个 agent 实际可用的名字过滤，因此同一份全局白名单可以在不同预设 / profile 上复用。工具目录按来源分组（DSH 内置、插件、MCP server、未分类）；插件/内置标签按命名推断并标「推断」，预设归属来自实际汇编。

### 生效时机

| 改动 | 什么时候可见 |
| --- | --- |
| 提示词段、自定义提示词、`disabledPrompts` | 下一轮 system prompt 装配（通常就是下一轮对话）。 |
| 工具白名单 | 之后新建的 agent（新会话、子代理）。 |
| 插件技能定义 / DSH 技能策略 | 宿主立即重注册存活 agent；模型下一轮按新策略。 |
| 已装配进当前轮次的提示词 | 不会因为本轮中途保存而重写。 |

## 数据与安全

### 落盘位置

```text
$DSH_HOME/dsh-csmm/
  store.json        # 全局：配置集、自定义、技能、MCP、信任、activeGroup、disabledPrompts
  secrets.json      # 全局密钥（0600，只有宿主可读）
  backups/          # 覆盖前备份，保留最近 10 份
  store.lock        # 写锁（pid + 时间）
  sections/**/*.md  # 插件自有提示词段

<workspace>/.dsh/<workspace-id>/
  store.json
  secrets.json
  backups/
  store.lock
  skill-backups/    # DSH 工作区源技能旧字节（0600，按技能名前缀隔离，最多 20 份）
```

- 写操作走 `expectedRevision` 乐观并发、临时文件与原子改名；冲突返回 `E_REVISION`。
- 快照永不含密钥明文；客户端只见 `envKeys` / `headerKeys`，写回用 `null` 删、`""` 保留。
- 源技能恢复前按当前正文 SHA-256 做 CAS；恢复前先把当前字节写成新的历史备份。
- 备份不自动回滚；恢复只影响当前工作区的源文件。

### 写路径

插件只写：

- `$DSH_HOME/dsh-csmm/`
- `<workspace>/.dsh/<workspace-id>/`

唯一受控例外是 `skillSourceSave`：只改写当前工作区 project 来源的 `.dsh/skills/**/SKILL.md`，必须位于工作区内、非符号链接，保存前校验 SHA-256 并留旧字节备份。

以下内容不写：

- 全局 / 用户技能源。
- 项目 `.agents` 技能（归 Git 管理，插件只读）。
- DSH 原生 `AGENTS.md`。

### 锁

- `store.lock` 记录 pid 与创建时间；获取锁时若 pid 已退出会自动清理残留锁。
- pid 仍存活、锁内容损坏或归属不明时返回 `E_LOCKED`（HTTP 423），不会强删。
- 顶部「存储锁」可只读诊断，并在二次确认后清理已退出 pid 或损坏超过 30 秒的锁；清理前用指纹 CAS，活锁不删。

### 工作区信任

- 只认 `workspaces[].trusted === true`；默认不信任，避免克隆仓库后自动注入提示词、启动 MCP 进程或写技能源。
- 未信任工作区的 `disabledPrompts` 不参与过滤；MCP 探测直接短路。
- 信任只覆盖本插件，不改变 DSH 原生的项目技能和 `AGENTS.md` 加载。

## 开发

```bash
npm install
npm test          # 依次运行 test:host 和 test:next，数量以当次输出为准
npm run typecheck # 三份 tsc：host / ui / client
npm run dev       # Vite 开发服务器，/index.html
npm run verify    # lint → format → typecheck → test → build → bundle → AI 索引
```

- `npm run dev` 把 `/dsh-csmm/rpc` 代理到 `DSH_WEB_ORIGIN`（默认 `http://127.0.0.1:62427`）。
- 面板数据只来自宿主 RPC；宿主不可达时显示错误与重试，不使用 mock。
- 类型检查以 `tsconfig.host.json` / `tsconfig.ui.json` / `tsconfig.client.json` 三份分配置为准。
- 根目录 `tests/*.test.ts` 是旧夹具，未纳入 `npm test`；不要用 `tsc -p .` 作为类型门禁。

### 目录

```text
src/shared/   类型与作用域解析
src/host/     宿主：store / service / RPC / materialize / prompts / sections / MCP
src/client/   浏览器侧传输层与面板挂载
src/UI/       React + Ant Design 6 UI
tests/        shared + host + client 单测；tests/UI 为 Vitest/RTL
docs/         行为说明、错误码、日志、浏览器测试与 AI 索引
```

### 提交前

1. 跑 `npm run verify`。
2. 修改 UI 时同步 [docs/ai/INDEX.md](docs/ai/INDEX.md) 与对应组件文档。
3. 读 [AGENTS.md](AGENTS.md) 的硬规则与提交规范。
4. 一次提交只做一件事；Conventional Commits，冒号后的摘要用中文。

## 已知限制

- **提示词开关只过滤 `sections`。** 工具 schema 由工具注册表单独下发，不受段开关影响。
- **工具白名单只影响新 agent。** 改动不会追溯修改已经创建的 agent。
- **跨 profile 的工具名可能不同。** 全局配置集在多个 profile 间共享；宿主提供工具视图时，插件只放行当前 agent 实际存在的名称，失效名称记录日志，不会让整份白名单退化成拒绝全部工具。
- **宿主缺少 `tools.restrict` 时白名单无法执行。** 插件会在宿主日志记录 `agent.tool_restriction_failed`，agent 仍可看到全部工具。
- **面板 RPC 只接受本机回环访问。** RPC 要求 `Host` 为 `127.0.0.1` / `localhost` / `::1`、`Origin` 同源且带 `x-dsh-csmm-rpc` 头；经局域网地址或反向代理访问 DSH Web 时插件 RPC 返回 403，面板表现为宿主不可达。这是传输边界，不是鉴权边界。
- **MCP 只做配置管理与按需短连接探测。** 不提供 OAuth、resources、prompts、旧 HTTP+SSE、`tools/call`、常驻会话或自动重连；宿主未接入 MCP 运行时返回 `E_MCP_INTERNAL`。
- **DSH 注册表技能不是配置集成员。** 只能按作用域策略启用 / 停用 / 继承，不能通过勾选拦截。
- **技能正文有大小限制。** 插件技能保存、导入与复制上限 800000 UTF-8 字节；导入不支持 zip。
- **DSH 源技能只写工作区 project 来源。** 全局 / 用户来源只读；项目 `.agents` 只读。
- **`sections/` 为空是正常状态。** 插件不内置演示数据；DSH 注册提示词仍可从宿主读取。
- **`contexts`、`dsh-csmm:*` 与 `run_code` 不受白名单移除。**
- **信任只覆盖本插件。** DSH 原生项目技能与 `AGENTS.md` 的加载不受这个开关影响。

## 文档

| 文档 | 内容 |
| --- | --- |
| [AGENTS.md](AGENTS.md) | agent 入口、硬规则、命令与提交规范 |
| [CHANGELOG.md](CHANGELOG.md) | 版本变更与 0.2.0 发布说明 |
| [docs/SKILL-PROMPT-SEMANTICS.md](docs/SKILL-PROMPT-SEMANTICS.md) | 技能与提示词的作用域、继承与启停语义 |
| [docs/UNTRUSTED-WORKSPACE-MATRIX.md](docs/UNTRUSTED-WORKSPACE-MATRIX.md) | 全局 / 未信任 / 受信任三种状态的能力矩阵 |
| [docs/ERROR-CODES.md](docs/ERROR-CODES.md) | 错误码、警告码与 HTTP 映射 |
| [docs/LOGGING.md](docs/LOGGING.md) | 日志字段、事件命名与脱敏 |
| [docs/BROWSER-TEST-MATRIX.md](docs/BROWSER-TEST-MATRIX.md) | 浏览器回归矩阵 |
| [docs/BROWSER-TEST-SOP.md](docs/BROWSER-TEST-SOP.md) | 浏览器测试环境、夹具与证据规范 |
| [docs/ai/INDEX.md](docs/ai/INDEX.md) | UI / 功能路由与组件文档索引 |
| [SPEC.md](SPEC.md) | 早期双作用域规范草案，仅作设计参考 |

## 许可

MIT。第三方依赖的许可与来源见 [NOTICE](NOTICE)。

---

为 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 构建；MCP 相关行为参考 [Model Context Protocol](https://modelcontextprotocol.io)。