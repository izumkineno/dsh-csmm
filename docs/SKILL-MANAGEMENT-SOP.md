# 技能管理功能测试 SOP

> 适用对象：dsh-csmm 的技能列表、插件技能编辑、DSH 技能策略与源文件、Markdown 导入与备份恢复。
> 能力边界：管理插件技能与 DSH 技能目录，支持插件技能启停/编辑/复制/删除、Markdown 导入、DSH 策略、当前工作区 project 来源的源文件编辑与备份恢复；不写全局/用户技能源，不写 project .agents，不执行技能。
> 判定：自动化门禁全过、数据与宿主契约检查通过、手工清单无 FAIL，才算 PASS；前置缺失记 BLOCKED，不得写成 PASS。

## 1. 自动化门禁

在仓库根目录执行：

```bash
npm run test:host
npx vitest run tests/UI/features/skills
npm run verify
```

| 命令                                    | 期望                                                                                                                                  |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| npm run test:host                       | 0 fail（当前 192 pass；以实际命令输出为准）                                                                                           |
| npx vitest run tests/UI/features/skills | 7 files / 72 tests pass：selectors 6、commands 3、SkillEditor 4、importSkills 11、SkillSourceEditor 9、SkillBackups 10、SkillsPage 29 |
| npm run verify                          | exit 0；发布前必须跑                                                                                                                  |

INDEX 的技能计数另含 tests/UI/app/state/reducer.test.ts 中 2 条技能用例，合计 74。

## 2. 数据与宿主契约检查

```bash
npx tsx --test tests/host/service.test.ts tests/host/skillPolicy.test.ts tests/host/skillsRefresh.test.ts tests/host/materialize.test.ts
```

期望全部通过：

- tests/host/service.test.ts：skill.save / toggle / delete / copy、skill.policy、快照不返回正文、getSkillTexts 作用域回退、800000 字节拒绝、DSH 源 CAS 保存、备份与恢复。
- tests/host/skillPolicy.test.ts：DSH 技能策略读写与失效。
- tests/host/skillsRefresh.test.ts：技能目录刷新。
- tests/host/materialize.test.ts：技能注入、禁用与空组白名单。

源码落点：src/host/service.ts 的 listDshSkills / getDshSkill / readSkillFile / resolveEditableSource / saveDshSkillSource / listDshSkillBackups / restoreDshSkillBackup。

## 3. 手工 UI 清单

在真实 DSH 会话打开 CSMM 面板，按行执行；每行记 PASS / FAIL / BLOCKED / SKIP，FAIL 必须附截图、错误码与实际值。

| ID       | 操作                                            | 预期                                                                                                       |
| -------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| SKILL-01 | 在全局与工作区切换，查看插件技能与 DSH 技能列表 | 按来源分组；计数与状态正确；工作区覆盖/遮蔽有标识；无技能时为空态                                          |
| SKILL-02 | 选择插件技能                                    | 正文按需加载；SKILL.md 预览正确；加载失败显示重试；不显示空正文                                            |
| SKILL-03 | 编辑插件技能：改名称、描述、正文并保存          | dirty 标记与保存/回退可用；Ctrl+S 生效；保存失败保留草稿与错误                                             |
| SKILL-04 | 编辑继承的全局技能                              | 默认保存为当前工作区覆盖；显式全局保存需确认；取消不写                                                     |
| SKILL-05 | 在当前工作区停用再启用全局技能                  | 只影响当前工作区；状态刷新后保持；全局定义不变                                                             |
| SKILL-06 | 复制全局技能到当前工作区                        | 生成工作区副本；全局定义不变                                                                               |
| SKILL-07 | 删除本地技能：先取消，再确认                    | 取消不删；确认后移除配置集引用，并选中同名 DSH 条目；删除失败保留详情                                      |
| SKILL-08 | Markdown 导入：选择多个文件与一个目录           | 预检列出将导入/跳过/拒绝；重复、超大、zip 被跳过或拒绝；取消不发命令                                       |
| SKILL-09 | 继续导入并观察写入与配置集追加                  | 逐条保存且保留成功项；失败项可重试；追加当前本层生效组；无本层组时提示新建；继承组不追加；未信任工作区禁用 |
| SKILL-10 | 打开 DSH 策略弹窗并确认                         | 策略保存后目录刷新；失败保留弹窗与错误；project .agents 只读并给复制入口                                   |
| SKILL-11 | 在 DSH 源文件 Tabs 中编辑并保存                 | 预览/源文件切换正常；SHA-256 CAS 保存；冲突保留本地文本与当前 SHA；脏草稿重载需确认；空/超 800000 字节拒绝 |
| SKILL-12 | 打开备份列表并恢复                              | 显示时间、字节、SHA 前缀；恢复二次确认；恢复前备份当前字节；失败保留编辑器；全局/只读无备份入口            |
| SKILL-13 | 窄宽（<1023px）点技能行，再点 X 或按 Escape      | 抽屉打开/关闭正常；焦点回行；320px 无横向溢出；首次渲染不自动打开                                          |
| SKILL-14 | 切换作用域时让正文读取迟到                      | 迟到响应被丢弃；不把旧作用域正文显示到当前选择；可重试并恢复                                               |

## 4. 通过标准与证据

- 自动化三项全过；第 2 节宿主契约检查全过。
- 手工清单无 FAIL；BLOCKED 必须写明缺什么（例如没有可写的 project-dsh 工作区），不得填 PASS。
- 证据至少包含：命令与 exit code、失败截图/错误码、运行日期与插件版本。
- 证据里不保存技能正文中的密钥、用户私有路径或 .dsh 下的完整文件内容。

## 5. 清理

- 删除本次导入/新建的测试技能，恢复被修改的技能与策略。
- 测试工作区产生的 .dsh 备份与临时导入目录不提交；按需删除整个测试工作区。
- 手工测试结束后 git status 只应包含预期文档改动，不应有测试技能或 .dsh 文件。

## 6. 已知限制

- 只有当前工作区 project 来源的 .dsh/skills/\*\*/SKILL.md 可写；project .agents、全局、用户与插件源只读。
- 技能正文超过 800000 字节拒绝；技能名只允许 ASCII；备份最多 20 份。
- DSH 策略的写入由 host 测试覆盖；真实 agent 重注册/生效需要在真实 DSH 会话观察，SOP 只验证 UI 状态与刷新。
- 导入只接受 Markdown；zip 与其他非 Markdown 文件按设计跳过或拒绝。
- 技能 UI 测试运行在 jsdom，不等同于真实浏览器布局；SKILL-13 必须手工执行。
- 未受信任工作区的统一能力见 [UNTRUSTED-WORKSPACE-MATRIX.md](UNTRUSTED-WORKSPACE-MATRIX.md)。

## 7. 本次基线（2026-12-06）

- Host：0 fail（当前 192 pass）。
- 结果级抽检（允许 BLOCKED）：在真实宿主停用一个 DSH 技能并观察存活的 agent 是否即时重注册；无法观察时标 BLOCKED。
- 技能 UI：7 files / 72 tests；INDEX 含 reducer 2 条，共 74。
- npm run verify：exit 0。
- 手工 UI 清单尚未由本 SOP 执行者在真实宿主逐条签字；首次执行请注明“首次执行”。
