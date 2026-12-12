# SkillPane（技能页）

页内快照刷新与 Shell 共用 `usePanelNavigation`，迟到的成功和失败结果均不更新界面。

## 路径与导出

- 页面：`src/UI/features/skills/SkillsPage.tsx`，具名导出 `SkillsPage` 与 `DSH_POLICY_NOTE`，无 props。
- 列表行：`src/UI/features/skills/SkillList.tsx`，具名导出 `SkillRow`、类型 `SkillRowProps`。
- 详情：`src/UI/features/skills/SkillDetail.tsx`，具名导出 `SkillDetail`、`skillTitle` 与类型 `SkillDetailProps`。
- 编辑器：`src/UI/features/skills/SkillEditor.tsx`，具名导出 `SkillEditor`、类型 `SkillEditorProps`。
- DSH 源编辑器：`src/UI/features/skills/SkillSourceEditor.tsx`，具名导出 `SkillSourceEditor`、类型 `SkillSourceEditorProps`。
- 备份：`src/UI/features/skills/SkillBackups.tsx`，具名导出 `SkillBackups`、类型 `SkillBackupsProps`。
- 策略确认：`src/UI/features/skills/SkillPolicyModal.tsx`，具名导出 `SkillPolicyModal`、类型 `SkillPolicyModalProps`。
- 纯函数：`selectors.ts`（可见性/筛选/分组/详情/计数/策略动作/配置集归属、草稿/预览/记录构造）、`sourceLabels.ts`（来源标签、锁定文案、策略状态）、`commands.ts`（`skill.policy/toggle/delete/save/copy` 的 `CommandInput`）、`importSkills.ts`（`planSkillImport`/`readSkillFileSources`：来源选择、跳过/拒绝原因、800000 字节校验、唯一 ASCII 名）。
- 导入：`ImportDialog.tsx` 的 `ImportDialog`（antd Upload 多文件/目录、预检摘要、未受信任禁用）。
- 页面状态：`src/UI/features/skills/state.ts` 的 `SkillsState`（含 `drafts: Record<string, SkillDraft>`）、`SkillSelection`、`SkillTextEntry`、`DshDocState`；action 在 `src/UI/app/state/types.ts`，reducer 分支在 `src/UI/app/state/reducer.ts`。

## 职责

把插件技能与 DSH 技能目录接进新 UI：窄宽由共享 `useNarrowPanel(1023)` 以页面容器宽度判定（页根写 `data-narrow`，为真时单列并把详情放进 `PanelDrawer`）；页内按钮统一为“重新加载本页”。左侧按“本插件技能 + 每个 DSH 来源”分组，支持搜索、状态筛选、DSH 来源筛选、计数与折叠；右侧展示插件技能元数据与正文，或 DSH 技能的来源/根优先级/作用域策略/路径/调用策略/说明与 SKILL.md；DSH 策略经确认弹窗写入当前作用域，保存后刷新目录并提示宿主重注册。插件技能支持预览/编辑 SKILL.md、草稿偏离、保存/还原、继承时默认写当前工作区覆盖或显式写全局、启停、复制到另一作用域、删除并同步移除配置集引用、从 `.md`/`.markdown` 或含 `SKILL.md` 的目录导入并追加到本层生效组。DSH 详情在预览/源文件两个 Tab 间切换；工作区 project 来源的源文件可直接编辑，保存走 SHA-256 CAS，冲突时保留本地文本，只读来源说明原因并可复制到工作区。页内切换条目前按草稿守卫：插件技能草稿按名字保存在 `state.drafts`，切换不丢；DSH 源文件编辑有未保存改动时切条目/关抽屉先确认“放弃未保存的修改？”，确认后清空该技能源草稿。

WP4.1 覆盖列表、详情、正文加载缓存与策略（K1–K3、K6）；WP4.2 的 S1 已接入插件技能编辑、删除、复制与启停（K4–K5/K7 的编辑部分），S2 已接入 Markdown 导入（`.md`/`.markdown` 与含 `SKILL.md` 的目录）；WP4.3 的 S3 已接入 DSH 工作区 project 源文件编辑、冲突处理与只读复制入口；S4 已接入同一来源的历史备份列表、二次确认恢复与迟到响应丢弃。

