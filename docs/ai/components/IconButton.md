# IconButton

## 路径与导出

`src/UI/shared/ui/IconButton.tsx` · `IconButton`（具名）· `IconButtonProps`

## 职责

图标按钮的唯一入口：把可访问名称与 Tooltip 绑定，避免出现只有图标、没有文本名称的按钮。

## Props

| 名称    | 类型                                                                 | 必填 | 默认   | 说明                                       |
| ------- | -------------------------------------------------------------------- | ---- | ------ | ------------------------------------------ |
| `label` | `string`                                                             | 是   | —      | 同时作为 `aria-label` 与 Tooltip 文案      |
| `icon`  | `ReactNode`                                                          | 是   | —      | 图标节点                                   |
| `hint`  | `ReactNode`                                                          | 否   | —      | Tooltip 第二行补充说明；首行始终是 `label` |
| `type`  | `ButtonProps['type']`                                                | 否   | `text` | 按钮类型                                   |
| 其余    | `Omit<ButtonProps, 'aria-label' \| 'children' \| 'icon' \| 'title'>` | 否   | —      | 透传给 antd Button                         |

## State / 副作用

无。

## 依赖

antd `Button`、`Tooltip`。

## 用法

```tsx
<IconButton label="删除服务器" icon={<DeleteOutlined />} danger onClick={remove} />
```

## 禁忌

不要传只有图标的 `children` 或自己另写 `aria-label`；不要用它承载需要可见文字的主动作。

## 测试

`tests/UI/shared/ui/primitives.test.tsx`：按钮可通过 `label` 被辅助技术找到。

## 变更记录

- WP1.3：初始共享原语。
- 2026-12-06：新增 `hint`（与 `label` 合成单层两行 Tooltip），并把 `title` 从透传 props 中移除，避免 antd Tooltip 与浏览器原生 title 同时出现。
