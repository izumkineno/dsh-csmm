# SkillPane（技能页）

## 路径与导出

- 页面：`src/UI-next/features/skills/SkillsPage.tsx`，具名导出 `SkillsPage` 与 `DSH_POLICY_NOTE`，无 props。
- 列表行：`src/UI-next/features/skills/SkillList.tsx`，具名导出 `SkillRow`、类型 `SkillRowProps`。
- 详情：`src/UI-next/features/skills/SkillDetail.tsx`，具名导出 `SkillDetail`、`skillTitle` 与类型 `SkillDetailProps`。
- 策略确认：`src/UI-next/features/skills/SkillPolicyModal.tsx`，具名导出 `SkillPolicyModal`、类型 `SkillPolicyModalProps`。
- 纯函数：`selectors.ts`（可见性/筛选/分组/详情/计数/策略动作/配置集归属）、`sourceLabels.ts`（来源标签、锁定文案、策略状态）、`commands.ts`（`skill.policy/toggle/delete` 的 `CommandInput`）。
- 页面状态：`src/UI-next/features/skills/state.ts` 的 `SkillsState`、`SkillSelection`、`SkillTextEntry`、`DshDocState`；action 在 `src/UI-next/app/state/types.ts`，reducer 分支在 `src/UI-next/app/state/reducer.ts`。

## 职责

把插件技能与 DSH 技能目录接进新 UI：左侧按“本插件技能 + 每个 DSH 来源”分组，支持搜索、状态筛选、DSH 来源筛选、计数与折叠；右侧展示插件技能元数据与正文，或 DSH 技能的来源/根优先级/作用域策略/路径/调用策略/说明与 SKILL.md；DSH 策略经确认弹窗写入当前作用域，保存后刷新目录并提示宿主重注册。

WP4.1 只覆盖列表、详情、正文加载缓存与策略（K1–K3、K6）。插件技能编辑/导入与 DSH 源文件编辑/备份分别在 WP4.2/WP4.3 接入，本页暂不渲染这些入口。

## Props

`SkillsPage` 无 props，从 Provider 读取 host、dispatch、作用域与 catalog。

| 组件               | 名称               | 类型                                | 必填      | 语义                       |
| ------------------ | ------------------ | ----------------------------------- | --------- | -------------------------- | ---------------------- | ---------------------------------- |
| `SkillRow`         | row                | SkillRow                            | 是        | 已筛选并带标签的列表行     |
| `SkillRow`         | selected           | boolean                             | 是        | 当前选中态                 |
| `SkillRow`         | onSelect           | (selection: SkillSelection) => void | 是        | 选中插件或 DSH 条目        |
| `SkillDetail`      | selection          | SkillSelection                      | 是        | `{kind:'plugin'            | 'dsh', name}`          |
| `SkillDetail`      | plugin / dsh       | SkillSummary                        | DshSkill  | null                       | 是                     | 当前目录记录；缺失时显示不存在空态 |
| `SkillDetail`      | pluginText         | SkillTextEntry                      | null      | 是                         | 插件正文缓存条目       |
| `SkillDetail`      | doc                | DshDocState                         | 是        | DSH 详情正文缓存状态       |
| `SkillDetail`      | shadows            | {name, source}[]                    | undefined | 是                         | 宿主生成的停用影子     |
| `SkillDetail`      | catalogStatus      | idle/loading/ready/error            | 是        | 影子诊断的目录可信度       |
| `SkillDetail`      | groups             | string[]                            | 是        | 包含该插件技能的配置集名称 |
| `SkillDetail`      | scopeKind          | global                              | workspace | 是                         | 标签与策略文案的作用域 |
| `SkillDetail`      | shadowed           | boolean                             | 是        | 是否被生效插件技能遮蔽     |
| `SkillDetail`      | policyActions      | DshPolicyAction[]                   | 是        | 当前作用域可执行的策略动作 |
| `SkillDetail`      | onRetryText/Doc    | () => void                          | 是        | 正文读取失败重试           |
| `SkillDetail`      | onConfigure        | () => void                          | 是        | 跳到配置集并定位该技能     |
| `SkillDetail`      | onCopyPath         | (path: string) => void              | 是        | 复制 DSH 技能路径          |
| `SkillDetail`      | onPolicy           | (action: DshPolicyAction) => void   | 是        | 打开策略确认               |
| `SkillPolicyModal` | skill              | DshSkill                            | 是        | 要写入策略的 DSH 技能      |
| `SkillPolicyModal` | action             | DshPolicyAction                     | 是        | 启用/停用/继承/恢复默认    |
| `SkillPolicyModal` | scopeKind          | global                              | workspace | 是                         | 写入作用域说明         |
| `SkillPolicyModal` | pending / error    | boolean / string                    | null      | 是                         | 保存中与失败原因       |
| `SkillPolicyModal` | onCancel/onConfirm | () => void                          | 是        | 取消与确认写入             |

## State / 副作用

