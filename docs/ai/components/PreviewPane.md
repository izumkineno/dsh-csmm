# PreviewPane（上下文预览，WP5.2）

## 路径与导出

- `src/UI/features/preview/PreviewPanel.tsx`：`PreviewPanel`、`PreviewPanelProps`。
- `src/UI/features/preview/selectors.ts`：`selectPreviewModel`、`buildEffectiveText`、`previewWinningLayer`、`previewCoveredLayers`、`previewChain`，以及 `PreviewModel` / `PreviewRow` / `PreviewGroupView` / `PreviewBreakdown` 等类型。
- `src/UI/features/preview/tokenEstimate.ts`：`CONTEXT_BUDGET`、`tokenEstimate`、`formatWindow`、`budgetLevel`、`budgetPercentText`、`BudgetLevel`。
- `src/UI/app/PreviewDrawer.tsx`：`PreviewDrawer`，只组合 `PanelDrawer`，标题默认“上下文预览”。

## 职责

- 展示当前预览对象的 token 预算：总量、上限、百分比、六段构成（运行上下文 / 提示词段 / 技能 / MCP / 工具 / 自定义）。
- 展示生效摘要：预览对象、作用域、是否生效、是否继承、条目计数、实际生效组、被覆盖层。
- 展示明细：上下文、提示词段、技能、MCP、工具、自定义提示词；正文超长折叠展开。
- 复制生效文本：只含运行上下文、配置集段、启用技能正文、启用 MCP instructions 与自定义提示词，不含工具定义。
- 生效摘要常驻说明“配置集是总闸”：没有生效配置集时本层提示词、技能、MCP 与工具都不注入，运行上下文与 dsh-csmm 工具仍保留。
- 空态：当前作用域没有生效配置集，并提供“去配置集启用”返回配置集列表；选中组草稿时按草稿预览并标记“未生效草稿”。
- 加载/错误：由 `GroupsPage` 传入 bootstrap 状态；加载显示“正在读取预览数据”，错误显示“预览数据读取失败”并提供重试，二者优先于空态。
- WP5.2 只做预览；配置集编辑、保存、激活仍由 `GroupsPage` / `GroupEditor` 负责。

## Props

| 组件            | Prop               | 类型                     | 说明                                                       |
| --------------- | ------------------ | ------------------------ | ---------------------------------------------------------- |
| `PreviewPanel`  | `model`            | `PreviewModel`           | 由 `selectPreviewModel` 生成，包含预算、摘要、明细与空态。 |
|                 | `copying`          | `boolean?`               | 复制进行中，传给按钮 loading。                             |
|                 | `onCopy`           | `() => void`             | 触发复制；实际读取技能正文与剪贴板写入由页面负责。         |
|                 | `loading`          | `boolean?`               | 加载中；优先于空态。                                       |
|                 | `error`            | `unknown?`               | 读取失败；非空时渲染 ErrorState 与重试。                   |
|                 | `onRetry`          | `() => void?`            | 错误态重试，由 GroupsPage 调用 reloadBootstrap。           |
|                 | `onOpenGroups`     | `() => void?`            | 空态“去配置集启用”；GroupsPage 传入关闭预览抽屉。          |
| `PreviewDrawer` | `open` / `onClose` | `boolean` / `() => void` | 抽屉开关。                                                 |
|                 | `size`             | `number \| string?`      | 宽屏 640、窄宽 420，由 `GroupsPage` 传入。                 |
|                 | `title`            | `ReactNode?`             | 默认“上下文预览”。                                         |

## State 与副作用