## Props

`SkillsPage` 无 props，从 Provider 读取 host、dispatch、作用域与 catalog。

| 组件                | 名称                                                                | 类型                                | 必填      | 语义                                          |
| ------------------- | ------------------------------------------------------------------- | ----------------------------------- | --------- | --------------------------------------------- | ---------------------- | ---------------------------------- |
| `SkillRow`          | row                                                                 | SkillRow                            | 是        | 已筛选并带标签的列表行                        |
| `SkillRow`          | selected                                                            | boolean                             | 是        | 当前选中态                                    |
| `SkillRow`          | onSelect                                                            | (selection: SkillSelection) => void | 是        | 选中插件或 DSH 条目                           |
| `SkillDetail`       | selection                                                           | SkillSelection                      | 是        | `{kind:'plugin'                               | 'dsh', name}`          |
| `SkillDetail`       | plugin / dsh                                                        | SkillSummary                        | DshSkill  | null                                          | 是                     | 当前目录记录；缺失时显示不存在空态 |
| `SkillDetail`       | pluginText                                                          | SkillTextEntry                      | null      | 是                                            | 插件正文缓存条目       |
| `SkillDetail`       | doc                                                                 | DshDocState                         | 是        | DSH 详情正文缓存状态                          |
| `SkillDetail`       | shadows                                                             | {name, source}[]                    | undefined | 是                                            | 宿主生成的停用影子     |
| `SkillDetail`       | catalogStatus                                                       | idle/loading/ready/error            | 是        | 影子诊断的目录可信度                          |
| `SkillDetail`       | groups                                                              | string[]                            | 是        | 包含该插件技能的配置集名称                    |
| `SkillDetail`       | scopeKind                                                           | global                              | workspace | 是                                            | 标签与策略文案的作用域 |
| `SkillDetail`       | shadowed                                                            | boolean                             | 是        | 是否被生效插件技能遮蔽                        |
| `SkillDetail`       | policyActions                                                       | DshPolicyAction[]                   | 是        | 当前作用域可执行的策略动作                    |
| `SkillDetail`       | onRetryText/Doc                                                     | () => void                          | 是        | 正文读取失败重试                              |
| `SkillDetail`       | onConfigure                                                         | () => void                          | 是        | 跳到配置集并定位该技能                        |
| `SkillDetail`       | onCopyPath                                                          | (path: string) => void              | 是        | 复制 DSH 技能路径                             |
| `SkillDetail`       | onPolicy                                                            | (action: DshPolicyAction) => void   | 是        | 打开策略确认                                  |
| `SkillDetail`       | draft/base                                                          | SkillDraft / SkillDraft / null      | 是        | 编辑草稿与基准；正文未加载时无草稿            |
| `SkillDetail`       | dirty/saving/saveError                                              | boolean / boolean / string / null   | 是        | 编辑器草稿、保存中与失败原因                  |
| `SkillDetail`       | copyTargetLabel                                                     | 当前工作区 / 全局 / null            | 是        | 复制目标；全局作用域为 null                   |
| `SkillDetail`       | onDraftChange/onSave/onSaveGlobal/onRevert/onToggle/onCopy/onDelete | 回调                                | 是        | 编辑、保存、全局保存、还原、启停、复制、删除  |
| `SkillEditor`       | name/draft/dirty                                                    | string / SkillDraft / boolean       | 是        | 只读名称、草稿与脏标记                        |
| `SkillEditor`       | inherited/saving/error                                              | boolean / boolean / string / null   | 是        | 继承全局、保存中与错误                        |
| `SkillEditor`       | onChange/onSave/onSaveGlobal/onRevert                               | 回调                                | 是        | 字段变化、保存、改为全局保存、还原            |
| `SkillSourceEditor` | detail                                                              | DshSkillDetail                      | 是        | 当前 DSH 详情（raw/sha256/path 决定可编辑性） |
| `SkillSourceEditor` | scope / workspaceTrusted                                            | Scope / boolean                     | 是        | 保存作用域与工作区信任；未受信任只读          |
| `SkillSourceEditor` | onDetailChange / onCopyToWorkspace                                  | 回调                                | 否        | 保存/重载回写详情、复制到工作区入口           |
| `SkillSourceEditor` | copyingToWorkspace                                                  | boolean                             | 否        | 复制按钮的加载态                              |
| `SkillBackups`      | detail                                                              | DshSkillDetail                      | 是        | 当前 DSH 详情；决定来源、路径与 CAS SHA       |
| `SkillBackups`      | scope / workspaceTrusted                                            | Scope / boolean                     | 是        | 只有工作区作用域且受信任时请求备份            |
| `SkillBackups`      | onRestored                                                          | (detail: DshSkillDetail) => void    | 否        | 恢复成功回写编辑器与 dshDoc                   |
| `SkillPolicyModal`  | skill                                                               | DshSkill                            | 是        | 要写入策略的 DSH 技能                         |
| `SkillPolicyModal`  | action                                                              | DshPolicyAction                     | 是        | 启用/停用/继承/恢复默认                       |
| `SkillPolicyModal`  | scopeKind                                                           | global                              | workspace | 是                                            | 写入作用域说明         |
| `SkillPolicyModal`  | pending / error                                                     | boolean / string                    | null      | 是                                            | 保存中与失败原因       |
| `SkillPolicyModal`  | onCancel/onConfirm                                                  | () => void                          | 是        | 取消与确认写入                                |

