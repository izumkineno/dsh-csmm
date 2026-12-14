# GroupsPage（配置集页）

## 路径与导出

- 页面：`src/UI/features/groups/GroupsPage.tsx`，具名导出 `GroupsPage`，无 props。
- 列表行：`src/UI/features/groups/GroupList.tsx`，具名导出 `GroupRow`、类型 `GroupListRow`、`GroupRowProps`。
- 编辑器：`src/UI/features/groups/GroupEditor.tsx`，具名导出 `GroupEditor`、类型 `GroupEditorProps`。
- 存储锁诊断：`src/UI/features/groups/StoreLocksModal.tsx`，具名导出 `StoreLocksModal`、类型 `StoreLocksModalProps`。
- 纯函数：`selectors.ts`（资源合并/计数/筛选/状态/策略草稿/配置集归属）、`commands.ts`（`group.save/activate/delete/inherit/none`、`skill.policy`）。
- 页面状态：`src/UI/features/groups/state.ts` 的 `GroupsState`；action 在 `src/UI/app/state/types.ts`，reducer 分支在 `src/UI/app/state/reducer.ts`。

## 职责

把配置集（组）的列表、编辑器与诊断接进新 UI：左侧列出配置集与生效状态，顶部可切换当前作用域的生效配置集；右侧编辑名称与四类成员（提示词段、工具、MCP 服务、插件技能），并单独维护 DSH 技能策略草稿。保存时按“配置集 → 技能策略 → 设为生效”的顺序提交，任一步失败都不推进后续步骤。空组、无工具、继承只读都在编辑器内显式提示；存储锁诊断从工具栏打开。

「技能」lane 与「全部」lane 一样展示下方的 DSH 作用域技能策略段，避免只看到插件技能为 0 的空态；DSH 技能仍不参与组勾选。

WP5.1 只覆盖组 CRUD、四类选择、全选/清空/搜索、保存/放弃、活跃组切换、继承只读、空组语义与 store 锁诊断（G1–G11）。预览面板属于 WP5.2，不在本页展开。

## Props

`GroupsPage` 无 props，从 Provider 读取 host、dispatch、作用域、catalog 与命令队列。

| 组件              | 名称     | 类型                 | 必填 | 语义                                         |
| ----------------- | -------- | -------------------- | ---- | -------------------------------------------- |
| `GroupRow`        | row      | GroupListRow         | 是   | 组记录、计数、摘要、状态与选中/生效/继承标记 |
| `GroupRow`        | onSelect | (id: string) => void | 是   | 选中配置集                                   |
| `GroupEditor`     | group    | GroupRecord          | 是   | 当前编辑的配置集；作用域不同则为只读         |
| `GroupEditor`     | onBack   | () => void           | 否   | 窄宽单栏时在详情顶部渲染「返回列表」         |
| `StoreLocksModal` | open     | boolean              | 是   | 是否打开诊断弹窗                             |
| `StoreLocksModal` | scope    | Scope                | 是   | 检查哪个作用域的锁                           |
| `StoreLocksModal` | onClose  | () => void           | 是   | 关闭弹窗                                     |

## State / 副作用

