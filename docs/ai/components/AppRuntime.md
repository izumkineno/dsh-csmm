# AppRuntime（应用运行时）

四页与 Shell 发起快照刷新时各生成唯一标识，reducer 只接受当前标识；切换作用域使旧标识失效。RPC 会话按请求顺序保护缓存，防止迟到的响应回退写入版本。

## 路径与导出

- 入口页：`src/UI/app/NextApp.tsx`，具名导出 `NextApp`。
- 根容器：`src/UI/app/PanelRoot.tsx`，具名导出 `PanelRoot`。
- 启动门：`src/UI/app/Bootstrap.tsx`，具名导出 `Bootstrap`、类型 `PanelBootState`、`PendingPanelBootState`。
- Provider 组合：`src/UI/app/AppProviders.tsx`，具名导出 `AppProviders`。
- 错误边界：`src/UI/app/ErrorBoundary.tsx`，具名导出 `ErrorBoundary`。
- 顶栏：`src/UI/app/TopBar.tsx`，具名导出 `TopBar`、类型 `TopBarProps`。
- 写队列：`src/UI/app/CommandQueueProvider.tsx`，具名导出 `CommandQueueProvider`、`useCommandQueueContext`。
- 脏状态：`src/UI/app/DirtyState.tsx`，具名导出 `DirtyProvider`、`useRegisterDirty`、`useAnyDirty`。
- 宿主：`src/UI/app/PanelHostProvider.tsx`，具名导出 `PanelHostProvider`、`usePanelHost`。
- 状态根：`src/UI/app/state/AppStateProvider.tsx`，具名导出 `AppStateProvider`。
- dispatch：`src/UI/app/state/DispatchContext.tsx`，具名导出 `DispatchProvider`、`useDispatch`。
- 九切片：`src/UI/app/state/StateContext.tsx`，具名导出 `StateProvider`、九个 `useX` 与九个 `useXSelector`。
- 主题：`src/UI/theme/ThemeBridge.tsx`，具名导出 `ThemeBridge`、`useRootContainer`，并重导出 `usePrefersDark`；主题模式由 `.csmm-root[data-theme]` 统一驱动 antd token 与 CSS 变量。
- 启动画面：`src/UI/view/BootScreen.tsx`，具名导出 `BootScreen`、类型 `BootScreenProps`。

## 职责

这一组是面板的运行时骨架，不含业务语义：`PanelRoot` 把首个快照之前的状态挡在启动门，快照到达后一次性建好主题、宿主、状态、脏状态与写队列，再把 `NextApp` 挂到 `AppShell` 内。页面只消费 Provider，不自行创建队列、不直接拿 transport。

Provider 层级固定为：

```tsx
ThemeBridge
PanelHostProvider
AppStateProvider
DispatchProvider
StateProvider
DirtyProvider
CommandQueueProvider
AppShell / NextApp / 页面
```

pages 的每一条写命令必须经过 `useCommandQueue`；所有未保存状态经 `useRegisterDirty` 汇总，由 `PageTabs`、刷新与作用域切换统一确认。

## Props

### 顶层组件

| 组件            | 名称           | 类型                    | 必填 | 默认                 | 语义                             |
| --------------- | -------------- | ----------------------- | ---- | -------------------- | -------------------------------- |
| `NextApp`       | 无             | —                       | —    | —                    | 只按 `ui.tab` 选择四个真实页面   |
| `PanelRoot`     | `host`         | `PanelHost`             | 是   | —                    | 面板传输层                       |
| `PanelRoot`     | `boot`         | `PanelBootState`        | 是   | —                    | loading / error / ready 三态     |
| `PanelRoot`     | `onRetry`      | `() => void`            | 否   | —                    | 启动失败后的重试                 |
| `PanelRoot`     | `children`     | `ReactNode`             | 是   | —                    | ready 后挂载的面板内容           |
| `Bootstrap`     | `state`        | `PendingPanelBootState` | 是   | —                    | 仅 loading / error               |
| `Bootstrap`     | `onRetry`      | `() => void`            | 否   | —                    | 错误重试                         |
| `AppProviders`  | `host`         | `PanelHost`             | 是   | —                    | 注入宿主                         |
| `AppProviders`  | `initialState` | `AppState`              | 是   | —                    | 首个快照构造的初始状态           |
| `AppProviders`  | `children`     | `ReactNode`             | 是   | —                    | 面板内容                         |
| `TopBar`        | `refreshing`   | `boolean`               | 是   | —                    | 刷新按钮 loading                 |
| `TopBar`        | `onRefresh`    | `() => void`            | 是   | —                    | 刷新回调（Shell 负责脏状态确认） |
| `ErrorBoundary` | `title`        | `string`                | 否   | `'这一列渲染出错了'` | 错误结果标题                     |
| `ErrorBoundary` | `children`     | `ReactNode`             | 是   | —                    | 被隔离的区域                     |
| `BootScreen`    | `status`       | `'loading' \| 'error'`  | 是   | —                    | 启动画面状态                     |
| `BootScreen`    | `message`      | `string`                | 否   | —                    | 错误详情                         |
| `BootScreen`    | `onRetry`      | `() => void`            | 否   | —                    | 重试                             |