## State / 副作用

- 业务状态进 `AppState.skills`：`selected`、`query`、`filter`、`dshSourceFilter`、`texts`、`dshDoc`、`drafts`；DSH 目录状态进 `AppState.catalog.dshCatalog`。列表折叠键、策略弹窗对象、保存中与保存错误是页面局部状态。
- AppShell 在启动与作用域变化时已用 `useDshCatalogWarmup` 预热 `host.listDshSkills(scope)`；页面进入时若状态为 `ready`/`loading` 直接复用，不重复请求；`error` 或独立渲染时调用 `loadDsh`：先发 `skills/dshLoading`，成功写 `catalog.dshSkills` 与 `dshCatalog`，失败写 `skills/dshFailed` 并显示“DSH 技能目录读取失败”与重试；插件技能仍可用。
- 选中插件技能时按 `texts[name]` 按需读取：未加载才调用 `host.getSkillTexts([name], scope)`；成功后缓存正文，失败保留错误并显示重试，不把失败渲染成空正文。选中 DSH 技能时按 `dshDoc.name` 调用 `host.getDshSkill(name, scope)`，同样缓存并按需重试。
- `loadEpoch` 在作用域变化时递增；所有异步响应回来都先比对 epoch，过期响应直接丢弃，避免旧作用域正文/目录写进新作用域。
- 写操作只走 `useCommandQueue().run([skillPolicyCommand(...)])`：成功后关闭弹窗、提示 `DSH_POLICY_NOTE` 并重新读取 DSH 目录；失败保留弹窗与错误，不显示成功。工作区策略必须带 `workspace.path` 作为 `cwd`，缺失时提示“工作区路径不可用，无法保存技能策略”。
- 宽屏右侧内联详情；页面容器宽度小于 1023（`useNarrowPanel`）时改用 `PanelDrawer`，抽屉头固定为“技能详情”，关闭后焦点回到列表行；抽屉只在点击技能行后显式打开，切页签/首次渲染不自动弹出；策略弹窗关闭后焦点回到触发按钮。页面标题是视觉隐藏的 h2（页签已表达当前页），工具条左侧是搜索框（门户自列表），右侧计数/筛选/导入/刷新；窄宽搜索独占一行、控件换行。
- “在配置集中编辑”发 `groups/focusItem` 与 `ui/tabChanged 'manage'`，由配置集页读取定位目标。
- 编辑草稿按技能名存 `skills.drafts`：字段变化发 `skills/draftChanged`，还原或保存成功发 `skills/draftCleared`；`skillDraftDirty` 比较显示名称/描述/正文/模型可调用/用户可调用五个字段。
- `SkillDetail` 的 `SKILL.md`/`编辑` 用 Tabs 切换；正文未加载或读取失败时编辑 tab 禁用，页面不生成可编辑基准，避免把空正文写成覆盖。
- 保存只走 `useCommandQueue().run([saveSkillCommand(targetScope, record)])`：继承全局且目标是当前工作区时创建本层覆盖，显式全局保存先确认；成功清草稿、回写正文缓存并提示，失败保留草稿、详情与错误。Ctrl/Cmd+S 在无弹窗时保存本层目标。
- 启停、复制、删除都走队列：删除本层定义时同批 `skill.delete` + 受影响配置集 `group.save`；继承定义在当前工作区删除等价于写入 `enabled:false` 的本层覆盖。复制目标为另一作用域，已在目标定义时只提示不写。删除后若没有下一条可选，请求主区回焦（`ui/focusRequested`）。
- 导入先经 `ImportDialog` 收集文件：`readSkillFileSources` 按顺序读取正文，`planSkillImport` 复用 `selectSkillSources`/`parseSkillMarkdown` 生成候选、跳过原因与拒绝项；确认后每条候选一个 `skill.save`，用 `continueOnError` 保留已成功项并按文件路径汇总失败。成功后刷新目录、选中最后一个技能并按需加载正文；只把技能追加到当前作用域的本层生效组，继承的全局组不复制不改写。没有本层生效组时提示不会注入并提供“新建配置集并加入”；追加失败保留已保存技能并提供“重试加入配置集”。未受信任工作区在读取文件前禁用入口。
- DSH 源编辑器按 `scopeKey:name` 挂载，本地维护 raw/dirty 与七态（idle/loading/ready/saving/saved/error/conflict）。保存只对当前工作区 `project-dsh` 且信任的详情启用，先本地拒绝空正文与超 800000 字节，再调用 `host.saveDshSkillSource(name, raw, sha256, scope)`；成功经 `onDetailChange` 回写 `skills.dshDoc`，当前会话正文不自动刷新。`E_SKILL_CONFLICT` 进入 conflict，保留本地文本并显示冲突 SHA 前 12 位，提供复制我的版本与重新载入；脏草稿重新载入前二次确认。只读来源不渲染可保存 textarea，只显示原因与复制入口。Ctrl/Cmd+S 仅在可编辑时注册。
- 备份列表只在可恢复时调用 `host.listDshSkillBackups(name, scope)`；恢复前二次确认，确认后以当前 `detail.sha256` 调用 `host.restoreDshSkillBackup(name, file, sha256, scope)`。成功用 `onRestored` 回写 raw/sha/path 并刷新列表；失败保留当前草稿与 restoreError。列表与恢复都带 generation key，作用域、技能或刷新变化后的迟到响应不写入。
- 作用域切换由 `appReducer` 的 `resetPageState` 重置整个 `skills` 切片，选中项、正文缓存、DSH 详情与编辑草稿不会跨作用域残留。