- 业务状态进 `AppState.groups`：`selectedId`、`query`、`itemFilter`、`lane`、`drafts`、`nameDrafts`、`policyDrafts`、`focusItem`。草稿按组 id 保存；策略草稿按 `source + '\u0000' + name` 保存。
- AppShell 启动/作用域变化时已预热 DSH 技能目录；页面进入时 DSH 状态为 `ready`/`loading` 则跳过 `loadDsh`，否则重试。提示词 live 始终调用 `host.listPrompts()` 写 `prompts/live*`；宿主在无活动 agent 时返回默认预设的段/上下文，并把当前 profile 所有 agent 预设的工具定义去重合并（`mergeToolCatalogs`）；DSH 目录写 `skills/dsh*`；两个 `epoch` 在作用域变化时递增，迟到响应直接丢弃。
- 页内快照刷新走 `usePanelNavigation().refresh`，写操作走 `useCommandQueue().run(...)`；队列结束后自动 `host.load` + `snapshot`，页面再消费新的 `catalog.groups` 与 `session.activeGroup`。顶栏另有全局刷新，两者语义已在按钮文案上区分。
- 窄宽由共享 `useNarrowPanel(1023)` 以页面容器宽度判定；页根写 `data-narrow`，为真时只渲染一栏：列表与详情互斥。点行/新建组后详情内联顶替列表，详情顶部「返回列表」回列表并把焦点还给原行；Esc 同效。窄宽无选中时只渲染列表，详情不挂载；宽屏仍是左右两栏，无选中时右侧显示空态。
- 工具选项按 `PromptToolSource` 分组：标题显示来源、推断标签与预设归属；`groupToolsBySource` 把未分类固定排在最后，组内仍是原有 checkbox 行。
- 保存顺序：有名称/成员变化才发 `group.save`；策略草稿按 `on` 再 `off` 分批发 `skill.policy`；需要生效时最后发 `group.activate`。全部成功才发 `groups/saved` 清空三份草稿并提示；失败保留草稿。
- 普通“保存草稿”只发 `group.save` 与策略命令，不切换生效组。生效组有改动时，操作条同时提供 primary“保存并立即生效”（复用 `activationImpact` 确认）与“保存草稿”，避免改成员后只能存草稿。
- 切换选中配置集、关闭详情抽屉前，若当前 `group-editor:<id>` 有未保存草稿，先确认“放弃未保存的修改？”，确认后发 `groups/draftCleared` 再切换；同名选中直接返回。
- 确认框（设为生效/保存并立即生效/顶部切换）统一说明生效时机：提示词下一轮注入、工具白名单只影响之后新建的 agent、DSH 技能策略由宿主即时重注册。
- “设为生效/保存并设为生效”先弹 `useConfirm`，展示提示词段数、工具数、空组/无段/无工具警告；取消不写任何命令。
- 工具候选来自 `promptList`：只有 `prompts/live` 处于 `error` 态才算“候选不可用”。此时若保存/生效会把放行工具清零，先弹“保存会放行 0 个工具？”确认，取消不写命令；用户显式确认后仍可保存 0 工具白名单。`idle`/`loading` 只是尚未读到目录，不算不可用，不弹确认也不显示告警；`error` 态在编辑器顶部显示 `Alert`“工具候选目录不可用”。
- 删除配置集先二次确认（生效组会说明删除后的生效影响），成功后清空选中并给撤销提示；撤销重新保存原记录，必要时恢复生效指针。
- 切换顶部生效下拉前先弹 `useConfirm`：组选项展示提示词段/工具数与空组/无段/无工具警告；`__inherit`/`__none` 说明不过滤或继承后果，取消不写命令。
- `focusItem` 由提示词/技能页写入：页面选中包含该成员的组、切换 lane、把搜索词设为成员名，消费后清空；若成员未加入任何组，则打开当前生效组（没有则首个本层组）并提示到对应分区勾选，避免只切页无反馈。
- 页面容器宽度小于 1023 时只显示一栏：点行（或新建组）前保留列表，之后详情顶替列表，详情顶部「返回列表」回到列表并回焦；切页签或从宽切窄不自动进入详情。列表 pane 仅用 `hidden` 保留节点，回退时行按钮仍在原位置可聚焦。页面标题是视觉隐藏的 h2（页签已表达当前页），工具条左侧是搜索框（门户自列表），右侧预览/存储锁/刷新/新建；窄宽详情激活时隐藏工具条搜索框，窄宽搜索独占一行、操作换行。
- 预览抽屉的生效摘要常驻说明“配置集是总闸”；没有生效配置集时空态给“去配置集启用”，点击关闭预览回到列表。
- 未信任工作区（`scope.kind === 'workspace' && workspace.trusted === false`）：新建配置集按钮禁用并给出 title，`createGroup` 直接返回；列表空态在已信任且非搜索时显示“新建配置集” CTA。
- 存储锁弹窗打开时调用 `host.listStoreLocks(scope)`；清理前二次确认，成功调用 `host.clearStoreLock(kind, id, fingerprint)` 并刷新列表，失败保留列表并提示。

## 依赖

- antd 6：`Alert`、`Button`、`Checkbox`、`Empty`、`Input`、`Modal`、`Segmented`、`Select`、`Space`、`Table`、`Tag`、`Typography`。
- 共享：`ResourceListShell`、`EntityRow`、`StatusTag`、`useCommandQueue`、`useConfirm`、`useToast`、`scopeLabel`/`isSameScope`；窄宽单栏由页面自身切换，不再引入 `PanelDrawer`。
- 传输：`src/UI/data/host.ts` 的 `PanelHost.load/snapshot/listPrompts/listDshSkills/listStoreLocks/clearStoreLock/send`；不直接 `fetch`。
- 类型：`src/shared/types.ts` 的 `GroupRecord`、`GroupItemRecord`、`StoreLockInspection`、`CommandInput`；激活快照用 `src/shared/group.ts` 的 `buildActivationGroup`。

## 用法

```tsx
<AppProviders host={host}>
  <GroupsPage />
</AppProviders>
```

纯函数可独立使用：

```ts
const resources = buildGroupResources(sections, livePrompts, servers, skills, dshSkills)
const counts = countGroupItems(group.items, resources)
const items = toggleGroupItem(group.items, 'tool', 'read', true)
const commands = [
  groupSaveCommand(scope, group, name, items),
  ...policyEntries.map((entry) => skillPolicyCommand(scope, entry, workspacePath)),
  groupActivateCommand(scope, group, name, items),
]
```

## 禁忌