- `PreviewPanel` 无状态、无副作用；所有数字来自 `model`。
- `GroupsPage` 持有 `previewOpen` / `previewCopying`；`previewModel` 用 `useMemo` 计算，优先使用当前选中组的草稿 `groupsState.drafts[id] ?? group.items`。
- 复制时页面按启用、未缺失的技能名调用 `host.getSkillTexts(names, scope)`；任一正文缺失、`buildEffectiveText` 返回 `null` 或文本为空时中止并 toast。
- 预览数据的 loading/error 来自 `GroupsPage` 的 bootstrap 状态；错误重试调用 `reloadBootstrap`，不另建请求。
- 预览与复制都不写 store，不改变生效组；只有复制成功/失败给 toast。
- 抽屉打开时由 `PanelDrawer` 锁定背景滚动；关闭后焦点回到触发按钮（由 `PanelDrawer` 负责）。

## 依赖

- antd 6：`Button`、`Card`、`Collapse`、`Descriptions`、`Empty`、`Progress`、`Space`、`Tag`、`Typography`。
- 共享层：`PanelDrawer`、`ErrorState`、`LoadingState`、`useCopy`、`useToast`、`scopeLabel`、`isSameScope`、`scopeKey`。
- 状态：`useSession`、`useCatalog`、`useGroups`（页面侧）、`PanelHost.getSkillTexts`。
- 宿主数据：`catalog.sections` / `skills` / `servers` / `customs` / `groups`，`session.livePrompts`、`activeGroup`、`workspaces`、`contextWindow`。

## 用法

```tsx
const model = selectPreviewModel(session, catalog, selectedGroup
  ? { group: selectedGroup, items: drafts[selectedGroup.id] ?? selectedGroup.items }
  : undefined)

<PreviewDrawer open={previewOpen} onClose={() => setPreviewOpen(false)} size={narrow ? 420 : 640}>
  <PreviewPanel
    model={model}
    copying={previewCopying}
    loading={bootstrapStatus === 'loading'}
    error={bootstrapError}
    onRetry={() => void reloadBootstrap()}
    onOpenGroups={() => setPreviewOpen(false)}
    onCopy={() => void copyPreview()}
  />
</PreviewDrawer>
```

- 宽屏与窄宽共用同一个 Drawer；窄宽不自动选中配置集，因此未选中时预览实际生效组。
- 需要新数字时先改 `selectors.ts` / `tokenEstimate.ts`，再补单测；不要在组件里另算一套。

## 禁忌

- 不把工具定义写进“复制生效内容”：工具由 DSH 注入，复制文本只覆盖提示词侧。
- 不在技能正文缺失时复制半份内容；不要用占位文本替代。
- 不把停用技能/MCP 计入预算或复制文本；停用项显示 0 与“已停用”。
- 不把“显式不使用配置集”展示成继承：`activeGroup[key] === ''` 时预览为空，且“被覆盖层”为空。
- 不在渲染期写 ref/state，不引入第二套 token 估算或第二套预算口径。
- 不因为预览而改生效组、不触发 `group.activate`。

## 测试

- `tests/UI/features/preview/tokenEstimate.test.ts`（4）：CJK/英文/标点、K/M 格式、70/90 阈值、<1% 文案。
- `tests/UI/features/preview/selectors.test.ts`（6）：六段预算与计数、继承与覆盖层、草稿 override、显式不使用、复制文本与技能正文缺失。
- `tests/UI/features/groups/GroupsPage.test.tsx` 中 6 条预览用例：打开抽屉与摘要、草稿预览、技能正文缺失中止、复制成功、剪贴板失败、空态。
- `tests/UI/features/preview/PreviewPanel.test.tsx`（3）：加载、错误重试、空态；补齐 S6 预览三态。
- 合计 19 条；真实 1440 / 320 截图见 `.omd/baseline/next-wp52-1440-preview.png`、`next-wp52-320-preview.png`。

## 变更记录

- 2026-12-03：WP5.2 首次落地；预算/摘要/明细/复制/空态/宽窄抽屉；补 tokenEstimate、selectors 与页面用例 15 条。
- 2026-12-04：WP6.1 S6 补 loading/error/onRetry 三态，GroupsPage 接 bootstrap 状态；新增 PreviewPanel 3 条，预览合计 18 条。
