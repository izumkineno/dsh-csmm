# 组件文档索引

> **B 层**：每个新 UI 导出组件一篇，放在本目录。A 层路由见 [../INDEX.md](../INDEX.md)。
>
> 迁移期：旧 `src/UI` 组件不写文档（见 [../exceptions.json](../exceptions.json)）；新 UI 从 WP1.3 起按共享层优先补齐，WP6.4 覆盖全部导出组件。

## 模板

每篇组件文档必须包含：

1. **路径与导出**：文件路径、导出名、默认/具名。
2. **职责**：一句话说明它解决什么问题；不写实现流水账。
3. **Props**：名称、类型、必填、默认值、语义。
4. **State / 副作用**：本地状态、context、异步、订阅；没有就写“无”。
5. **依赖**：antd 组件、共享组件、hooks、RPC/Command。
6. **用法**：最小可用示例；需要 Provider 时写清层级。
7. **禁忌**：不该放进去的业务逻辑、不能绕过的契约、已知边界。
8. **测试**：测试文件与覆盖点；没有测试必须说明原因。
9. **变更记录**：影响 parity 或契约的改动。

## 清单

| 组件                                        | 文档                                         | 状态 |
| ------------------------------------------- | -------------------------------------------- | ---- |
| PanelDrawer                                 | [PanelDrawer.md](PanelDrawer.md)             | done |
| ResourceListShell                           | [ResourceListShell.md](ResourceListShell.md) | done |
| PreviewDrawer                               | [PreviewDrawer.md](PreviewDrawer.md)         | done |
| IconButton                                  | [IconButton.md](IconButton.md)               | done |
| StatusTag                                   | [StatusTag.md](StatusTag.md)                 | done |
| EmptyState                                  | [EmptyState.md](EmptyState.md)               | done |
| LoadingState                                | [LoadingState.md](LoadingState.md)           | done |
| ErrorState                                  | [ErrorState.md](ErrorState.md)               | done |
| TokenStat                                   | [TokenStat.md](TokenStat.md)                 | done |
| DetailHeader                                | [DetailHeader.md](DetailHeader.md)           | done |
| EntityRow                                   | [EntityRow.md](EntityRow.md)                 | done |
| KeyValueEditor                              | [KeyValueEditor.md](KeyValueEditor.md)       | done |
| MarkdownView                                | [MarkdownView.md](MarkdownView.md)           | done |
| AppRuntime（NextApp/Provider/主题）         | [AppRuntime.md](AppRuntime.md)               | done |
| AppShell                                    | [AppShell.md](AppShell.md)                   | done |
| PageTabs                                    | [PageTabs.md](PageTabs.md)                   | done |
| ScopeRail                                   | [ScopeRail.md](ScopeRail.md)                 | done |
| McpPage（WP2.1）                            | [McpPage.md](McpPage.md)                     | done |
| 提示词页（WP3.1）                           | [PromptPane.md](PromptPane.md)               | done |
| 技能页/编辑器/导入/源文件/备份（WP4.1–4.3） | [SkillPane.md](SkillPane.md)                 | done |
| 配置集页（WP5.1）                           | [GroupsPage.md](GroupsPage.md)               | done |
| 上下文预览（WP5.2）                         | [PreviewPane.md](PreviewPane.md)             | done |

> 本文件本身计入“组件文档数”，但不会替代具体组件文档；WP6.4 的覆盖检查以导出组件为准。
