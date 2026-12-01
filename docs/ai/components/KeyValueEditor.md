# KeyValueEditor

## 路径与导出

`src/UI-next/shared/ui/KeyValueEditor.tsx` · `KeyValueEditor`（具名）· `KeyValuePair`

## 职责

受控的键值行编辑：增删行、重复键前端提示；提交前由调用方转成 record。

## Props

| 名称               | 类型                             | 必填 | 默认         | 说明         |
| ------------------ | -------------------------------- | ---- | ------------ | ------------ |
| `value`            | `KeyValuePair[]`                 | 是   | —            | 当前行       |
| `onChange`         | `(next: KeyValuePair[]) => void` | 是   | —            | 受控更新     |
| `keyPlaceholder`   | `string`                         | 否   | `'键'`       | 键占位       |
| `valuePlaceholder` | `string`                         | 否   | `'值'`       | 值占位       |
| `addText`          | `string`                         | 否   | `'添加一行'` | 添加按钮文案 |
| `disabled`         | `boolean`                        | 否   | `false`      | 只读         |
| `className`        | `string`                         | 否   | —            | 追加类名     |

## State / 副作用

无内部状态；重复键集合每次渲染由 `key.trim()` 计算。

## 依赖

antd `Input`/`Button`/`Typography`；`@ant-design/icons`；`IconButton`。

## 用法

```tsx
<KeyValueEditor value={pairs} onChange={setPairs} />
```

## 禁忌

不要在这里写 RPC 或把重复键自动合并；不要用非受控 DOM 值绕过 `onChange`。

## 测试

`tests/UI-next/shared/ui/KeyValueEditor.test.tsx`：重复键、添加、删除。
`tests/UI-next/shared/ui/a11y.test.tsx`：添加按钮可访问名为“添加一行”；键/值输入与删除按钮按 DOM 顺序可 Tab。

## 变更记录

- WP1.3：初始共享原语。
- G2（2026-12-01）：添加按钮显式 `aria-label={addText}`，修复图标 aria-label 污染可访问名。
