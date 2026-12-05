# McpPage

## 路径与导出

- 页面：`src/UI/features/mcp/McpPage.tsx`，具名导出 `McpPage`，无 props。
- 列表行：`src/UI/features/mcp/McpList.tsx`，具名导出 `McpRow`、类型 `McpRowProps`。
- 详情：`src/UI/features/mcp/McpDetail.tsx`，具名导出 `McpDetail`、类型 `McpDetailProps`。
- 表单：`src/UI/features/mcp/ServerFormModal.tsx`，具名导出 `ServerFormModal`、类型 `ServerFormProps`。
- 工具选择：`src/UI/features/mcp/ToolPicker.tsx`，具名导出 `ToolPicker`、类型 `ToolPickerProps`。
- 纯函数：`serverForm.ts`（表单模型与校验）、`selectors.ts`（分组/工具/状态）、`commands.ts`（CommandInput 构造）。
- 页面状态：`src/UI/features/mcp/state.ts` 的 `McpState` 与 `createInitialMcpState`；action 在 `src/UI/app/state/types.ts`，reducer 分支在 `src/UI/app/state/reducer.ts`。

## 职责

把 MCP 服务器从列表到详情的完整操作流接进新 UI：本层/继承分组、搜索、新建/编辑、启停、测试连接、删除确认、工具白名单选择与保存。页面只编排状态与命令，表单校验、地址回退、状态文案都放在可单测的纯函数里。另补齐 MCP 尾部 parity：OAuth 登录/断开（走 `mcp.save`，继承定义保存为本层副本）、重启连接反馈（只提示，不伪造宿主重连）、查看脱敏原文并复制、显示所属配置集并跳转 manage。

## Props

`McpPage` 无 props，从 Provider 读取 host、dispatch、作用域与 catalog。

| 组件              | 名称                                       | 类型                                        | 必填 | 语义                              |
| ----------------- | ------------------------------------------ | ------------------------------------------- | ---- | --------------------------------- |
| `McpRow`          | server                                     | McpServerRecord                             | 是   | 当前行服务器                      |
| `McpRow`          | scope                                      | Scope                                       | 是   | 用于标记“继承全局”                |
| `McpRow`          | selected                                   | boolean                                     | 是   | 当前选中态                        |
| `McpRow`          | onSelect                                   | (name: string) => void                      | 是   | 选中服务器                        |
| `McpRow`          | actions                                    | ReactNode                                   | 是   | 测试/编辑图标动作，放在主按钮之外 |
| `McpDetail`       | server                                     | McpServerRecord                             | 是   | 详情主体                          |
| `McpDetail`       | scope                                      | Scope                                       | 是   | 判断本层/继承                     |
| `McpDetail`       | tools                                      | ToolRecord[]                                | 是   | 当前工具草稿或已保存工具          |
| `McpDetail`       | status                                     | ServerStatus                                | 是   | 测试后的覆盖状态                  |
| `McpDetail`       | testing                                    | boolean                                     | 是   | 测试按钮 loading                  |
| `McpDetail`       | testMessage                                | string                                      | 是   | 测试结果说明                      |
| `McpDetail`       | onEdit/onToggle/onDelete/onTools/onTest    | () => void                                  | 是   | 详情动作                          |
| `McpDetail`       | onOAuth                                    | () => void                                  | 是   | OAuth 登录/断开                   |
| `McpDetail`       | onRestart                                  | () => void                                  | 是   | 重启连接反馈                      |
| `McpDetail`       | groups                                     | GroupRecord[]                               | 是   | 包含该 MCP 的配置集               |
| `McpDetail`       | onFocusGroup                               | (group: GroupRecord) => void                | 是   | 聚焦配置集并切 manage             |
| `ServerFormModal` | open                                       | boolean                                     | 是   | 是否显示                          |
| `ServerFormModal` | base                                       | McpServerRecord \| null                     | 是   | null 为新建，否则编辑             |
| `ServerFormModal` | existingNames                              | string[]                                    | 是   | 名称重复校验                      |
| `ServerFormModal` | onCancel                                   | () => void                                  | 是   | 关闭                              |
| `ServerFormModal` | onSubmit                                   | (values: ServerFormValues) => Promise<void> | 是   | 校验通过后保存                    |
| `ToolPicker`      | open                                       | boolean                                     | 是   | 是否显示                          |
| `ToolPicker`      | server                                     | McpServerRecord                             | 是   | 标题与工具归属                    |
| `ToolPicker`      | tools                                      | ToolRecord[]                                | 是   | 当前草稿                          |
| `ToolPicker`      | query                                      | string                                      | 是   | 工具搜索词                        |
| `ToolPicker`      | dirty                                      | boolean                                     | 是   | 未保存提示                        |
| `ToolPicker`      | saving                                     | boolean                                     | 是   | 保存按钮 loading                  |
| `ToolPicker`      | onQueryChange/onToolsChange/onClose/onSave | 函数                                        | 是   | 搜索、勾选、关闭、保存            |