### Provider

| 组件                   | Props                                       | 语义                           |
| ---------------------- | ------------------------------------------- | ------------------------------ |
| `ThemeBridge`          | `children: ReactNode`                       | antd 主题、中文 locale、弹层根 |
| `PanelHostProvider`    | `host: PanelHost`、`children`               | 宿主访问                       |
| `AppStateProvider`     | `initialState: AppState`、`children`        | `useReducer(appReducer)`       |
| `DispatchProvider`     | `dispatch: Dispatch<AppAction>`、`children` | 只发 action                    |
| `StateProvider`        | `state: AppState`、`children`               | 九切片 context                 |
| `DirtyProvider`        | `children`                                  | 未保存 key 集合                |
| `CommandQueueProvider` | `host: PanelHost`、`children`               | 全 App 唯一写队列              |

### Hooks

- `usePanelHost(): PanelHost`，Provider 外抛错。
- `useDispatch(): Dispatch<AppAction>`，Provider 外抛错。
- `useSession / useCatalog / usePrompts / useSkills / useMcp / useGroups / usePreview / useUi / useWrite` 返回对应切片；对应 `useXSelector(selector)` 在切片内 `useMemo`。
- `useRegisterDirty(key: string, dirty: boolean): void`，effect 登记并在卸载/变干净时清除。
- `useAnyDirty(): boolean`，无 Provider 时返回 `false`。
- `useCommandQueueContext(): CommandQueue`，页面通常用 `useCommandQueue` 包装。
- `useRootContainer(): HTMLElement | null`，供弹层/浮层取面板根。
- `usePrefersDark(): boolean`，等价于 `useColorScheme() === 'dark'`，由 `ThemeBridge` 重导出。

## State / 副作用

- `NextApp`：只读 `selectUiTab`，四分支全部返回真实页面，无占位。
- `PanelRoot`：`ReadyPanelRoot` 用 `useMemo` 从快照构造初始状态；快照变化才重建，不把状态写回。
- `Bootstrap`：用 `formatHostError` 把错误转成文案；自身无状态。
- `AppProviders`：纯组合，无状态、无 effect。
- `ThemeBridge`：`useColorScheme` 先读宿主（`body[data-ds-dark-theme]` 为深色；否则 `body` 上存在 `--dsw-alias-bg-base` 说明在宿主内，取浅色），宿主缺失时再用 `prefers-color-scheme`；`MutationObserver` 跟随宿主属性切换。`root` 用回调 ref 保存；`theme` 与 `cspNonce` 记忆化；读取页面首个 `script[nonce]` 传给 `ConfigProvider csp`；`getPopupContainer` 回到面板根；外面固定包一层 `.csmm-root`，并用 `data-theme="light|dark"` 同时驱动 antd token 与全局 CSS 变量（`color-scheme` 同步）。Tag 的 success/processing/warning/error 预设色在 `styles/index.css` 覆盖为 `--csmm-*` 语义色，避免 antd 预设色在深浅主题下对比不足。
- `PanelHostProvider` / `DispatchProvider`：纯 context，无副作用。
- `AppStateProvider`：唯一 `useReducer`；不 clone state、不在 render 期 dispatch。
- `StateProvider`：九个 context 嵌套；selector hooks 只对各自切片做 `useMemo`。
- `DirtyProvider`：`Set<string>` 本地状态；`setDirty` 稳定；`dirty = keys.size > 0`。
- `CommandQueueProvider`：`useState` 建一次队列；`host` 变化时 `setHost`，作用域变化时 `setScopeKey`；队列回调分别 dispatch `write/started`、`write/succeeded`、`bootstrap/loaded`、`write/failed` 与 `ui/errorRaised`。
- `TopBar`：读 `session` 与 `copy`，显示作用域标签、可选 app 标签与刷新。
- `ErrorBoundary`：class 组件，`getDerivedStateFromError` 保存错误，`componentDidCatch` 只记 console，`reset` 清空错误后重试子树。
- `BootScreen`：纯展示；loading 用 `role="status"`，error 用 `Result` 和重试按钮。

## 依赖

- React：`useReducer`、`useMemo`、`useState`、`useEffect`、`createContext`、`Component`。
- antd 6：`App`、`ConfigProvider`、`Button`、`Result`、`Spin`、`Tag`、`Tooltip`、`Typography`；locale `zh_CN`。
- 内部：`data/host.ts` 的 `PanelHost`；`app/state/reducer.ts` 的 `appReducer` / `createAppStateFromSnapshot`；`app/commandQueue.ts`；`theme/tokens.ts`；`shared/hooks/useColorScheme.ts`；`shared/lib/errors.ts`、`shared/lib/scope.ts`。
- 不直接调用 `fetch` 或 `src/client/rpc.ts`；传输只在 `PanelHost` 实现内。

