# EntityRow

## 路径与导出

`src/UI/shared/ui/EntityRow.tsx` · `EntityRow`（具名）

## 职责

资源列表的通用行：主区域负责选中，操作区独立，避免按钮嵌套按钮。描述固定最多两行，长文案不把列表行撑成多行墙。

## Props

| 名称          | 类型         | 必填 | 默认    | 说明                                           |
| ------------- | ------------ | ---- | ------- | ---------------------------------------------- |
| `title`       | `ReactNode`  | 是   | —       | 主标题                                         |
| `description` | `ReactNode`  | 否   | —       | 描述                                           |
| `meta`        | `ReactNode`  | 否   | —       | 元信息                                         |
| `status`      | `ReactNode`  | 否   | —       | 标题旁状态                                     |
| `actions`     | `ReactNode`  | 否   | —       | 行尾操作                                       |
| `selected`    | `boolean`    | 否   | `false` | 选中态，写 `data-selected`                     |
| `onSelect`    | `() => void` | 否   | —       | 传入时主区域为 `button`，并设置 `aria-pressed` |
| `className`   | `string`     | 否   | —       | 追加类名                                       |

## State / 副作用

无。

## 依赖

无 antd 依赖；纯语义结构 + 共享 CSS。

## 用法

```tsx
<EntityRow
  title="服务器 A"
  selected={selected}
  onSelect={select}
  actions={<IconButton label="删除" icon={<DeleteOutlined />} />}
/>
```

## 禁忌

不要把 `actions` 塞进主按钮；不要让行同时承担导航与选中两套语义。

## 测试

`tests/UI/shared/ui/primitives.test.tsx`：主按钮 `aria-pressed`、点击选中、操作区独立。

## 视觉约束

- `.csmm-entity-row-description` 使用两行 `line-clamp`，超出省略；需要完整描述时在详情区展示。
- 行尾 Checkbox 热区至少 32×32（`padding: 8px; margin: -8px`），不扩大视觉尺寸。
- 行内边距固定 4px/6px；外层 `Listy` item 的默认 12px/16px 已在 `ResourceListShell` 清零，避免双倍留白。

## 变更记录

- WP1.3：初始共享原语。
- S12.1 UX 加固：描述两行截断；扩大行尾 Checkbox 热区；行内边距收紧到 4px 6px，提升左侧列表密度。