## State / 副作用

- 页面只保留 UI 局部状态：列表折叠键 `activeKeys`、工具保存中 `toolSaving`、工具弹窗 `toolOpen`；业务状态全部进 `AppState.mcp`。
- `McpDetail` 本地 `rawOpen` 控制原文 Modal；JSON 由 `maskedServerDefinition` 构造，URL 账号/密码与敏感 query 值替换为 `***`，env/headers 只输出键名；复制走 `useCopy`，成功/失败都 toast。
- OAuth 切换通过 `queue.run([toggleOAuthCommand(scope, server)])` 发 `mcp.save`，继承的全局定义会按当前作用域保存成本层副本；重启只 toast 复用 `copy.restart`，不调用 host；点击归属配置集 dispatch `groups/selected`、`groups/focusItem` 与 `ui/tabChanged('manage')`。
- `useNarrowPanel` 用 `ResizeObserver` 观察页面根宽度；宽度小于 860 时详情改用 `PanelDrawer`，否则右侧内联详情。窗口没有 `ResizeObserver` 时退回 `window.resize`。
- `reload` 由“重新加载本页”/重试事件调用：先 dispatch `bootstrap/loading`，再 `host.load(scope, root)` 与 `host.snapshot()`，最后 dispatch `bootstrap/loaded`；没有渲染期 RPC。顶栏全局刷新是另一个入口，按钮文案已区分。
- 窄宽由共享 `useNarrowPanel(860)` 以页面容器宽度判定，页根写 `data-narrow`；为真时布局单列，详情进 `PanelDrawer`。抽屉标题固定“服务器详情”，不与正文同名标题重复；页面标题是视觉隐藏的 h2（页签已表达当前页），详情 h3、工具区 h4；工具条左侧是搜索框（门户自列表），右侧刷新/新建右对齐；窄宽搜索独占一行、操作换行。
- 写操作全部走 `useCommandQueue().run([...])`：保存、启停、删除、工具保存各发一条 `CommandInput`；队列成功后自动 reload 快照。
- 测试连接走 `host.testConnection(server)`，只把结果写入 `mcp.testStatuses/testMessages` 与工具草稿，不自动修改 catalog 的 `status`（`updateServer: false`）。
- 删除继承的全局服务器时，文案改为“停用”，仍发 `mcp.delete`；宿主把它解释为当前工作区的停用覆盖。
- 打开新建/编辑/工具弹窗前用 `returnFocusRef` 记录 `document.activeElement`；弹层全部关闭后 Effect 把焦点还给该元素。Modal/Drawer 打开时 `styles/index.css` 通过 `:has()` 给 `.csmm-main` 加 `overflow:hidden`，关闭恢复。

## 依赖

- antd 6：`Button`、`Space`、`Typography`、`Alert`、`Descriptions`、`Switch`、`Modal`、`Form`、`Input`、`Select`、`Collapse`、`Checkbox`、`Empty`、`Tag`。
- 共享：`ResourceListShell`、`PanelDrawer`、`EntityRow`、`DetailHeader`、`StatusTag`、`EmptyState`、`ErrorState`、`IconButton`、`KeyValueEditor`、`useCommandQueue`、`useConfirm`、`useToast`、`useCopy`。
- 传输：`src/UI/data/host.ts` 的 `PanelHost.load/snapshot/testConnection`；不直接 `fetch`。
- 类型：`src/shared/types.ts` 的 `McpServerRecord`、`ToolRecord`、`GroupRecord`、`ConnectionOutcome`、`CommandInput`。

## 用法

```tsx
<AppProviders host={host}>
  <McpPage />
</AppProviders>
```

表单校验与命令构造可独立使用：

```ts
const issues = validateServerForm(values, existingNames, base?.name ?? null)
const command = saveServerCommand(values, base, { kind: 'workspace', id })
```

## 禁忌

