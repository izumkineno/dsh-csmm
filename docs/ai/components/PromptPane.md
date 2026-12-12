# PromptPane（提示词页）

页内快照刷新与 Shell 共用 `usePanelNavigation`，迟到的成功和失败结果均不更新界面。

## 路径与导出

- 页面：`src/UI/features/prompts/PromptsPage.tsx`，具名导出 `PromptsPage`，无 props。
- 列表行：`src/UI/features/prompts/PromptList.tsx`，具名导出 `PromptRow`、类型 `PromptRowProps`。
- 详情：`src/UI/features/prompts/PromptDetail.tsx`，具名导出 `PromptDetail`、类型 `PromptDetailProps`。
- 新建/编辑弹窗：`src/UI/features/prompts/CustomPromptModal.tsx`，具名导出 `CustomPromptModal`、类型 `CustomPromptModalProps`。
- 纯函数：`selectors.ts`（合并/分组/详情/计数/配置集归属）、`customPrompt.ts`（默认标题、校验、记录构造与更新）、`commands.ts`（`custom.save/toggle/delete` 的 `CommandInput`）。
- 页面状态：`src/UI/features/prompts/state.ts` 的 `PromptsState`、`PromptSelection`、`PromptFilter`；action 在 `src/UI/app/state/types.ts`，reducer 分支在 `src/UI/app/state/reducer.ts`。

## 职责

把提示词目录、详情与自定义提示词编辑接进新 UI：自有段与 DSH 运行上下文/工具定义合并去重，按自定义/提示词段/运行上下文/工具定义分组；工具栏左侧搜索、类型过滤，列表内折叠，右侧 Markdown 详情；自定义提示词支持新建、编辑、启停与删除，只读条目可复制全文并跳转配置集。

## Props

`PromptsPage` 无 props，从 Provider 读取 host、dispatch、作用域与 catalog。

| 组件                | 名称                               | 类型                                        | 必填 | 语义                           |
| ------------------- | ---------------------------------- | ------------------------------------------- | ---- | ------------------------------ |
| `PromptRow`         | entry                              | PromptEntry                                 | 是   | 合并后的目录条目               |
| `PromptRow`         | selected                           | boolean                                     | 是   | 当前选中态                     |
| `PromptRow`         | onSelect                           | (selection: PromptSelection) => void        | 是   | 选中条目                       |
| `PromptRow`         | onToggleCustom                     | (id: string) => void                        | 否   | 自定义条目启停；缺省不渲染勾选 |
| `PromptDetail`      | detail                             | PromptDetailView                            | 是   | 标题、来源、正文、只读标记     |
| `PromptDetail`      | custom                             | CustomPromptRecord \| null                  | 是   | 自定义记录；只读条目为 null    |
| `PromptDetail`      | groups                             | GroupRecord[]                               | 是   | 包含该条目的当前作用域配置集   |
| `PromptDetail`      | onCopy/onEdit/onDelete/onConfigure | () => void                                  | 是   | 复制、编辑、删除、跳配置集     |
| `PromptDetail`      | gate                               | PromptGate                                  | 是   | 自定义提示词能否进入 agent     |
| `PromptDetail`      | onOpenGroups                       | () => void                                  | 是   | gate 警告里的“去配置集启用”    |
| `CustomPromptModal` | open                               | boolean                                     | 是   | 是否显示                       |
| `CustomPromptModal` | base                               | CustomPromptRecord \| null                  | 是   | null 为新建                    |
| `CustomPromptModal` | existing                           | CustomPromptRecord[]                        | 是   | 同作用域重名校验               |
| `CustomPromptModal` | initialTitle                       | string                                      | 是   | 新建时的默认标题               |
| `CustomPromptModal` | onCancel                           | () => void                                  | 是   | 关闭；有改动时先确认丢弃       |
| `CustomPromptModal` | onSubmit                           | (input: CustomPromptInput) => Promise<void> | 是   | 校验通过后保存                 |

## State / 副作用