## 用法

入口在首个快照前渲染 `PanelRoot` 的 loading 门；快照回来后 ready 分支才挂 `NextApp`：

```tsx
const host = createPanelHost()
const root = createRoot(document.getElementById('root')!)

function render(boot: PanelBootState): void {
  root.render(
    <StrictMode>
      <PanelRoot boot={boot} host={host} onRetry={() => void bootPanel()}>
        <NextApp />
      </PanelRoot>
    </StrictMode>,
  )
}

async function bootPanel(): Promise<void> {
  render({ status: 'loading' })
  try {
    render({ status: 'ready', snapshot: await host.snapshot({ kind: 'global' }) })
  } catch (error) {
    render({ status: 'error', error })
  }
}
```

生产 slot 入口 `src/client/index.tsx` 不走 `view/main.tsx`：`PanelRoot` 在组件内 `useState(() => createPanelHost())`，effect 中 `ensureStyles()` 注入 `styles/index.css`，第二个 effect 取 `host.snapshot({kind:'global'})` 并 `setBoot`；重试递增 attempt 重跑，外层容器固定 `height:100%;min-height:0;overflow:hidden`。`view/main.tsx` 仅用于 `index.html` 独立预览。

页面测试若只要状态层，可自行组合 `AppProviders`；不要在页面内再包一层 `AppProviders`，否则会出现第二条写队列。

## 禁忌

- 不在 `NextApp` / `TopBar` / `ThemeBridge` 里放业务读写；页面逻辑属于 feature。
- 不绕过 `CommandQueueProvider` 直接调 `host.dispatch`；否则串行链与迟到响应丢弃失效。
- 不在 `StateProvider` 外调用 `useSession` 等 hooks；不要用可选链吞掉 Provider 缺失。
- 不在 `ThemeBridge` 里回退 `unsafe-inline`；严格 CSP 下宿主必须提供 `script[nonce]`。
- `ErrorBoundary` 是列级隔离，不要拿它替代全局错误页或吞掉可恢复的表单错误。
- 不在 render 期写 `root` ref、dispatch 或发 RPC。

## 测试

- `tests/UI/app/NextApp.test.tsx`（1）：四个页签切换到真实页面与关键控件。
- `tests/UI/app/PanelRoot.test.tsx`（3）：loading 门、error 门与重试、ready 后挂载；覆盖 `Bootstrap` 与 `BootScreen`。
- `tests/UI/app/ErrorBoundary.test.tsx`（1）：列级错误隔离与重试恢复。
- `tests/UI/theme/ThemeBridge.test.tsx`（6）：`csmm` 前缀与弹层根、CSP nonce、中文 locale、深色按钮对比度、跟随系统主题、宿主主题优先于 OS。
- `tests/UI/app/Shell.test.tsx`（2）：顶栏刷新与作用域切换、主内容焦点、脏状态刷新确认；覆盖 `TopBar`、`AppShell` 与 Provider 组合。
- `tests/UI/app/PageTabs.test.tsx`（2）：`DirtyProvider` 的登记/清除与页签切换确认。
- `tests/UI/app/commandQueue.test.ts`（9）：串行、失败、快照刷新与作用域迟到丢弃；覆盖 `CommandQueueProvider` 的队列契约。
- `AppProviders`、`PanelHostProvider`、`AppStateProvider`、`DispatchProvider`、`StateProvider` 无独立用例，由 Shell 与四页集成测试间接覆盖；直接运行时用例合计 14 条，另加队列 9 条。

## 变更记录

- WP1.0：九切片状态、`AppStateProvider` / `DispatchProvider` / `StateProvider` 与 selector hooks。
- WP1.1：`ThemeBridge` 的 `prefixCls="csmm"`、弹层挂载、浅/深主题与中文 locale。
- WP1.2：`PanelRoot` / `Bootstrap` / `TopBar` / `ErrorBoundary` / `NextApp` 与启动门。
- WP1.3：`DirtyProvider`、`CommandQueueProvider` 与页面共享 Provider 组合。
- WP6.1 S6：`NextApp` 四页全部接真实组件；`NextApp.test.tsx` 覆盖四页签与关键控件。
- WP6.2 S7：`useRegisterDirty` 接入页签、刷新与作用域切换的确认；Shell/PageTabs 增加脏状态用例。
- WP6.3 S8：`ThemeBridge` 读取 `script[nonce]` 并传 antd `csp`，新增 CSP nonce 测试；细滚动条与稳定 gutter 在全局样式层。
- WP6.4 S9：补本篇运行时文档，登记全部 app/theme 级导出、Provider 层级与测试覆盖。
- WP7.2a S11：生产入口切到 `src/client/index.tsx`（createPanelHost + PanelRoot + NextApp、样式注入、启动门与重试）；`TopBar` 移除 DEV“对比旧版”链接；build guard 拒绝旧 UI 输入。
