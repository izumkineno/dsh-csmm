# MarkdownView

## 路径与导出

- 文件：`src/UI-next/shared/ui/MarkdownView.tsx`
- 导出：具名 `MarkdownView`、类型 `MarkdownViewProps`
- frontmatter 解析：`src/UI-next/shared/lib/frontmatter.ts` 的 `parseFrontmatter`

## 职责

在面板内安全展示 Markdown：GFM 表格、任务列表、嵌套列表、围栏代码与 frontmatter 元信息。只做展示，不提供编辑、写回或语法高亮。

## Props

| 名称            | 类型    | 必填 | 默认 | 语义                                                                |
| --------------- | ------- | ---- | ---- | ------------------------------------------------------------------- |
| source          | string  | 是   | —    | Markdown 原文；可包含文件开头的 `---` frontmatter 块                |
| className       | string  | 否   | —    | 追加到根容器的类名                                                  |
| showFrontmatter | boolean | 否   | true | 是否展示 frontmatter 元信息与解析失败提示；false 时仍按整段正文解析 |
| ariaLabel       | string  | 否   | —    | 根容器的 `aria-label`                                               |

## State / 副作用

- 用 `useMemo` 按 `source` 缓存 `parseFrontmatter` 结果；没有 effect、context 订阅或 RPC 调用。
- `ReactMarkdown` 同步渲染；滚动、焦点与弹层由外层页面负责。

## 依赖

- antd 6：`Alert`、`Checkbox`、`Descriptions`、`Space`、`Tag`、`Typography`
- `react-markdown` 10.1.0、`remark-gfm` 4.0.1（React 18.3.1、Vitest 3.2.4 实跑验证）
- 共享：`parseFrontmatter`

## 用法

```tsx
<MarkdownView source={detail.body} />
```

```tsx
<MarkdownView source={skill.body} className="csmm-skill-body" ariaLabel="技能说明" />
```

放在 `ThemeBridge` 内使用，才能获得 `csmm` 前缀与面板 token。

## 禁忌

- 不渲染原始 HTML：保持 `skipHtml`，不要加 `rehype-raw`，不要用 `dangerouslySetInnerHTML`。
- 链接与图片只放行 `http:`、`https:`、`mailto:`；不要为了相对链接放宽白名单，否则会绕过外链安全策略。
- 外链必须保留 `target="_blank"` 与 `rel="noreferrer noopener"`。
- frontmatter 只用于展示，不参与 `SKILL.md` 写回；写回仍由宿主 SHA-256 CAS 负责。
- 不做语法高亮；代码块只保留 `pre/code`、等宽字体与 token 背景。
- 表格必须保留横向滚动容器，不要固定宽度或裁切内容。

## 测试

- `tests/UI-next/shared/ui/MarkdownView.test.tsx`（6 条）：frontmatter 显示与正文剥离；GFM 表格、任务复选框、嵌套列表；围栏语言与缩进代码；旧 inline 解析器的嵌套强调/代码星号 bug；危险链接与图片拦截、原始 HTML 跳过、外链安全属性；未闭合 frontmatter 回退。
- `tests/UI-next/shared/lib/frontmatter.test.ts`（6 条）：字符串/数字/布尔/数组；BOM 与 CRLF；无 frontmatter；空块；未闭合；非法行与未闭合数组。
- R-A2 证据：上述测试在 React 18.3.1 + esbuild/Vitest 3.2.4 + react-markdown 10.1.0 + remark-gfm 4.0.1 下实跑通过；WP1.4 全量 `npm run test:next` 为 26 files / 79 tests。

## 变更记录

- WP1.4：新增 `MarkdownView`、`parseFrontmatter` 与 Markdown 安全/GFM 夹具；替换旧 `src/UI/view/components/Markdown.tsx` 的单正则 inline 解析。