- 业务状态全部进 `AppState.prompts`：`selected`、`query`、`filter`、`draft`、`disabled`；列表折叠键 `activeKeys` 与弹窗表单是页面局部状态。
- 运行上下文由 `host.listPrompts()` 读取：进入页面与作用域变化时发 `prompts/liveLoading`，成功写 `session.livePrompts`（并把工具定义写入 `catalog.tools`；工具目录是当前 profile 所有预设的并集，段/上下文仍来自默认预设），失败写 `prompts/liveFailed` 并在详情区显示“运行上下文读取失败”与重试。`reloadBootstrap` 重取 catalog 快照，页内“重新加载本页”同时并行触发二者。
- 窄宽由共享 `useNarrowPanel(1023)` 以页面容器宽度判定，页根写 `data-narrow`；为真时两栏变单列、列表静态展开、详情进 `PanelDrawer`。抽屉标题固定“提示词详情”，不与正文 `DetailHeader` 的同名标题重复。
- 页面标题是视觉隐藏的 h2（页签已表达当前页，避免重复大标题占高），详情标题为 h3，避免 h4 跳级；工具条左侧是搜索框（门户自列表），右侧筛选/刷新/新建右对齐；窄宽搜索独占一行、操作换行后仍右对齐。
- 写入 gate：`previewWinningLayer` 给出本层或上层生效配置集；`gate` 计算为“winner.group 且同作用域 → local；有 winner.group → inherited；否则 none”。`PromptDetail` 对 custom 显示 local「随生效配置集「X」自动注入」、inherited「上层配置集「X」不注入本层自定义」、none「尚未生效：本层没有生效配置集」；后两者渲染 warning Alert，action「去配置集启用」发 `ui/tabChanged 'manage'`。保存 custom 时 local 用 success，inherited/none 用 warning 并说明未进入 agent。
- 写操作全部走 `useCommandQueue().run([...])`：新建/编辑发 `custom.save`，启停发 `custom.toggle`，删除发 `custom.delete`；队列成功后自动 reload 快照。保存失败时保留弹窗与草稿，只显示错误提示，不显示成功。启停成功用 `toast.undo` 撤销。
- 删除前用 `useConfirm` 二次确认；成功后清空选中、请求主区回焦（`ui/focusRequested`）并提示“自定义提示词已删除”。
- 自定义弹窗以 `base`/初值做 JSON 脏检查；有改动时取消（按钮、Escape、遮罩）先确认“放弃未保存的修改？”，遮罩默认不可关闭，提交中禁用关闭；标题与正文 input 通过 `htmlFor` 关联 label。弹窗 key 含作用域，切作用域重建。
- 未信任工作区：新建按钮禁用并给出 title；页面空态在非搜索/非筛选/已信任时提供“新建自定义” CTA；搜索无匹配时只说明没有匹配。
- 宽屏右侧内联详情；页面容器宽度小于 1023 时改用 `PanelDrawer`，关闭后焦点回到触发点；抽屉只在点击提示词行后显式打开，切页签/首次渲染不自动弹出。弹层打开时 `.csmm-main` 通过 `:has(.csmm-modal-root)` 锁滚动，关闭恢复。
- “在配置集中编辑”发 `groups/focusItem` 与 `ui/tabChanged 'manage'`，由配置集页读取定位目标。

## 依赖

- antd 6：`Button`、`Checkbox`、`Descriptions`、`Form`、`Input`、`Modal`、`Select`、`Space`、`Tag`、`Typography`、`Alert`。
- 共享：`ResourceListShell`、`PanelDrawer`、`EntityRow`、`DetailHeader`、`StatusTag`、`EmptyState`、`LoadingState`、`ErrorState`、`IconButton`、`MarkdownView`、`useCommandQueue`、`useConfirm`、`useCopy`、`useToast`。
- 传输：`src/UI/data/host.ts` 的 `PanelHost.load/snapshot/listPrompts`；不直接 `fetch`。
- 类型：`src/shared/types.ts` 的 `SectionRecord`、`CustomPromptRecord`、`PromptSectionView`、`GroupRecord`、`CommandInput`。

## 用法

```tsx
<AppProviders host={host}>
  <PromptsPage />
</AppProviders>
```

纯函数可独立使用：

```ts
const groups = selectPromptGroups(customs, sections, live, scope, query, 'all')
const detail = selectPromptDetail(customs, sections, live, selection)
const record = buildCustomPrompt(scope, { title: '审查口径', text: '先看边界条件。' })
```

## 禁忌

- 不在页面里手写命令对象；`expectedRevision` 只由传输层注入。
- 不把只读条目做成可编辑；来源与只读边界不能混。
- 不绕过 `selectPromptGroups` 自行合并 live/own 条目，否则会重复或漏掉覆盖关系。
- 不在 render 期发 RPC 或写 ref；异步只放 effect 与事件处理器。
- 自定义标题必填且同作用域不重名；正文可为空，但空正文详情显示空态。

## 测试

- `tests/UI/features/prompts/selectors.test.ts`（4）：四组去重、过滤/计数、详情优先级、配置集归属。
- `tests/UI/features/prompts/customPrompt.test.ts`（4）：默认编号、空/超长/重名校验、记录构造、更新保留 id/scope/enabled。
- `tests/UI/features/prompts/commands.test.ts`（2）：保存复制 scope、启停/删除命令。
- `tests/UI/features/prompts/PromptsPage.test.tsx`（8）：分组详情/复制、新建校验与保存、保存失败保留草稿、启停/删除确认、配置集跳转、窄宽 Drawer、live 读取失败重试、编辑现有自定义并回填初始值。
- 合计 18 条；全套见 `npm run test:next`。

## 变更记录

- WP3.1 新建页面与组件；提示词页 parity P1–P8 的 P0 路径已覆盖，P1 复制有成功/失败提示。
- 与旧 UI 的差异：详情正文由纯文本改为 Markdown；新建改用 Modal（旧 UI 为立即创建后内联编辑）；删除改为确认框且不提供 6 秒撤销（旧 UI 的撤销依赖定时器，新 UI 以确认替代）。
- 2026-12-04 WP6.4 S9：按实际用例把 PromptsPage 7→8、合计 17→18，补编辑现有自定义的覆盖说明；文档结构与测试计数复核。
- 2026-12-05（m14187）：搜索框由 `ResourceListShell` 经 `createPortal` 移到工具栏左侧；列表内只剩分组标题与折叠，列表标题保留。
- 2026-12-06 批判修复：新增 `PromptGate` 详情门禁与“去配置集启用”CTA，保存 toast 区分 local/inherited/none；自定义弹窗加脏确认、遮罩不可关与 label 关联；未信任工作区禁用新建；空态补 CTA；启停加撤销；窄宽阈值对齐 1023。
