# DetailHeader

## 路径与导出

`src/UI/shared/ui/DetailHeader.tsx` · `DetailHeader`（具名）

## 职责

详情区统一头部：标题（h3）、状态、次要信息与右对齐操作。头部可换行；窄容器（≤560px）时操作区独占一行，标题与状态仍保持可读。

## Props

| 名称        | 类型        | 必填 | 默认 | 说明          |
| ----------- | ----------- | ---- | ---- | ------------- |
| `title`     | `ReactNode` | 是   | —    | 详情标题      |
| `status`    | `ReactNode` | 否   | —    | 状态标签/徽标 |
| `meta`      | `ReactNode` | 否   | —    | 次要信息      |
| `actions`   | `ReactNode` | 否   | —    | 右对齐操作区  |
| `className` | `string`    | 否   | —    | 追加类名      |

## State / 副作用

无。

## 依赖

antd `Typography`、`Space`。

## 用法

```tsx
<DetailHeader
  title="服务器 A"
  status={<StatusTag>已连接</StatusTag>}
  actions={<Button>编辑</Button>}
/>
```

## 禁忌

不要把页面级导航或主滚动容器放进头部；操作区不要嵌套交互元素。

不要在详情正文再渲染同名标题：抽屉标题与 `DetailHeader` 只保留一处同名标题，避免读屏重复。

## 窄宽行为

- `.csmm-detail-header` 为 `flex-wrap: wrap`；`-main` 至少 220px，`-actions` 可收缩并换行。
- 容器宽度 ≤560px 时 `-actions` 占满整行，操作按钮不被压成竖排。
- 标题使用 `overflow-wrap: anywhere`，长服务器名/路径不会撑破头部。

## 测试

`tests/UI-next/shared/ui/primitives.test.tsx`：标题、次要信息与操作回调。

## 变更记录

- WP1.3：初始共享原语。
- S12.1 UX 加固：标题层级改 h3；头部可换行；窄容器操作区独占一行，修复 420px 抽屉标题逐字竖排。
