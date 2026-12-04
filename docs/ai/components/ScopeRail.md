# ScopeRail

## 路径与导出

- 文件：`src/UI-next/app/ScopeRail.tsx`
- 导出：`ScopeRail`、`ScopeSelect`、`parseScopeKey`

## 职责

作用域导航。宽屏用左侧 `Menu` 展示全局与全部工作区；窄宽用顶部 `Select` 展示同一组选项。两者共享 `onSwitchScope`，不自行加载数据。

## Props

| 组件        | 名称          | 类型                   | 必填 | 默认 | 语义                   |
| ----------- | ------------- | ---------------------- | ---- | ---- | ---------------------- |
| ScopeRail   | onSwitchScope | (scope: Scope) => void | 是   | —    | 用户选择作用域后的回调 |
| ScopeSelect | onSwitchScope | (scope: Scope) => void | 是   | —    | 窄宽选择器的同一回调   |

`parseScopeKey(key: string): Scope`：`global:` → `{ kind: 'global' }`；`workspace:<id>` → 工作区作用域；其他值回退全局。

## State / 副作用

- `ScopeRail` 读取 `session.scope`、`session.workspaces` 与 catalog；没有本地 state、effect 或异步请求。
- 每个作用域的资源计数只统计该作用域的 `groups + customs`；当前作用域加“当前”Tag，未信任工作区加“未信任”Tag。
- `ScopeSelect` 只读取 session，选项值与 `Menu` 一样使用 `scopeKey`；当前值也由 `scopeKey(session.scope)` 决定。
- 切换动作由 `AppShell` 传入的 `switchScope` 执行；请求序号与迟到响应处理都在 `usePanelNavigation`。

## 依赖

- antd 6：`Badge`、`Menu`、`Select`、`Tag`、`Typography`
- `@ant-design/icons`：`FolderOutlined`、`GlobalOutlined`
- `isSameScope`、`scopeKey`、`selectCatalogCounts`
- `useSession`、`useCatalog`、`useCatalogSelector`

## 用法

```tsx
<nav aria-label="作用域">
  <ScopeRail onSwitchScope={switchScope} />
</nav>
<div className="csmm-compact-scope">
  <ScopeSelect onSwitchScope={switchScope} />
</div>
```

两个组件都由 `AppShell` 渲染；宽窄切换由 CSS 容器查询控制，两个节点可以同时存在。

## 禁忌

- 不要在 ScopeRail/ScopeSelect 内调用 `host.load`、`host.snapshot` 或自建请求序号；切换只调用传入回调。
- 不要引入第三种作用域；选项只来自全局与 `session.workspaces`。
- 不要自行解析 `workspace:<id>` 或另造 key 格式；统一用 `scopeKey`/`parseScopeKey`。
- 不要把计数改成“当前页签条目数”；作用域计数固定为 groups + customs。
- 不要用 JS 媒体查询替换容器查询；窄宽由 `.csmm-compact-scope` 与 `.csmm-page-tabs` 的 CSS 断点控制。

## 测试

- 无独立单测；由 `tests/UI-next/app/Shell.test.tsx` 第 1 条覆盖点击工作区后 `host.load` 收到 `{ kind: 'workspace', id: 'w1' }` 与根路径 `E:/w1`，并验证未信任标签存在（该文件现有 2 条，第 2 条是刷新 dirty guard）。
- 真实入口 WP1.2：1518px 宽时 rail 显示、compact select 隐藏；容器宽 700/500px 时 rail 隐藏、compact select 显示，作用域总览和当前项仍可见。

## 变更记录

- WP1.2：新增作用域栏、窄宽选择器与 `parseScopeKey`；资源计数限定为 groups + customs。
- WP1.5：补充组件文档、测试与容器查询证据。
- WP6.4 S9：把 Shell 测试引用从旧的 1 条修正为“第 1 条 / 文件现有 2 条”，避免与 S7 新增 dirty guard 混淆。
