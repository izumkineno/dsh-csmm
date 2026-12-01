# LoadingState

## 路径与导出

`src/UI-next/shared/ui/LoadingState.tsx` · `LoadingState`（具名）

## 职责

统一加载骨架与 `role="status"` 语义，让屏幕阅读器知道正在加载。

## Props

| 名称        | 类型      | 必填 | 默认         | 说明             |
| ----------- | --------- | ---- | ------------ | ---------------- |
| `rows`      | `number`  | 否   | `4`          | 骨架段落行数     |
| `title`     | `boolean` | 否   | `true`       | 是否显示标题骨架 |
| `label`     | `string`  | 否   | `'正在加载'` | 状态的可访问名称 |
| `className` | `string`  | 否   | —            | 追加类名         |

## State / 副作用

无。

## 依赖

antd `Skeleton`。

## 用法

```tsx
<LoadingState label="正在加载服务器" rows={3} />
```

## 禁忌

不要用旋转图标代替可访问状态；不要在加载态里同时渲染错误。

## 测试

`tests/UI-next/shared/ui/primitives.test.tsx`：`role="status"` 与名称。

## 变更记录

- WP1.3：初始共享原语。
