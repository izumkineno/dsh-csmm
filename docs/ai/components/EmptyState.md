# EmptyState

## 路径与导出

`src/UI-next/shared/ui/EmptyState.tsx` · `EmptyState`（具名）

## 职责

列表/详情的统一空态，包含标题、说明与可选主动作。

## Props

| 名称          | 类型        | 必填 | 默认         | 说明     |
| ------------- | ----------- | ---- | ------------ | -------- |
| `title`       | `ReactNode` | 否   | `'暂无数据'` | 空态标题 |
| `description` | `ReactNode` | 否   | —            | 补充说明 |
| `action`      | `ReactNode` | 否   | —            | 主动作   |
| `className`   | `string`    | 否   | —            | 追加类名 |

## State / 副作用

无。

## 依赖

antd `Empty`。

## 用法

```tsx
<EmptyState title="暂无服务器" description="先添加一台" action={<Button>添加</Button>} />
```

## 禁忌

不要在空态里放业务分支逻辑；空态与错误态不要混用。

## 测试

`tests/UI-next/shared/ui/primitives.test.tsx`：标题、说明与动作渲染。

## 变更记录

- WP1.3：初始共享原语。
