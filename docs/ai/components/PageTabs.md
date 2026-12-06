# PageTabs

## 路径与导出

- 文件：`src/UI/app/PageTabs.tsx`
- 导出：具名 `PageTabs`

## 职责

渲染提示词、技能、MCP、配置集四个页面页签及计数徽标，并把点击转为 `ui/tabChanged`。不渲染页面内容，也不持有当前页签副本；切换前用 `DirtyProvider`/`useDirtyGuard` 确认未保存更改。页签外层是 `nav aria-label="资源页签"` 地标，内部 `Tabs` 也带同名 `aria-label`；窄宽溢出菜单的可访问名为“更多页签”（`locale.dropdownAriaLabel` + `EllipsisOutlined aria-label`）。

## Props

无。

## State / 副作用

- `useCatalogSelector(selectCatalogCounts)` 读取计数；`useUiSelector(selectUiTab)` 读取当前页签；`useDispatch` 发送切换。
- 无本地 state、无 effect、无 RPC；AppShell 在挂载时调用 `useDshCatalogWarmup` 预热 DSH 技能目录，因此技能计数无需先打开技能/配置集页。
- 计数口径固定：提示词 = sections + contexts + tools + customs；技能 = pluginSkills + dshSkills；MCP = servers；配置集 = groups。
- `Tabs` 为受控组件；`onChange` 先用 `isPageTab` 与同页守卫，`await guard()` 通过后才 dispatch，未知 key 或取消直接忽略。
- `useAnyDirty()` 判断是否有页面/编辑器登记的脏状态；`useConfirm()` 提供“有未保存的更改”确认，放弃后才切换。

## 依赖

- antd 6：`Badge`、`Tabs`；`@ant-design/icons` 的 `EllipsisOutlined`
- 计数 Badge 用 `color="var(--csmm-muted)"`，不用默认错误红，保证与作用域栏计数一致且对比度足够
- `PageTab` 类型、`selectCatalogCounts`、`selectUiTab`
- `useCatalogSelector`、`useUiSelector`、`useDispatch`
- `useAnyDirty`、`useDirtyGuard`、`useConfirm`

## 用法

```tsx
<PageTabs />
```

只应由 `AppShell` 渲染在页签栏位置。

## 禁忌

- 不要改成本地 `activeKey`；切换必须落到 `ui/tabChanged`，否则刷新/作用域切换后的 tab 保持逻辑会失效。
- 不要在页签标签里放页面按钮、菜单或加载逻辑。
- 新增页签必须同步 `PageTab` 联合类型、reducer 的页面重置、计数口径与本测试。
- 不要引入路由/hash 作为第二状态源。

## 测试

`tests/UI/app/PageTabs.test.tsx`（2 条）：四个页签存在；提示词/技能/MCP/配置集计数分别为 3/2/1/4；点击技能后 `aria-selected` 切换。第二条用 `DirtyProbe` 登记脏状态，切页签先确认，取消保持原页，确认“放弃更改并切换”后才切换。

## 变更记录

- WP1.2：新增受控四页签与计数徽标。
- WP1.5：补充组件文档与计数口径。
- WP6.2 S7：页签切换接入 dirty guard；补脏页签用例。
- S12.1 UX 加固：计数改中性对比色；补页签 `aria-label`、溢出菜单“更多页签”可访问名。
- 2026-12-05（m14549）：技能计数改由 AppShell 启动预热 DSH 技能目录，不再依赖打开技能页。
- 2026-12-06：页签外层改 `nav` 地标，补可访问名，避免只有无角色 div。
