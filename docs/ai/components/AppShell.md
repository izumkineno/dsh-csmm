# AppShell

## 路径与导出

- 文件：`src/UI/app/AppShell.tsx`
- 导出：具名 `AppShell`

## 职责

面板的固定骨架：跳转主内容链接、顶栏、未信任工作区横幅、作用域栏/窄宽作用域选择、四页签与主内容区，并用列级 `ErrorBoundary` 隔离故障。它只组合 Shell 组件，不承载页面业务；刷新与作用域切换前通过 `DirtyProvider`/`useDirtyGuard` 统一确认未保存更改。当前工作区未受信任时，横幅提供唯一的信任入口。

## Props

| 名称     | 类型      | 必填 | 默认 | 语义                 |
| -------- | --------- | ---- | ---- | -------------------- |
| children | ReactNode | 是   | —    | 当前页签的主内容区域 |

## State / 副作用

- 只调用一次 `usePanelNavigation()`，得到 `refresh`、`switchScope`、`refreshing`；`TopBar` 与 `ScopeRail` 通过 props 使用同一实例，避免两处各自维护请求序号。
- `useAnyDirty()` 读取页面/编辑器登记的未保存状态；刷新和作用域切换先 `await guard()`，取消时保持原页面与数据，确认后才调用导航 hook。
- `useSession()` 找当前 workspace；`trusted === false` 时渲染 `Alert` 横幅。点“信任此工作区”先过 dirty guard 与确认框，再 `queue.run([{ type: 'trust.set', workspaceId, trusted: true }])`。命令队列成功后自行 `host.load`/`host.snapshot`/`onSnapshot`，横幅不得再手动 `refresh()`，否则双载。
- 信任失败只 toast，不乐观隐藏横幅；成功后快照刷新使横幅消失。
- `useUiSelector(selectMainFocusRequest)` 读取焦点请求；`useEffect` 在请求值变化后把焦点移到 `main#csmm-main`。初始值 0 不抢焦点。
- 挂载时调用 `useDshCatalogWarmup()`：按作用域预热 DSH 技能目录，写 `skills/dshLoading`、`skills/dshLoaded`/`skills/dshFailed`；技能页/配置集页在 ready/loading 时跳过重复加载，错误时重试。
- 刷新或切换作用域时，`usePanelNavigation` 递增请求序号并依次 `host.load(scope, root)`、`host.snapshot()`、`bootstrap/loaded`；迟到响应按序号丢弃。AppShell 本身不发业务 RPC。
- 刷新期间 `.csmm-shell-body` 的 `aria-busy` 为 true。
- 布局列数由 `.csmm-root` 的容器查询控制，不在 JS 里读视口宽度。

## 依赖

- React：`useEffect`、`useRef`
- Shell 子组件：`TopBar`、`ScopeRail`/`ScopeSelect`、`PageTabs`、`ErrorBoundary`
- `usePanelNavigation`、`useDshCatalogWarmup`、`useUiSelector`、`selectMainFocusRequest`
- `useConfirm`、`useDirtyGuard`、`useAnyDirty`（`DirtyProvider` 由 `AppProviders` 提供）
- antd：`Alert`、`Button`（未信任横幅）；其余弹层与主题由外层 `AppProviders` 提供
- `useSession`、`useCommandQueue`、`useToast`

## 用法

```tsx
<AppProviders host={host} initialState={state}>
  <AppShell>
    <CurrentPage />
  </AppShell>
</AppProviders>
```

常规入口由 `NextApp` 组合 AppShell；不要在页面内再包一层 AppShell。

## 禁忌

- 不要在 `TopBar`、`ScopeRail` 或页面里再次调用 `usePanelNavigation`；刷新/切换必须共享 AppShell 的同一实例。
- 不要在 AppShell 里拉首个快照或发业务命令；首个快照由入口 `await host.snapshot()` 交给 `PanelRoot`，刷新由导航 hook 负责。
- 不要移除 skip link、`main#csmm-main` 的 `tabIndex={-1}` 或列级 ErrorBoundary。
- 不要把 `.csmm-root` 的滚动改到 AppShell 内部；面板唯一滚动边界是 `.csmm-root`。
- 不要把页面数据、表单或选中项塞进 Shell。

## 测试

- `tests/UI/app/Shell.test.tsx`（4 条）：skip link 指向 `#csmm-main`；全局刷新就地更新 revision；切到工作区时把工作区根路径传给 `host.load`；切页签后主区域获得焦点；有未保存更改时刷新先确认，取消不调用 host，确认后才重载；未信任工作区显示横幅，确认后发送 `trust.set`（含 workspaceId 与 `trusted: true`）并等横幅消失；不打开技能/MCP 页也显示页签计数（DSH 目录预热 + bootstrap servers）。
- `tests/UI/app/PanelRoot.test.tsx`（3 条）：首个快照的 loading/error/ready 门与重试回调；AppShell 只在 ready 后挂载。
- WP1.2 真实入口测量：1518px 宽时 `.csmm-shell-body` 为 `220px 1298px` 两列；容器宽 700/500px 时退为单列、作用域栏隐藏且作用域 Select 出现，无横向溢出（jsdom 无布局，窄宽证据来自真实入口）。

## 变更记录

- WP1.2：新增 AppShell，集中单例 `usePanelNavigation`、跳转主内容与列级错误边界；窄宽改用容器查询。
- WP1.5：补充组件文档与测试/布局证据。
- WP6.2 S7：刷新/作用域切换接入 dirty guard；补 dirty 刷新用例。
- S12.1 UX 加固：新增未信任工作区横幅与 `trust.set` 入口（先 dirty guard 再确认，命令队列自动刷新，不手动双载）；作用域导航可访问名区分 nav 与菜单。
- 2026-12-05（m14549）：AppShell 挂载即预热 DSH 技能目录，页签技能计数无需先打开技能/配置集页；新增 1 条 Shell 用例。
