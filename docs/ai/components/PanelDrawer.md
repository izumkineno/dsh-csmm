# PanelDrawer

## 路径与导出

- 文件：`src/UI-next/shared/ui/PanelDrawer.tsx`
- 导出：具名 `PanelDrawer`、类型 `PanelDrawerProps`

## 职责

面板内统一的抽屉原语。只负责把 antd Drawer 挂到 `.csmm-root`，并在打开期间锁住面板根容器的滚动；不包含任何页面业务。

## Props

| 名称      | 类型                     | 必填 | 默认    | 语义                               |
| --------- | ------------------------ | ---- | ------- | ---------------------------------- |
| open      | boolean                  | 是   | —       | 是否打开                           |
| title     | ReactNode                | 是   | —       | 抽屉标题                           |
| onClose   | () => void               | 是   | —       | 关闭回调（遮罩、关闭按钮、Escape） |
| children  | ReactNode                | 是   | —       | 抽屉内容                           |
| size      | DrawerProps['size']      | 否   | 360     | antd 6 Drawer 宽度；数字按像素     |
| placement | DrawerProps['placement'] | 否   | 'right' | 停靠方向                           |
| className | string                   | 否   | —       | 追加到抽屉根节点的类名             |
| extra     | ReactNode                | 否   | —       | 标题栏右侧附加内容                 |

## State / 副作用

- 从 `RootContainerContext` 读取 `.csmm-root`，作为 `getContainer`，保证弹层留在面板内。
- `useEffect` 在 `open && root` 时把 `root.style.overflow` 设为 `hidden`，关闭或卸载时恢复原值。antd 只锁 body，面板的滚动边界是 `.csmm-root`，所以这里补根容器锁。
- 焦点陷阱、Escape、关闭后焦点归还由 antd Drawer 负责。

## 依赖

- antd 6：`Drawer`
- 共享：`useRootContainer`（`src/UI-next/theme/ThemeBridge.tsx`）

## 用法

```tsx
<ThemeBridge>
  <PanelDrawer open={open} title="服务器详情" onClose={() => setOpen(false)}>
    <ServerDetail />
  </PanelDrawer>
</ThemeBridge>
```

必须在 `ThemeBridge` 内使用；不要传自定义 `getContainer`。

## 禁忌

- 不放页面数据加载、命令发送、表单状态等业务逻辑。
- 不自行实现焦点陷阱、Escape 处理或 body 滚动锁。
- 不要用多个 PanelDrawer 叠在同一根容器上依赖同一个 overflow 恢复值；需要叠加时先扩展引用计数。

## 测试

`tests/UI-next/shared/ui/PanelDrawer.test.tsx`

覆盖：打开后焦点进入抽屉根节点、Escape 关闭、`.csmm-root` 的 overflow 在打开/关闭间恢复。

## 变更记录

- WP1.3：新增 `PanelDrawer`；`width` 改为 antd 6 的 `size`；补根容器滚动锁。
