# PreviewDrawer

## 路径与导出

- 文件：`src/UI-next/app/PreviewDrawer.tsx`
- 导出：具名 `PreviewDrawer`、类型 `PreviewDrawerProps`

## 职责

窄宽布局下的预览抽屉。只组合 `PanelDrawer`，把预览内容放进统一抽屉；不计算 token，也不读预览数据。

## Props

| 名称     | 类型             | 必填 | 默认         | 语义     |
| -------- | ---------------- | ---- | ------------ | -------- |
| open     | boolean          | 是   | —            | 是否打开 |
| onClose  | () => void       | 是   | —            | 关闭回调 |
| children | ReactNode        | 是   | —            | 预览内容 |
| title    | ReactNode        | 否   | '上下文预览' | 抽屉标题 |
| size     | number \| string | 否   | 360          | 抽屉宽度 |

## State / 副作用

无本地状态、无异步、无订阅；滚动锁与焦点由 `PanelDrawer`/antd Drawer 负责。

## 依赖

- `PanelDrawer`
- 调用方必须在 `ThemeBridge` 内渲染

## 用法

```tsx
<PreviewDrawer open={open} onClose={() => setOpen(false)}>
  <PreviewPanel />
</PreviewDrawer>
```

## 禁忌

- 不在这里请求快照、计算 token 或发送命令。
- 不复制 `PanelDrawer` 的容器、焦点或滚动逻辑。

## 测试

`tests/UI-next/app/PreviewDrawer.test.tsx`

覆盖：默认标题、组合 `PanelDrawer` 后的内容可见与关闭回调。

## 变更记录

- WP1.3：新增，组合 `PanelDrawer`。
