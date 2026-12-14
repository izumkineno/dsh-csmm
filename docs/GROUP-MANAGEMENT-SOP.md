# 配置集（生效组）管理功能测试 SOP

> 适用对象：dsh-csmm 的配置集列表、成员编辑、生效切换、继承/停用、DSH 策略草稿、上下文预览与存储锁。
> 能力边界：管理配置集与四类成员（提示词段、工具、MCP 服务、技能），支持保存并生效、继承/停用、预览与锁诊断；空组即白名单，跨作用域不移动，只提示切换。
> 判定：自动化门禁全过、数据与宿主契约检查通过、手工清单无 FAIL，才算 PASS；前置缺失记 BLOCKED，不得写成 PASS。

## 1. 自动化门禁

在仓库根目录执行：

```bash
npm run test:host
npx vitest run tests/UI/features/groups tests/UI/features/preview
npm run verify
```

| 命令                                                              | 期望                                                                                   |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| npm run test:host                                                 | 0 fail（当前 192 pass；以实际命令输出为准）                                            |
| npx vitest run tests/UI/features/groups tests/UI/features/preview | 0 fail；6 files / 41 tests：groups 3 文件（GroupsPage 29、selectors 4、commands 2）、preview 3 文件 12；含 reducer 用例共 42 |
| npm run verify                                                    | exit 0；发布前必须跑                                                                   |

## 2. 数据与宿主契约检查

```bash
npx tsx --test tests/host/service.test.ts tests/host/materialize.test.ts tests/host/materializePolicy.test.ts tests/host/store.test.ts
```

期望全部通过：

- tests/host/service.test.ts：group.save / activate / effective / inherit / none / delete、group 持久化与快照回读、skill.policy。
- tests/host/materialize.test.ts：生效组成员注入、空组白名单、未选中资源不注入。
- tests/host/materializePolicy.test.ts：策略与白名单组合。
- tests/host/store.test.ts：存储锁、revision 与并发写保护。

关键顺序：保存时 group→policy→activate；只改策略时不得重写 group；策略写失败必须跳过 activate。

## 3. 手工 UI 清单

在真实 DSH 会话打开 CSMM 面板，按行执行；每行记 PASS / FAIL / BLOCKED / SKIP，FAIL 必须附截图、错误码与实际值。

| ID       | 操作                                           | 预期                                                                                        |
| -------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------- |
| GROUP-01 | 查看全局与工作区配置集列表                     | 首项自动选中；成员计数正确；无组时为空态；作用域切换后列表与选中态正确                      |
| GROUP-02 | 新建配置集（自动唯一名），再改名保存           | 生成唯一名；空组警告可见；保存后出现在列表并被选中                                          |
| GROUP-03 | 编辑四类成员，使用搜索、筛选、全选/清空        | 只作用于当前可见匹配；成员计数与 token 估算更新；撤销可回退草稿                             |
| GROUP-04 | 修改成员后点“保存并生效”                       | 先写 group，再按需写策略，最后 activate；确认后状态与摘要刷新                               |
| GROUP-05 | 无脏数据时直接切换生效                         | 不重写 group；只发 activate；失败时保留原生效组并显示错误                                   |
| GROUP-06 | 保存并激活一个空组                             | 明确警告“拒绝全部提示词与工具”；预览/宿主注入只保留 contexts 与 dsh-csmm:\* 系列            |
| GROUP-07 | 在工作区查看继承的全局配置集，再切换继承/停用  | 继承组只读；继承/停用状态与生效摘要正确；跨作用域成员只提示先切换，不静默改错层             |
| GROUP-08 | 只改 DSH 技能策略后保存                        | 只写策略，不重写 group；保存顺序仍是 group→policy→activate；策略失败保留草稿并跳过 activate |
| GROUP-09 | 打开预览抽屉，切换预算与摘要/明细              | 预算六段、生效摘要与明细正确；未保存草稿可预览；无生效组时为空态                            |
| GROUP-10 | 在预览中点复制                                 | 复制生效文本；缺技能正文时中止并提示；剪贴板拒绝有错误；复制内容不含工具                    |
| GROUP-11 | 删除当前配置集：先取消，再确认                 | 取消不删；确认后编辑器清空、列表移除；生效组按宿主规则回落；刷新后一致                      |
| GROUP-12 | 用宿主拒绝保存                                 | 保留草稿与编辑器；错误可见；不留下半写状态                                                  |
| GROUP-13 | 打开存储锁诊断，清理一个陈旧锁                 | 列表显示锁；二次确认与指纹 CAS；清理失败保留列表与错误；不可清理的锁有说明                  |
| GROUP-14 | 窄宽（<1023px）点行或新建组，再点 X 或按 Escape | 抽屉打开/关闭正常；焦点回行；320px 无横向溢出；首次渲染不自动打开                           |
| GROUP-15 | 有未保存草稿时切换页签或作用域                 | 弹出确认；取消留在原页且草稿不丢；确认后才丢弃并切换                                        |

## 4. 通过标准与证据

- 自动化三项全过；第 2 节宿主契约检查全过。
- 手工清单无 FAIL；BLOCKED 必须写明缺什么（例如没有可清理的陈旧锁），不得填 PASS。
- 证据至少包含：命令与 exit code、失败截图/错误码、运行日期与插件版本。
- 证据里不保存 secrets.json、宿主私有路径或真实工具调用的敏感参数。

## 5. 清理

- 删除本次创建的测试配置集，恢复测试前的生效组。
- 只清理本次测试产生的陈旧锁；不要清理其他会话正在使用的锁。
- 手工测试结束后 git status 只应包含预期文档改动，不应有测试 store 或锁文件。

## 6. 已知限制

- 空组即白名单：存在生效组时只放行组内提示词段与工具；contexts 与 dsh-csmm:\* 始终保留。
- 预览的 token 估算只用于展示，不参与注入决策；复制不含工具，缺技能正文会中止。
- 跨作用域不提供成员搬移；需要切换作用域后重新选择。
- 存储锁清理只针对可判定的陈旧锁，必须二次确认与指纹 CAS；不是强制解锁。
- 配置集 UI 测试运行在 jsdom，不等同于真实宿主注入；GROUP-06 的注入结果需结合 host 测试或真实会话确认。
- 未受信任工作区的统一能力见 [UNTRUSTED-WORKSPACE-MATRIX.md](UNTRUSTED-WORKSPACE-MATRIX.md)。

## 7. 本次基线（2026-12-06）

- Host：0 fail（当前 192 pass）。
- 配置集 UI：6 files / 41 tests；含 reducer 1 条共 42。
- 结果级抽检（允许 BLOCKED）：在真实宿主把空组设为生效并开新会话，确认只有运行上下文与插件自身提示词保留；宿主不可达时标 BLOCKED。
- npm run verify：exit 0。
- 手工 UI 清单尚未由本 SOP 执行者在真实宿主逐条签字；首次执行请注明“首次执行”。