- 业务状态进 `AppState.skills`：`selected`、`query`、`filter`、`dshSourceFilter`、`texts`、`dshDoc`；DSH 目录状态进 `AppState.catalog.dshCatalog`。列表折叠键、策略弹窗对象与 pending/error 是页面局部状态。
- 进入页面与作用域变化时调用 `host.listDshSkills(scope)`：先发 `skills/dshLoading`，成功写 `catalog.dshSkills` 与 `dshCatalog`，失败写 `skills/dshFailed` 并显示“DSH 技能目录读取失败”与重试；插件技能仍可用。
- 选中插件技能时按 `texts[name]` 按需读取：未加载才调用 `host.getSkillTexts([name], scope)`；成功后缓存正文，失败保留错误并显示重试，不把失败渲染成空正文。选中 DSH 技能时按 `dshDoc.name` 调用 `host.getDshSkill(name, scope)`，同样缓存并按需重试。
- `loadEpoch` 在作用域变化时递增；所有异步响应回来都先比对 epoch，过期响应直接丢弃，避免旧作用域正文/目录写进新作用域。
- 写操作只走 `useCommandQueue().run([skillPolicyCommand(...)])`：成功后关闭弹窗、提示 `DSH_POLICY_NOTE` 并重新读取 DSH 目录；失败保留弹窗与错误，不显示成功。工作区策略必须带 `workspace.path` 作为 `cwd`，缺失时提示“工作区路径不可用，无法保存技能策略”。
- 宽屏右侧内联详情；宽度小于 768 时改用 `PanelDrawer`，关闭后焦点回到列表行；策略弹窗关闭后焦点回到触发按钮。
- “在配置集中编辑”发 `groups/focusItem` 与 `ui/tabChanged 'manage'`，由配置集页读取定位目标。
- 作用域切换由 `appReducer` 的 `resetPageState` 重置整个 `skills` 切片，选中项、正文缓存与 DSH 详情不会跨作用域残留。

## 依赖

- antd 6：`Alert`、`Button`、`Descriptions`、`Modal`、`Select`、`Space`、`Tag`、`Typography`。
- 共享：`ResourceListShell`、`EntityRow`、`StatusTag`、`DetailHeader`、`PanelDrawer`、`EmptyState`、`LoadingState`、`ErrorState`、`IconButton`、`MarkdownView`、`useCommandQueue`、`useCopy`、`useToast`。
- 传输：`src/UI-next/data/host.ts` 的 `PanelHost.load/snapshot/listDshSkills/getSkillTexts/getDshSkill/send`；不直接 `fetch`。
- 类型：`src/shared/types.ts` 的 `SkillSummary`、`DshSkill`、`DshSkillDetail`、`SkillCatalogResult`、`GroupRecord`、`CommandInput`。

## 用法

```tsx
<AppProviders host={host}>
  <SkillsPage />
</AppProviders>
```

纯函数可独立使用：

```ts
const pluginRows = selectPluginSkillRows(skills, dshSkills, filter, query)
const effective = selectEffectiveSkillNames(activeGroup, groups, scope, workspaces)
const dshRows = selectDshSkillRows(dshSkills, skills, scope, filter, source, query, effective)
const groups = selectSkillGroups(pluginRows, dshSkills, dshRows)
const actions = selectDshPolicyActions(dshSkill, scope)
```

## 禁忌

- 不在页面里手写命令对象；`expectedRevision` 只由传输层注入。
- 不把 DSH 技能当作插件技能编辑；三种来源的只读边界不能混。
- 不把正文读取失败当成空正文；失败必须显示错误与重试。
- 不绕过 `loadEpoch` 直接写异步结果，否则作用域切换后会出现旧目录/旧正文。
- 不在 render 期发 RPC 或写 ref；异步只放 effect 与事件处理器。
- 策略写入只以确认弹窗为入口；关闭弹窗不会写入，也不保留“未保存策略草稿”。
- 停用 DSH 技能依赖宿主同名影子；提示文案不得承诺“绝对不可调用”。

## 测试

- `tests/UI-next/features/skills/selectors.test.ts`（5）：插件/DSH 筛选与标签、来源分组与计数、策略动作与状态、生效技能/配置集归属、同名插件与 DSH 选择区分。
- `tests/UI-next/features/skills/commands.test.ts`（2）：策略命令的 `cwd` 条件、启停/删除命令。
- `tests/UI-next/features/skills/SkillsPage.test.tsx`（6）：列表/详情/正文加载与配置集、策略保存后刷新、策略失败保留弹窗、作用域切换丢弃迟到正文、正文失败重试、窄宽 Drawer 与 Escape 焦点归还。
- `tests/UI-next/app/state/reducer.test.ts`（新增 1 条）：作用域切换清空技能选中与 DSH 详情缓存。
- 技能页相关合计 14 条；全套见 `npm run test:next`。

## 变更记录

- 2026-12-02 WP4.1 新建页面与组件：列表、详情、正文按需加载、DSH 目录加载、策略确认与作用域重置保护；R-A3 实测 200/500 条插件技能 935.8/1206.3 ms，暂不引入虚拟化。
- 与旧 UI 的差异：DSH 列表改为“本插件技能 + 按来源的扁平分组”（`DSH · 来源`），不再嵌套一层；窄宽详情统一进 `PanelDrawer`；策略不再维护草稿表，确认前不写任何状态。插件编辑/删除/复制与 DSH 源编辑/备份按计划留在 WP4.2/WP4.3。
