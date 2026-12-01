export const FRONTMATTER_DOC = [
  '---',
  'name: 示例',
  'tags: [a, b]',
  'enabled: true',
  'count: 3',
  '---',
  '# 标题',
  '',
  '正文。',
].join('\n')

export const GFM_DOC = [
  '| 名称 | 值 |',
  '| --- | --- |',
  '| A | 1 |',
  '',
  '- [x] 已完成',
  '- [ ] 未完成',
  '',
  '- 父项',
  '  - 子项',
].join('\n')

export const CODE_DOC = [
  '\u0060\u0060\u0060ts',
  'const x = 1',
  '\u0060\u0060\u0060',
  '',
  'Setext 标题',
  '===========',
  '',
  '    缩进代码',
].join('\n')

export const OLD_INLINE_BUG_DOC = ['**a *b* c**', '', '\u0060*not emphasis*\u0060'].join('\n')

export const SECURITY_DOC = [
  '[危险](javascript:alert(1)) [安全](https://example.com) [邮件](mailto:a@example.com)',
  '',
  '![图](https://example.com/a.png)',
  '',
  '<script>alert(1)</script>',
  '',
  '<div>不可见</div>',
  '',
  '正常文本',
].join('\n')

export const UNCLOSED_FRONTMATTER_DOC = ['---', 'name: 示例', '# 没有结束'].join('\n')
