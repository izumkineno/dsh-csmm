# StatusTag

## 路径与导出

`src/UI/shared/ui/StatusTag.tsx` · `StatusTag`（具名）· `StatusTone`

## 职责

统一状态标签的语义色，不把“成功/失败”写死成业务枚举。

## Props

| 名称        | 类型                                                             | 必填 | 默认      | 说明     |
| ----------- | ---------------------------------------------------------------- | ---- | --------- | -------- |
| `tone`      | `'success' \| 'processing' \| 'warning' \| 'error' \| 'default'` | 否   | `default` | 语义色   |
| `children`  | `ReactNode`                                                      | 是   | —         | 状态文字 |
| `className` | `string`                                                         | 否   | —         | 追加类名 |

## State / 副作用

无。

## 依赖

antd `Tag`。全局样式（`src/UI/styles/index.css`）把 antd 的 success/processing/warning/error 预设色覆盖为 `--csmm-*` 语义色，深浅主题使用同一映射。

## 用法

```tsx
<StatusTag tone="success">已连接</StatusTag>
```

## 禁忌

不要用颜色表达没有文字说明的唯一状态；不要在标签里塞按钮或链接。

## 测试

`tests/UI/shared/ui/primitives.test.tsx`：状态文字与命名空间类名。

## 变更记录

- WP1.3：初始共享原语。
- 2026-12-06：语义色改由 `--csmm-*` 驱动，修复 antd 预设色在浅/深主题下对比不足。