## 依赖

- antd 6：`Alert`、`Button`、`Checkbox`、`Descriptions`、`Input`、`Modal`、`Select`、`Space`、`Table`、`Tabs`、`Tag`、`Typography`、`Upload`。
- 共享：`ResourceListShell`、`EntityRow`、`StatusTag`、`DetailHeader`、`PanelDrawer`、`EmptyState`、`LoadingState`、`ErrorState`、`IconButton`、`MarkdownView`、`useCommandQueue`、`useConfirm`、`useCopy`、`useToast`。
- 传输：`src/UI/data/host.ts` 的 `PanelHost.load/snapshot/listDshSkills/getSkillTexts/getDshSkill/saveDshSkillSource/listDshSkillBackups/restoreDshSkillBackup/send`；不直接 `fetch`。
- 类型：`src/shared/types.ts` 的 `SkillSummary`、`DshSkill`、`DshSkillDetail`、`SkillSourceBackup`、`SkillCatalogResult`、`GroupRecord`、`CommandInput`。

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
const draft = buildSkillDraft(skill, text)
const dirty = skillDraftDirty(draft, base)
const preview = skillFilePreview(skill.name, draft)
const record = skillRecordFromDraft(skill, draft, scope, bytes)

const { sources } = await readSkillFileSources(files)
const plan = planSkillImport(sources, scope, skills)
```

DSH 详情页的源文件 Tab 直接挂载编辑器：

```tsx
<SkillSourceEditor
  detail={detail}
  scope={scope}
  workspaceTrusted={workspaceTrusted}
  onDetailChange={onDshDetailChange}
  onCopyToWorkspace={onCopyDshToWorkspace}
