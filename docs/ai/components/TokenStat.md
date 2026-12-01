# TokenStat

## 路径与导出

`src/UI-next/shared/ui/TokenStat.tsx` · `TokenStat`（具名）

## 职责

统一 token 数量的数字格式与单位排版。

## Props

| 名称        | 类型        | 必填 | 默认    | 说明      |
| ----------- | ----------- | ---- | ------- | --------- |
| `tokens`    | `number`    | 是   | —       | token 数  |
| `label`     | `ReactNode` | 否   | `'tok'` | 单位/说明 |
| `className` | `string`    | 否   | —       | 追加类名  |

## State / 副作用

无。

## 依赖

antd `Typography`；`formatNumber`。

## 用法

```tsx
<TokenStat tokens={1234} />
```

## 禁忌

不要在这里做预算判断或颜色阈值；只负责展示。

## 测试

`tests/UI-next/shared/ui/primitives.test.tsx`：千分位与单位。

## 变更记录

- WP1.3：初始共享原语。
