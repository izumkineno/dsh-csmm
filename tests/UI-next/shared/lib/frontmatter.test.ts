import { describe, expect, it } from 'vitest'
import { parseFrontmatter } from '../../../../src/UI-next/shared/lib/frontmatter'

describe('parseFrontmatter', () => {
  it('parses strings, numbers, booleans and arrays and strips the block', () => {
    const doc = [
      '---',
      'name: "示例"',
      'tags: [a, "b c"]',
      'enabled: true',
      'count: -2',
      '---',
      '',
      '# 标题',
    ].join('\n')

    const parsed = parseFrontmatter(doc)

    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.present).toBe(true)
    expect(parsed.data).toEqual({
      name: '示例',
      tags: ['a', 'b c'],
      enabled: true,
      count: -2,
    })
    expect(parsed.body).toBe('# 标题')
  })

  it('normalizes BOM and CRLF before parsing', () => {
    const parsed = parseFrontmatter('\uFEFF---\r\nname: x\r\n---\r\nbody')

    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.data).toEqual({ name: 'x' })
    expect(parsed.body).toBe('body')
  })

  it('leaves documents without frontmatter untouched', () => {
    const doc = '# 标题\n\n正文'
    const parsed = parseFrontmatter(doc)

    expect(parsed).toEqual({ ok: true, present: false, data: {}, body: doc })
  })

  it('accepts an empty frontmatter block', () => {
    const parsed = parseFrontmatter('---\n---\nbody')

    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.present).toBe(true)
    expect(parsed.data).toEqual({})
    expect(parsed.body).toBe('body')
  })

  it('falls back to the whole document when the block is unclosed', () => {
    const doc = '---\nname: x'
    const parsed = parseFrontmatter(doc)

    expect(parsed.ok).toBe(false)
    if (parsed.ok) return
    expect(parsed.body).toBe(doc)
    expect(parsed.error).toContain('未闭合')
  })

  it('reports malformed lines and unclosed arrays', () => {
    const badLine = parseFrontmatter('---\nname x\n---')
    const badArray = parseFrontmatter('---\ntags: [a, b\n---')

    expect(badLine.ok).toBe(false)
    if (!badLine.ok) expect(badLine.error).toContain('第 2 行')
    expect(badArray.ok).toBe(false)
    if (!badArray.ok) expect(badArray.error).toContain('数组未闭合')
  })
})
