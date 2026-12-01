# ErrorState

## 路径与导出

`src/UI-next/shared/ui/ErrorState.tsx` · `ErrorState`（具名）

## 职责

统一错误展示：宿主错误码到可执行文案、重试、复制诊断信息。

## Props

| 名称        | 类型         | 必填 | 默认         | 说明                                          |
| ----------- | ------------ | ---- | ------------ | --------------------------------------------- |
| `error`     | `unknown`    | 是   | —            | 宿主错误或任意异常，经 `formatHostError` 归一 |
| `title`     | `ReactNode`  | 否   | `'加载失败'` | 错误标题                                      |
| `onRetry`   | `() => void` | 否   | —            | 重试回调；不传则不显示重试                    |
| `className` | `string`     | 否   | —            | 追加类名                                      |

## State / 副作用

本地 `copied` 布尔；点击复制调用 `useCopy`，不修改全局状态。

## 依赖

antd `Result`/`Button`/`Space`；`useCopy`；`formatHostError`。

## 用法

```tsx
<ErrorState error={error} onRetry={() => void refresh()} />
```

## 禁忌

不要吞掉错误码；不要把可重试错误渲染成空态；复制按钮不得把错误上报当成成功。

## 测试

`tests/UI-next/shared/ui/primitives.test.tsx`：错误码、重试与复制入口；`tests/UI-next/shared/lib/errors.test.ts` 覆盖文案。

## 变更记录

- WP1.3：初始共享原语。
