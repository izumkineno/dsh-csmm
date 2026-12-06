# MCP 管理功能测试 SOP

> 适用对象：`dsh-csmm` 的 MCP 服务器管理、按需探测与工具白名单。
> 能力边界：只做配置管理 + 按需短连接探测（connect → initialize → `tools/list` 后关闭）+ 工具目录/启停；不执行工具，不提供 resources、prompts、OAuth、旧 HTTP+SSE、常驻会话或自动重连。
> 判定：自动化门禁全过、真实 stdio/HTTP 冒烟成功、手工清单无 FAIL，才算 PASS；前置缺失记 BLOCKED，不得写成 PASS。

## 1. 自动化门禁

在仓库根目录执行：

```bash
npm run test:host
npx vitest run tests/UI/features/mcp tests/UI/app/state/mcp.test.ts
npm run smoke:mcp
```

期望：

| 命令                 | 期望                                                                                                         |
| -------------------- | ------------------------------------------------------------------------------------------------------------ |
| `npm run test:host`  | 180 pass / 0 fail；其中 `tests/host/mcp/*.test.ts` 17 条                                                     |
| `npx vitest run ...` | 6 files / 56 tests pass：serverForm 10、commands 6、selectors 8、mcp state 5、McpPage.identity 6、McpPage 21 |
| `npm run smoke:mcp`  | exit 0；stdio 与 http 均为 `status: "connected"`，工具含 `echo`                                              |

发布前再跑一次完整门禁：

```bash
npm run verify
```

## 2. 真实协议冒烟

`npm run smoke:mcp` 会启动本地 stdio 与 stateful Streamable HTTP 两个最小 MCP server，经生产 `createSdkBackend()` 各探测一次，然后关闭。

通过样例（数值仅示意）：

```json
{
  "stdio": {
    "ok": true,
    "status": "connected",
    "server": "csmm-smoke-stdio",
    "protocolVersion": null,
    "tools": ["echo"],
    "latencyMs": 282
  },
  "http": {
    "ok": true,
    "status": "connected",
    "server": "csmm-smoke-http",
    "protocolVersion": "2025-11-25",
    "tools": ["echo"],
    "latencyMs": 34
  }
}
```

- stdio 的 `protocolVersion` 为 `null` 是 SDK stdio transport 不暴露该字段，不是失败；UI 显示 “—”。
- HTTP 使用随机端口与 `sessionIdGenerator`，不会占用固定端口；失败时先看 JSON 里的 `status` 与 `message`。
- 该脚本只探测传输与 `tools/list`，不调用工具。

## 3. 手工 UI 清单

在真实 DSH 会话打开 `CSMM` 面板，按行执行；每行记 PASS / FAIL / BLOCKED / SKIP，FAIL 必须附截图、错误码与实际值。

| ID     | 操作                                                                                                      | 预期                                                                                                            |
| ------ | --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| MCP-01 | 在全局与工作区各建一个同名服务器                                                                          | 两行按作用域分组；工作区同名覆盖全局，继承项有明确标识                                                          |
| MCP-02 | 新建 stdio：name `smoke-stdio`，command `node`，args 指向仓库内 `scripts/mcp-smoke-server.mjs` 的绝对路径 | 保存成功；name 编辑态锁定；刷新后仍存在                                                                         |
| MCP-03 | 对 stdio 点“测试连接”                                                                                     | 状态为可用/已连接；工具列表出现 `echo`；协议版本显示 “—”                                                        |
| MCP-04 | 关闭 `echo` 工具并保存，再重新探测                                                                        | 工具仍列出但保持停用；探测不会擅自重新启用；工具白名单同步                                                      |
| MCP-05 | 配置一个可达的 Streamable HTTP MCP 端点并探测                                                             | 状态、serverInfo、协议版本、工具数与端点实际返回一致；无本地端点时记 BLOCKED，并由 `npm run smoke:mcp` 覆盖传输 |
| MCP-06 | 给 HTTP 配 Bearer 或 header，保存后看详情/原文/复制                                                       | 只显示环境变量或请求头名称；值不回显、不进入复制文本或日志                                                      |
| MCP-07 | 输入错误 command、非法 URL、错误 token，分别探测                                                          | 显示错误码/错误文案；可重试；无白屏、无未捕获异常                                                               |
| MCP-08 | 探测中再改配置                                                                                            | 旧结果失效，状态回到未知/待探测；不会把旧工具写入新配置                                                         |
| MCP-09 | 停用服务器后探测，再启用                                                                                  | 停用态不可探测或明确拒绝；启用后恢复可探测                                                                      |
| MCP-10 | 删除工作区覆盖项，再删除全局项                                                                            | 覆盖删除后回落到全局同名项；全局删除后行消失；刷新后一致                                                        |
| MCP-11 | 未信任工作区里对工作区服务器探测                                                                          | 受限模式只读全局，不执行工作区 command；有明确提示                                                              |
| MCP-12 | 窄宽（≤860px）点行打开详情，再点 X                                                                        | 抽屉打开/关闭正常；切换页签不自动弹出；320px 下无横向溢出                                                       |
| MCP-13 | 快速连续保存/启停/删除                                                                                    | 最后一次操作生效；无旧响应覆盖新状态；失败有提示且保留可编辑状态                                                |

## 4. 通过标准与证据

- 自动化三项全过；`npm run smoke:mcp` exit 0。
- 手工清单无 FAIL；BLOCKED 必须写明缺什么（例如没有可达的 HTTP 端点），不得填 PASS。
- 证据至少包含：命令与 exit code、smoke JSON、失败截图/错误码、运行日期与插件版本。
- 不在证据里保存 env/header 明文、token、secrets.json 内容或服务器私有 URL 的凭据部分。

## 5. 清理

```bash
rm -rf .omd/tmp-mcp-smoke
```

Windows PowerShell：

```powershell
Remove-Item -Recurse -Force .omd/tmp-mcp-smoke -ErrorAction SilentlyContinue
```

冒烟脚本会在结束时关闭自己启动的 server；若进程残留，按端口/命令行定位后只终止本次测试进程。

## 6. 已知限制

- stdio 的 `protocolVersion` 在 SDK 下为 `null`，UI 显示 “—”；不要据此判失败。
- `npm run smoke:mcp` 的 HTTP 是本机最小 server，不覆盖真实鉴权、代理、TLS 与厂商差异；这些用 MCP-05/MCP-06 手工覆盖。
- 工具执行归 DSH 宿主，本 SOP 不测试 `tools/call`；插件也不向宿主注册 MCP 工具。
- 宿主未接入运行时返回 500 `E_MCP_INTERNAL`，这不是探测成功，直接按失败记录。

## 7. 本次基线（2026-12-06）

- Host MCP：17/17；UI MCP：6 files / 56 tests。
- `npm run smoke:mcp`：stdio connected（csmm-smoke-stdio，echo，282ms，protocolVersion null）；http connected（csmm-smoke-http，echo，34ms，protocolVersion 2025-11-25）。
- 手工 UI 清单尚未由本 SOP 执行者在真实宿主逐条签字；首次执行请注明“首次执行”。
