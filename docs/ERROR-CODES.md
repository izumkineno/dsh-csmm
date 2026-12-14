# 错误码与警告码

面向用户与调用方的错误/警告目录。所有提示文案必须携带已登记的码，宿主、传输层与 UI 共用同一套码值。

## 设计依据

| 来源                                                                            | 采用的规则                                                                               |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457.txt)                          | 错误是结构化对象；用稳定类型/状态/细节分离“是什么”“为什么”“怎么办”；未知成员可扩展       |
| [Google AIP-193](https://google.aip.dev/193)                                    | 稳定 canonical code；reason 使用 UPPER_SNAKE_CASE；短文案面向调用方；动态细节放 metadata |
| [Node.js Errors](https://nodejs.org/api/errors.html)                            | 自定义错误保留 code、cause 链与 name                                                     |
| [OpenTelemetry Logs](https://opentelemetry.io/docs/specs/otel/logs/data-model/) | 日志与错误共用 code 属性，异常保留 type/message/stacktrace                               |

本项目把 AIP 的 reason 映射为 IssueCode，把 RFC 9457 的 status 映射为目录里的 httpStatus，把 detail 留给具体调用点。

## 码表

码值定义在 [src/shared/issues.ts](../src/shared/issues.ts) 的 ISSUES。码值一旦发布即视为契约：允许改文案，不允许改码值。

### 应用与存储

| 码               | 级别  | HTTP | 用户提示                                               | 可重试 |
| ---------------- | ----- | ---- | ------------------------------------------------------ | ------ |
| **E_APPLY**      | error | 500  | 应用变更失败，请重试                                   | 是     |
| **E_DUP**        | error | 409  | 存在重复项，请调整后重试                               | 否     |
| **E_INTERNAL**   | error | 500  | 宿主内部错误，请重试                                   | 是     |
| **E_KIND**       | error | 400  | 请求类型不受支持                                       | 否     |
| **E_LOCKED**     | error | 423  | 存储锁被占用或残留；稍后重试，或打开顶部「存储锁」检查 | 是     |
| **E_NOT_FOUND**  | error | 404  | 目标不存在请刷新                                       | 否     |
| **E_PARSE**      | error | 400  | 无法解析请求或数据                                     | 否     |
| **E_PAYLOAD**    | error | 400  | 请求参数不完整或不合法                                 | 否     |
| **E_PROFILE**    | error | 400  | 当前操作不受支持                                       | 否     |
| **E_REVISION**   | error | 409  | 数据已更新请重试                                       | 是     |
| **E_SCHEMA**     | error | 400  | 数据格式不合法，请检查后重试                           | 否     |
| **E_STATE**      | error | 409  | 宿主状态未就绪，请刷新后重试                           | 是     |
| **E_UNEXPECTED** | error | 500  | 发生未预期错误，请重试                                 | 是     |

### 工作区、路径与技能

| 码                        | 级别  | HTTP | 用户提示                       | 可重试 |
| ------------------------- | ----- | ---- | ------------------------------ | ------ |
| **E_TRUST**               | error | 403  | 先信任工作区                   | 否     |
| **E_WORKSPACE_UNTRUSTED** | error | 403  | 先信任工作区                   | 否     |
| **E_PATH_ESCAPE**         | error | 403  | 路径越界已拒绝                 | 否     |
| **E_SOURCE_MISSING**      | error | 404  | 目标不存在请刷新               | 否     |
| **E_SOURCE_READONLY**     | error | 403  | 来源只读不可写                 | 否     |
| **E_SKILL_CONFLICT**      | error | 409  | 源文件已在磁盘上变化请重新载入 | 是     |
| **E_SKILL_ENCODING**      | error | 400  | 文本不是合法的 UTF-8           | 否     |
| **E_SKILL_TOO_LARGE**     | error | 400  | 超过 800000 字节               | 否     |

### MCP

| 码                            | 级别  | HTTP | 用户提示                                 | 可重试 |
| ----------------------------- | ----- | ---- | ---------------------------------------- | ------ |
| **E_MCP_AUTH**                | error | 401  | 认证失败：更新 Bearer 令牌或请求头后重试 | 否     |
| **E_MCP_CANCELLED**           | error | 499  | 操作已取消                               | 是     |
| **E_MCP_INTERNAL**            | error | 500  | 宿主内部错误：复制诊断信息后重试         | 是     |
| **E_MCP_LIMIT**               | error | 413  | 内容超过上限，已截断                     | 否     |
| **E_MCP_NOT_FOUND**           | error | 404  | 服务器不存在：刷新列表                   | 否     |
| **E_MCP_SECRET**              | error | 400  | 密钥缺失或不可读：回到编辑页重新保存密钥 | 否     |
| **E_MCP_TIMEOUT**             | error | 504  | 连接超时：检查网络、地址与服务器启动参数 | 是     |
| **E_MCP_TRANSPORT**           | error | 502  | 传输失败：无法建立或保持连接，请重试连接 | 是     |
| **E_MCP_WORKSPACE_UNTRUSTED** | error | 403  | 工作区未信任：先信任工作区               | 否     |

### 传输与界面

| 码                    | 级别  | HTTP | 用户提示                         | 可重试 |
| --------------------- | ----- | ---- | -------------------------------- | ------ |
| **E_CONTENT_TYPE**    | error | 415  | 请求体必须是 application/json    | 否     |
| **E_HTTP**            | error | 502  | 宿主请求失败，请检查连接后重试   | 是     |
| **E_METHOD**          | error | 405  | 请求方法不受支持                 | 否     |
| **E_ORIGIN**          | error | 403  | 请求来源不受信任：只接受本机同源 | 否     |
| **E_PROTOCOL**        | error | 502  | 宿主响应不完整请重试             | 是     |
| **E_UI_RENDER**       | error | 500  | 界面渲染失败，请重试             | 是     |
| **E_CLIENT_REGISTER** | error | 500  | 面板注册失败，请刷新页面         | 是     |
| **E_CLIPBOARD**       | error | 500  | 无法写入剪贴板，请检查浏览器权限 | 是     |

`/dsh-csmm/rpc` 在方法检查之后还有一层传输守卫：Host 必须是回环地址（`127.0.0.1` / `localhost` / `[::1]`），带 Origin 时必须与 Host 同源，客户端必须带自定义头 `x-dsh-csmm-rpc: 1`，且 `content-type` 必须是 `application/json`（可带 charset 参数）。不满足分别返回 E_ORIGIN(403) / E_CONTENT_TYPE(415)。该守卫只挡浏览器跨源与 DNS rebinding 类请求，挡不住本机任意进程伪造请求头（curl 可伪造）。

### 警告与提示

| 码                   | 级别    | HTTP | 用户提示                             | 可重试 |
| -------------------- | ------- | ---- | ------------------------------------ | ------ |
| **W_COPY**           | warning | 200  | 没有可复制的生效内容                 | 否     |
| **W_DUP**            | warning | 200  | 同名技能已存在，已跳过               | 否     |
| **W_MCP_DISABLED**   | warning | 200  | 服务器已停用，启用后才能探测         | 否     |
| **W_PARSE**          | warning | 200  | frontmatter 解析失败，已按正文显示   | 否     |
| **W_PARTIAL**        | warning | 200  | 部分条目未完成，请查看明细           | 否     |
| **W_SKILL_CONFLICT** | warning | 200  | 源文件已在磁盘上变化，已保留本地文本 | 否     |
| **W_TOOL**           | info    | 200  | 生效配置集限制了部分工具或技能       | 否     |
| **W_TRUST**          | warning | 200  | 工作区未受信任，当前处于受限模式     | 否     |

## 提示格式

统一为：

```text
<目录文案或具体细节>（CODE）
```

- 有具体细节时保留细节，末尾追加全角括号与码：读取失败（E_STATE）。
- 没有细节时用目录文案：宿主状态未就绪，请刷新后重试（E_STATE）。
- 已带码的文本不再重复追加；formatHostError 对“文案（CODE）”幂等。
- 技术堆栈、SHA、路径、HTTP 细节放日志或 AppError.detail，不拼进用户短句。
- 密钥值永不进入 message；日志按 [LOGGING.md](LOGGING.md) 脱敏。

## 代码接口

- 目录与查询：[src/shared/issues.ts](../src/shared/issues.ts) 的 IssueCode、issueDefinition、issueHttpStatus、issueMessage。
- 错误对象：[src/shared/lib/errors.ts](../src/shared/lib/errors.ts) 的 AppError、errorCode、toAppError、formatHostError。
- 宿主 RPC：RpcError.code 只允许 IssueCode；HTTP 状态来自目录，不在各 handler 手写。
- 客户端：HostError.code 只允许 IssueCode；未知码归一到 E_HTTP。
- UI：错误/警告 toast、诊断、ErrorState 与 Alert 的错误/警告文案经 formatHostError 或 issueMessage，不得直接拼接原始 error.message。
- 纯说明性文案（字段说明、空态引导）不属于错误/警告，不需要码。
- 警告：Diagnostic.code 使用同一目录；Diagnostic.message 同样携带码。

## 新增或修改码

1. 在 ISSUES 增加条目：级别、HTTP、中文短句、可重试性；码名用 E*/W* + UPPER_SNAKE_CASE。
2. 在本文件补一行，并更新受影响的组件文档或 SOP。
3. 在抛出处使用 new AppError(code, detail)；边界处只调用 toAppError/formatHostError。
4. 跑 npm run test:host、npm run test:next、npm run typecheck，必要时补断言。
5. 不改已发布码值；需要新语义就新增码并标注旧码的替代关系。

## 验证

```bash
npm run test:host      # 目录、格式化、宿主边界
npm run test:next      # UI 提示与幂等格式化
npm run typecheck      # RpcError/HostError 的码类型
```