- 不在页面里手写命令对象；`expectedRevision` 只由传输层注入。
- 不把无生效组当成空组：无生效组表示不过滤，空组才表示拒绝全部提示词段与工具。
- 不在保存失败后清空草稿或切换生效组；失败必须保留可重试状态。
- 不把 DSH 技能策略塞进 `group.items`；策略只发 `skill.policy`。
- 不跨作用域编辑组；继承来的组只读，切换作用域后由对应页面编辑。
- 不在 render 期发 RPC 或写 ref；异步只放 effect 与事件处理器。
- 不绕过 `epoch` 直接写迟到响应，否则作用域切换后会把旧目录写进新作用域。
- 锁清理只能经二次确认与指纹 CAS；持有中的锁不得提供清理入口。

## 测试

- `tests/UI/features/groups/selectors.test.ts`（4）：资源合并与去前缀、成员切换/计数/筛选、策略草稿、生效值/作用域/状态/唯一名称。
- `tests/UI/features/groups/commands.test.ts`（2）：保存/激活的最小 items、删除/继承/不使用、策略命令的 `cwd` 条件。
- `tests/UI/features/groups/GroupsPage.test.tsx`（29，其中预览 6）：列表与计数、全选/清空、还原、空组白名单、重命名与保存、保存并生效三条命令、仅策略保存、策略失败保留草稿、无草稿只激活、新建、删除、保存失败保留草稿、继承只读、窄宽内联详情与返回列表焦点、变窄进入内联详情、锁接口缺失、锁清理失败、锁清理成功；预览 6 条计入预览 15 条，不重复计入配置集 24 条。
- `tests/UI/app/state/reducer.test.ts`（新增 1 条）：配置集名称/成员/策略草稿按 id 保存，同作用域刷新保留，还原和保存清三份，切换作用域重置。
- 配置集相关合计 30 条（selectors 4 + commands 2 + 页面配置集 23 + reducer 1）；R-A3 临时渲染 200/500 组为 734.0/899.0 ms，暂不引入虚拟化。

## 变更记录

- 2026-12-02 WP5.1 新建页面与组件：列表、编辑器、生效切换、DSH 策略草稿、存储锁诊断、窄宽 Drawer；共享层扩 groups 动作与 `.csmm-groups-*` 样式。
- 与旧 UI 的差异：组记录没有描述字段，编辑器只提供名称；MCP/技能与 DSH 策略在同一页分区展示，不另开策略面板；列表按“配置集”单组展示，不嵌套作用域组；保存与生效统一走命令队列，成功后由快照刷新。
- 编辑器操作条固定在详情顶部（sticky），保存/设为生效/删除不随长成员列表滚出视口；已选成员区是紧凑摘要（`counts.items` + 四类统计 + 提示），不再渲染可关闭标签墙，避免 136 项标签挤出首屏。详情容器 ≤760px 时筛选改两行（搜索+成员筛选一行，Segmented 跨列一行），≤520px 时改单列，Segmented 可横向滚动并收紧标签内边距。
- 已选成员背景使用 `--csmm-panel-2`；不要引用未定义的 `--csmm-surface`。
- 2026-12-04 WP6.4 S9：页面用例从旧的 17 条更新为 23 条（配置集 17 + 预览 6），配置集合计仍为 24 条；补计数拆分说明。
- 2026-12-05 S12.1：窄宽阈值改为 860；操作条置顶；已选成员改为摘要；筛选 ≤760 两行/≤520 单列；顶部生效切换增加确认；`focusItem` 找不到归属时打开回退组并提示；删除确认文案不再与撤销提示矛盾。
- 2026-12-05 S12.1 续：移除重复大标题（仅保留视觉隐藏 h2），主区/两栏/列表内边距压缩，列表折叠头与行进密度收紧；320 下工具条换行后右对齐。
- 2026-12-05（m14187）：搜索框经 `createPortal` 移到工具栏左侧；窄宽搜索独占一行，操作换行后右对齐。
- 2026-12-05（m14549）：DSH 技能目录由 AppShell 启动预热，配置集页在 ready/loading 时跳过重复请求。
- 2026-12-06 批判修复：窄宽阈值对齐 1023；生效组草稿新增“保存并立即生效”；切换/关抽屉前有 dirty 确认；未信任工作区禁用新建并提供空态 CTA；确认框补三类生效时机说明。
- 2026-12-14（t16）：修复评审 F1/F4——非默认预设 `assemble` 失败降级为该切片缺失并记录 `preset.catalog_partial` 告警（默认预设或整表失败仍 409）；工具候选不可用判定从 `!== 'ready'` 收窄为 `error`，加载中不再误弹零工具确认；新增部分失败降级、默认预设失败、加载中直接保存 3 条用例，页面用例 23→29。
- 2026-12-07（m00039）：窄宽详情从 `PanelDrawer` + 变窄自动弹出改为单栏切换——列表用 `hidden` 保留节点，详情内联顶替，顶部「返回列表」回列表并回焦，Esc 同效；移除该页 `useNarrowDrawer`/`PanelDrawer` 与自动打开逻辑，工具条搜索框在详情态隐藏。
