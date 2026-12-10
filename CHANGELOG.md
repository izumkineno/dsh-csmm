# Changelog

本文件记录 dsh-csmm 的用户可见变更。格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [Semantic Versioning](https://semver.org/lang/zh-CN/)。

0.1.0 是开发期版本号，未单独打 tag 发布；0.2.0 是首个带 semver tag 的发布。包仍标记为 `private`，通过 Git tag / 本地目录分发，不发布到 npm。

## [Unreleased]

### 新增

- 配置集工具目录按来源分组：DSH 内置、各插件、MCP server 与未分类；插件/内置标签按命名推断并标「推断」，预设归属来自实际汇编。
- MCP 页顶部只读列出 DSH 宿主中已配置或由插件注册的 MCP 服务器（名称、是否仍配置、连接状态），自动跟随宿主；它们不进入配置集勾选，工具仍由宿主注入。

### 修复

- 工具白名单不再因名单里有过期名称而整份退化为拒绝全部工具；宿主提供工具视图时只放行仍存在的名称，并记录 `agent.tool_names_unavailable`。
- 配置集工具目录合并当前 profile 所有 agent 预设的工具定义，避免默认 PTC 预设下只显示 `run_code`。
- 刷新快照后不再清空同作用域的 DSH 技能目录：只有作用域变化才重置，否则技能页与配置集的宿主技能区会停在空态、不再自动重取。

## [0.2.0] - 2026-12-06

### 破坏性变更

- **工作区信任改为显式开启。** 只有 `workspaces[].trusted === true` 才读取工作区配置；无记录、字段缺失或 `false` 一律按未信任处理。升级后请打开目标工作区，在顶部横幅点「信任此工作区」；未信任时只读取全局层，不注入工作区提示词、技能或 MCP，也不会启动 MCP 探测。
- **旧版 UI 已移除。** 生产入口与独立预览统一加载 `src/UI`（React 18 + Ant Design 6）；不再提供 `index.next.html` 或旧 UI 目录。

### 新增

- 四页管理界面：提示词、技能、MCP、配置集；支持宽窄布局、键盘焦点、脏草稿守卫与删除后的焦点回收。
- 配置集支持继承 / 显式不使用、生效集切换、空集白名单提示、保存草稿、保存并立即生效、草稿预览与 200K token 预算。
- 提示词页聚合自定义提示词、DSH 注册段、运行上下文与工具定义；自定义提示词显示「随生效配置集注入 / 上层不注入 / 尚未生效」三态，并提供配置集跳转。
- 技能页管理插件技能与 DSH 注册表技能；支持 Markdown 导入、复制到工作区、工作区 `.dsh/skills` 源编辑（SHA-256 CAS + 旧字节备份）、作用域技能策略与即时重注册。
- MCP 页支持 stdio / HTTP 配置、按需短连接探测、工具目录与工具白名单；密钥只写入 `secrets.json`（0600）。
- 主题跟随 DSH 宿主切换浅 / 深色，统一 antd token 与 CSS 变量；Tag、Tooltip 与占位符对比度按语义色调整。
- 新增本 CHANGELOG；README 重写并加入四页浅色截图与配置集深色截图。

### 变更

- 有生效配置集时，提示词段、工具、插件技能与 MCP 由配置集做白名单；`contexts`、`dsh-csmm:*` 与 `run_code` 始终保留。
- 提示词与 `disabledPrompts` 在下一轮装配生效；工具白名单只影响之后新建的 agent；技能策略提交后宿主即时重注册存活 agent。
- MCP 只做配置管理与按需探测（connect → initialize → `tools/list` → 断开）；不常驻、不自动重连、不调用工具，也不向宿主注册 MCP 工具。
- 存储锁在清理前核对 pid 与进程启动时间，并对锁内容做指纹 CAS；活锁不删除。
- 统一错误码与结构化日志；未信任工作区的 MCP 探测返回 `E_MCP_WORKSPACE_UNTRUSTED`。

### 修复

- 修复 MCP 探测迟到响应覆盖新配置、未信任工作区仍可探测，以及启停后探测状态残留。
- 修复窄宽抽屉断点、Ctrl+S 被弹窗残留拦截、删除后焦点丢失，以及空态行动按钮在混合空分组中重复出现。
- 修复 hover 时 antd Tooltip 与原生 `title` 双层提示，以及深色 Tooltip 文字对比不足。
- 修复 Tag 在浅 / 深色主题下使用 antd 预设色导致的低对比。
- 切换作用域、页签或配置集时，未保存草稿会先确认再丢弃，避免静默丢失。

### 文档

- 新增未受信任工作区能力矩阵、错误码与日志规范、提示词 / 技能 / 配置集 / MCP 测试 SOP。
- 更新 README、AGENTS.md、AI 索引与组件文档；`npm run verify` 全链路通过（192 host + 297 UI，50 files）。

[0.2.0]: https://github.com/izumkineno/dsh-csmm/releases/tag/v0.2.0