- 不把密钥值写进 `McpServerRecord`：表单只保留键名，值走 `secrets.env`/`secrets.headers` 补丁；空值不覆盖已有密钥，`null` 表示删除。
- 不在页面里直接拼 RPC 或绕过 `useCommandQueue`；所有写都必须经过单例队列。
- 不用自研 Modal/Drawer/Confirm/Table；表单用 antd Form，窄宽详情复用 `PanelDrawer`，确认用 `useConfirm`。
- 不把测试连接结果直接写 catalog；只在用户保存后由快照刷新。
- 名称保存后锁定（编辑态 `Input disabled`）；名称规则固定为 `/^[A-Za-z0-9_-]{1,32}$/`，不要放宽到空格或中文。
- 工具搜索不改变工具集合；`全选当前结果`/`全部不选`只作用于当前搜索结果。

## 测试

- `tests/UI/features/mcp/serverForm.test.ts`（9 条）：默认值/名称规则、编辑回填不回显密钥、oauth 优先、名称重复与改名、stdio/http 必填、键重复与重连窗口、stdio trim 与 secret 删除、bearer 去重 Authorization、空密钥保留。
- `tests/UI/features/mcp/commands.test.ts`（4 条）：`mcp.save` 的 secrets 不进入 server、toggle/delete 的 scope、`mcp.tools` 全量工具、stdio/http 地址回退。
- `tests/UI/features/mcp/selectors.test.ts`（5 条）：本层/继承分组、global 无继承组、按名选中、工具搜索与计数、状态/测试覆盖。
- `tests/UI/features/mcp/McpPage.test.tsx`（18 条）：列表搜索与详情、编辑保存、测试连接、继承服务器停用确认、窄宽 PanelDrawer、工具选择保存、新建/删除/删除失败、启停、焦点归还、连接失败重试、加载→错误→恢复；S5 增 OAuth 切换写入、重启只反馈、原文脱敏与复制、配置集归属与跳转、无归属提示。
- `tests/UI/shared/ui/ResourceListShell.test.tsx` 新增 1 条：未保存折叠状态时搜索再清空仍显示全部分组。
- WP2.1 合计 25 条；WP2.2 增 `McpPage` 7 条，MCP 相关合计 32 条（含 `ResourceListShell` 1 条）；`npm run test:next` 为 31 files / 127 tests（另 `ThemeBridge` +1 条中文 locale）。
- 深色真实入口证据：`.omd/baseline/next-wp21-list-dark.png`、`next-wp21-form-errors-dark.png`、`next-wp21-detail-dark.png`、`next-wp21-delete-confirm-dark.png`、`next-wp21-narrow-empty.png`。窄宽截图只证明列表/工具栏切换，Drawer 证据由 RTL 测试提供，因为强制 420px 容器时 antd Drawer 仍按全视口定位。
- WP2.2 证据：`.omd/baseline/next-wp22-modal-dark.png`、`next-wp22-old-mcp.png`、`next-wp22-new-mcp.png`；320×800 真实 CSS 视口见 `next-wp22-narrow-320-list.png`、`next-wp22-narrow-320-drawer.png`、`next-wp22-narrow-320-modal.png`（Headless Edge CDP）。

## 变更记录

- WP2.1：新增 MCP 页、表单纯函数、命令构造、页面 selectors 与 25 条测试；复用 `PanelDrawer` 处理窄宽详情；`ResourceListShell` 修复“无已保存折叠状态时清空搜索导致全部折叠”的共享层缺陷。
- WP2.2：补 G3 证据与 7 条页面测试（新建/删除/删除失败/启停/焦点/连接失败/加载恢复）；Modal 关闭名随 `ThemeBridge` 中文化；宿主 `.csmm-main` 滚动锁与焦点归还落地。
- WP6.2 S5：补 OAuth 登录/断开（`toggleOAuthCommand`）、重启反馈、脱敏原文 Modal/复制、配置集归属与 manage 跳转；`McpPage.test.tsx` 增 5 条，MCP 相关合计 37 条，全套 48 files / 268 tests。
- 2026-12-04 WP6.4 S9：复核 S5 后全套计数为 48 files / 268 tests；页面 18 条与 INDEX 一致。
- S12.1 UX 加固：本页新增抽屉/窄宽用例不变，全套因 Shell 信任横幅增至 48 files / 269 tests。
- 2026-12-05（m14187）：搜索框经 `createPortal` 移到工具栏左侧；`ResourceListShell` 增 1 条 portal 用例，全套 48 files / 271 tests。