/>
```

`SkillBackups` 由 `SkillSourceEditor` 内部固定挂载，页面只需保证传入的 `detail`、`scope`、`workspaceTrusted` 是最新值；恢复成功通过 `onRestored` 回写详情。

## 禁忌

- 不在页面里手写命令对象；`expectedRevision` 只由传输层注入。
- 不把 DSH 技能当作插件技能编辑；三种来源的只读边界不能混。
- 不把正文读取失败当成空正文；失败必须显示错误与重试。
- 不绕过 `loadEpoch` 直接写异步结果，否则作用域切换后会出现旧目录/旧正文。
- 不在 render 期发 RPC 或写 ref；异步只放 effect 与事件处理器。
- 策略写入只以确认弹窗为入口；关闭弹窗不会写入，也不保留“未保存策略草稿”。
- 停用 DSH 技能依赖宿主同名影子；提示文案不得承诺“绝对不可调用”。
- 保存技能用显式构造的 `SkillRecord`，不要把 `SkillSummary.tokens` 写回 store；正文超过 `MAX_SKILL_TEXT_BYTES`（800000）时拒绝保存，不把截断内容写入。
- 删除本层技能必须同批移除配置集引用；继承技能的“删除”只能生成本层停用覆盖，不能改动全局定义。
- 复制、启停、删除都不得在 render 期触发，也不得绕过写队列直接 `host.send`。
- 全局保存确认弹窗关闭后不再保留确认态；失败通过错误提示与草稿保留表达，不伪造成功。
- 导入不执行文件内容，只接受 Markdown；zip、非 md、超 800000 字节与读取失败都必须带路径说明，不静默丢弃。
- 导入只追加当前作用域本层生效组；继承的全局组不得复制或改写，追加失败必须保留已保存技能并给重试。
- 未受信任工作区在读取文件前禁用导入入口，不先收集再拒绝。
- DSH 源保存不得跳过 `sha256` CAS、不得写非当前工作区 project 来源，也不得把只读来源渲染成可保存编辑器。
- 冲突后不得自动覆盖或丢弃本地文本；保存按钮保持禁用，必须由用户选择复制或确认重新载入。
- 当前会话已加载的正文不会因源文件保存自动刷新；文案不得暗示已热更新。
- 备份只对当前工作区 `project-dsh` 技能开放；全局、插件、用户源与未受信任工作区不请求列表，也不显示可恢复按钮。
- 恢复必须带当前 `detail.sha256` 并由二次确认触发；不得自动恢复或跳过 CAS；失败保留当前草稿，不把错误当成已恢复。
- 列表与恢复响应必须按技能、作用域与刷新代次丢弃；切换后不得把旧备份或旧详情写进新选择。

## 测试

- `tests/UI/features/skills/selectors.test.ts`（6）：插件/DSH 筛选与标签、来源分组与计数、策略动作与状态、生效技能/配置集归属、同名插件与 DSH 选择区分、草稿偏离/SKILL.md 预览/SkillRecord 构造。
- `tests/UI/features/skills/commands.test.ts`（3）：策略命令的 `cwd` 条件、启停/删除命令、保存与复制命令。
- `tests/UI/features/skills/SkillEditor.test.tsx`（4）：字段与变更回调、未修改时保存/还原禁用、继承时全局保存/还原入口、字节数与宿主错误不遮编辑器。
- `tests/UI/features/skills/SkillSourceEditor.test.tsx`（9）：CAS 保存与回写、冲突保留与 SHA、重新载入确认/取消、空与超限本地拒绝、Ctrl+S、非冲突失败保留草稿、只读原因与复制入口、备份恢复回写、恢复失败保留草稿。
- `tests/UI/features/skills/SkillBackups.test.tsx`（10）：列表时间/字节/SHA 与恢复动作、加载、空态、错误重试、取消确认、成功恢复与列表刷新、失败保留、非工作区不请求、迟到列表与迟到恢复丢弃。
- `tests/UI/features/skills/SkillsPage.test.tsx`（29）：列表/详情/正文加载与配置集、策略保存/失败、作用域迟到丢弃、正文失败重试、窄宽 Drawer、编辑保存/失败保留、Ctrl+S、还原、继承默认覆盖、显式全局保存、删除/取消/失败、同名 DSH 回退、复制、启停、超字节拒绝、正文缺失禁用编辑；DSH 详情切源文件 Tab 并保存；导入成功/部分失败/未受信任/取消、无本层组新建、工作区本层组追加、继承全局组不追加、新建与追加失败重试。
- `tests/UI/features/skills/importSkills.test.ts`（11）：无 frontmatter、引号与调用策略、zip/非 md、同显示名与同 ASCII 名跳过、中文唯一 ASCII、来源大小与解析后超限、目录优先 SKILL.md 与歧义目录、仅比较目标作用域、逐文件读取失败。
- `tests/UI/app/state/reducer.test.ts`（2 条技能相关）：作用域切换清空技能选中与 DSH 详情缓存；技能草稿按名保留/清理。
- 技能页相关合计 74 条（WP4.1 14 + WP4.2 S1 19 + WP4.2 S2 20 + WP4.3 S3 8 + S4 12 + 窄宽抽屉回归 1）；全套见 `npm run test:next`（MCP 收窄后 50 files / 297 tests）。

## 变更记录

- 2026-12-02 WP4.1 新建页面与组件：列表、详情、正文按需加载、DSH 目录加载、策略确认与作用域重置保护；R-A3 实测 200/500 条插件技能 935.8/1206.3 ms，暂不引入虚拟化。
- 2026-12-03 WP4.2 S1 接入技能编辑器：Tabs 预览/编辑、五字段草稿与脏标记、保存/还原/Ctrl+S、继承默认工作区覆盖与显式全局保存、800000 字节拒绝、启停、复制、本层删除并同批移除配置集引用、继承停用；新增 SkillEditor 4 条与页面 12 条，技能相关合计 33 条。
- 2026-12-03 WP4.2 S2 接入 Markdown 导入：ImportDialog 多文件/目录、预检候选与跳过/拒绝原因、逐条 `skill.save` 且保留成功项、本层生效组追加与新建/追加失败重试、未受信任禁用；新增 importSkills 11 条与页面 9 条，技能相关合计 53 条。
- 2026-12-03 WP4.3 S3 接入 DSH 源编辑器：SkillDetail 预览/源文件 Tabs、工作区 project 源文件 CAS 保存、空/超 800000 字节本地拒绝、冲突保留与 SHA/复制/重载、脏草稿重载确认、只读原因与复制入口；新增 SkillSourceEditor 7 条与页面 1 条，技能相关合计 61 条。
- 2026-12-04 WP4.3 S4 接入备份列表与恢复：仅当前工作区 project-dsh、加载/空/错误与重试、二次确认后带当前 SHA 恢复、成功回写并刷新、失败保留草稿、非工作区不请求、迟到列表/恢复丢弃；新增 SkillBackups 10 条与源编辑器集成 2 条，技能相关合计 73 条。
- 与旧 UI 的差异：DSH 列表改为“本插件技能 + 按来源的扁平分组”（`DSH · 来源`），不再嵌套一层；窄宽详情统一进 `PanelDrawer`；策略不再维护草稿表，确认前不写任何状态。全局保存失败不保留确认弹窗（旧 UI 保留），改用错误提示 + 草稿保留；DSH 源编辑与备份恢复均已接入。
- 2026-12-04 WP6.4 S9：全套计数从 47 files / 256 tests 更新为 48 files / 268 tests；复核技能页 73 条与各子组件计数。
- 2026-12-05（m14549）：DSH 目录改由 AppShell 启动/作用域变化预热，技能页在 ready/loading 时跳过重复请求，错误时重试。
- 2026-12-05 S12.1：窄宽阈值改为 860；抽屉标题固定“技能详情”；页面标题视觉隐藏；工具条压缩为单行右对齐。
- 2026-12-06 批判修复：窄宽阈值对齐 1023；DSH 源文件编辑加页内切换/抽屉关闭的 dirty 确认（`skill-source:<name>`）；Ctrl+S 先跳过 IME 组合，再只避让 `.ant-modal-wrap`（不再被抽屉 `role=dialog` 误拦）；插件技能启停成功提供撤销。
- 2026-12-05（m14187）：搜索框经 `createPortal` 移到工具栏左侧；窄宽搜索独占一行。
