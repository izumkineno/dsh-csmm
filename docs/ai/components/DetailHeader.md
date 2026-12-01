# DetailHeader

## 路径与导出

`src/UI-next/shared/ui/DetailHeader.tsx` · `DetailHeader`（具名）

## 职责

详情区统一头部：标题、状态、次要信息与右对齐操作。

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

## 测试

`tests/UI-next/shared/ui/primitives.test.tsx`：标题、次要信息与操作回调。

## 变更记录

- WP1.3：初始共享原语。
