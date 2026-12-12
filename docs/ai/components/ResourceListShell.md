# ResourceListShell

## 路径与导出

- 文件：`src/UI/shared/ui/ResourceListShell.tsx`
- 导出：具名 `ResourceListShell`、类型 `ResourceListShellProps`、`ResourceListGroup`

## 职责

分组列表只依赖分组、行渲染函数和搜索状态；整页空态文案和操作不参与分组缓存。

分组资源的唯一列表壳：标题（`h3`）、搜索、折叠、计数、空/错/载状态与折叠状态持久化。业务行由调用方通过 `renderItem` 注入。分组计数用中性数字，不用红色 Badge；分组内空态与整页空态分开。

## Props

| 名称              | 类型                                              | 必填 | 默认       | 语义                                                     |
| ----------------- | ------------------------------------------------- | ---- | ---------- | -------------------------------------------------------- |
| title             | string                                            | 是   | —          | 列表标题，也用于搜索框的可访问名                         |
| groups            | Array<{ key: string; label: string; items: T[] }> | 是   | —          | 分组与组内条目                                           |
| query             | string                                            | 是   | —          | 受控搜索词                                               |
| onQueryChange     | (value: string) => void                           | 是   | —          | 搜索词变化                                               |
| activeKey         | string[]                                          | 是   | —          | 受控展开的组 key                                         |
| onActiveKeyChange | (keys: string[]) => void                          | 是   | —          | 展开组变化                                               |
| renderItem        | (item: T, groupKey: string) => ReactNode          | 是   | —          | 单行渲染                                                 |
| loading           | boolean                                           | 否   | false      | 显示 Skeleton，并在 `role="status"` 区域播报“正在加载…”  |
| error             | string \| null                                    | 否   | null       | 显示错误 Alert，可与 onRetry 组合                        |
| onRetry           | () => void                                        | 否   | —          | 错误态重试                                               |
| emptyText         | string                                            | 否   | '暂无数据' | 整页空态文案（无分组或全部组为空）                       |
| emptyAction       | ReactNode                                         | 否   | —          | 整页空态下的行动入口；只在所有组为空时渲染，搜索中不渲染 |
| storageKey        | string                                            | 是   | —          | localStorage 键；作用域相关列表必须带 scope              |
| searchTarget      | HTMLElement \| null                               | 否   | null       | 把搜索框渲染到该容器（如页面工具栏）；为空时留在列表内   |

## State / 副作用

- `useLocalStorage` 持久化展开的组 key。
- 首次挂载时若 `activeKey` 为空且本地有记录，通过 `onActiveKeyChange` 恢复到父组件。
- 搜索词非空时强制展开全部组；搜索期间忽略折叠操作，清空搜索后恢复本地记录的 key。
- 每个折叠面板的单元先挂载（Collapse 的 `forceRender`），保证 `aria-controls` 指向的元素存在。
- 整页空态（无分组或全部组为空）只渲染一个 antd `Empty`，并把 `emptyAction` 作为 children；混合空组只显示“本组暂无条目”，不重复创建入口。搜索态只说明“没有匹配”，不展示创建/刷新入口。
- 加载态包在 `role="status"`、`aria-live="polite"` 容器里，视觉 Skeleton 之外还有视觉隐藏文本，屏幕阅读器能听到加载开始。
- 列表标题渲染为 `h3`，可访问名为“{title}列表”，避免与页面级 h2 同名；视觉字号仍为 13px。
- 搜索按钮的可访问名固定为“搜索”（`searchIcon` 上的 `aria-label`），不随 antd 默认英文名变化。
- 传入 `searchTarget` 时用 `createPortal` 把搜索框投送到该容器；只移动 DOM，受控 `query`、清空恢复折叠与折叠持久化逻辑不变。列表内不再渲染搜索行，列表标题仍保留。

## 依赖

- antd 6：`Alert`、`Button`、`Collapse`、`Empty`、`Input`、`Listy`、`Skeleton`、`Typography`
- 共享：`useLocalStorage`
- `react-dom`：`createPortal`（页面向工具栏投送搜索框）

## 用法

```tsx
<ResourceListShell
  title="服务器"
  groups={[{ key: 'global', label: '全局', items: servers }]}
  query={query}
  onQueryChange={setQuery}
  activeKey={activeKey}
  onActiveKeyChange={setActiveKey}
  renderItem={(server) => <ServerRow server={server} />}
  storageKey={`dsh-csmm:ui:v2:mcp:list:${scopeKey}`}
  searchTarget={searchSlot}
/>
```

## 禁忌

- 不放加载、保存、删除等业务副作用；这些由调用方在 `renderItem` 或父组件处理。
- 不自行实现搜索框、折叠、计数、空态或列表原语。
- 不把不带作用域的 `storageKey` 用在按 scope 变化的列表上。
- 搜索态不是用户可编辑的折叠状态；不要在搜索期间写回持久化。

## 测试

`tests/UI/shared/ui/ResourceListShell.test.tsx`

覆盖：分组/计数、`aria-controls` 目标存在、折叠持久化、搜索强制展开与清空恢复、搜索期间折叠不入库、加载/错误/空态；分组内空态在搜索时显示“没有匹配的条目”，多组时显示“本组暂无条目”；`emptyAction` 只在所有组为空时出现一次，混合空组不显示；传入 `searchTarget` 时搜索框被门户到目标容器（`input[type="search"]` 在目标内）。

`tests/UI/shared/ui/a11y.test.tsx`：搜索按钮可访问名为“搜索”，且与行操作一起按 DOM 顺序可 Tab。

## 变更记录

- WP1.3：新增；antd 6 的 `List` 已弃用，行渲染改用 `Listy`。
- G2（2026-12-01）：搜索图标显式 `aria-label="搜索"`，修复搜索按钮可访问名为英文 “search”。
- 2026-12-06：新增 `emptyAction`（空态 CTA）；加载态改为 `role="status"` 播报；`emptyAction` 只在非搜索态渲染；列表标题改 `h3` 并给独立可访问名。
- 2026-12-06（m03628）：修复混合空组重复渲染整页 CTA；`emptyAction` 只在整个列表为空时出现一次。
- S12.1 UX 加固：分组计数由红色 `Badge` 改中性 `.csmm-resource-list-count`；分组空态与整页空态分离；折叠头内边距降为 8px、内容盒为 0、列表项去掉额外上下 2px。
- S12.1 后续（m14041）：`Listy` 默认给每项 `padding: 12px 16px`，与 `EntityRow` 的 4px/6px 叠加导致行留白过大；在 `.csmm-resource-list .csmm-listy-item` 清零，只保留行自身留白。
- 2026-12-05（m14187）：新增 `searchTarget`，四页通过 `createPortal` 把搜索框移到工具栏左侧；宽屏搜索与筛选/操作同排，窄宽搜索独占一行。新增 1 条 portal 用例，套件 5 条。
