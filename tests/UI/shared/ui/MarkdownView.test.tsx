import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { MarkdownView } from '../../../../src/UI/shared/ui/MarkdownView'
import {
  CODE_DOC,
  FRONTMATTER_DOC,
  GFM_DOC,
  OLD_INLINE_BUG_DOC,
  SECURITY_DOC,
  UNCLOSED_FRONTMATTER_DOC,
} from '../../fixtures/markdown'

describe('MarkdownView', () => {
  it('renders frontmatter as descriptions and removes it from the body', () => {
    render(<MarkdownView source={FRONTMATTER_DOC} />)

    expect(screen.getByText('tags')).toBeInTheDocument()
    expect(screen.getByText('a')).toBeInTheDocument()
    expect(screen.getByText('b')).toBeInTheDocument()
    expect(screen.getByText('true')).toBeInTheDocument()
    expect(screen.getByText('3')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '标题' })).toBeInTheDocument()
    expect(screen.queryByText('---')).not.toBeInTheDocument()
  })

  it('renders GFM tables, task checkboxes and nested lists', () => {
    render(<MarkdownView source={GFM_DOC} />)

    const table = screen.getByRole('table')
    expect(table).toHaveClass('csmm-md-table')
    expect(table.parentElement).toHaveClass('csmm-md-table-wrap')
    expect(screen.getByRole('columnheader', { name: '名称' })).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'A' })).toBeInTheDocument()

    const checkboxes = screen.getAllByRole('checkbox')
    expect(checkboxes).toHaveLength(2)
    expect(checkboxes[0]).toBeChecked()
    expect(checkboxes[0]).toBeDisabled()
    expect(checkboxes[1]).not.toBeChecked()

    const parent = screen.getByText('父项').closest('li')
    expect(parent?.querySelector('ul')).not.toBeNull()
    expect(parent?.querySelector('ul')?.textContent).toContain('子项')
  })

  it('renders fenced code with its language and preserves indented code', () => {
    render(<MarkdownView source={CODE_DOC} />)

    const fenced = screen.getByText('const x = 1')
    expect(fenced.tagName).toBe('CODE')
    expect(fenced).toHaveClass('language-ts')
    expect(fenced.closest('pre')).toHaveClass('csmm-md-pre')
    expect(screen.getByRole('heading', { name: 'Setext 标题', level: 1 })).toBeInTheDocument()
    const indented = screen.getByText('缩进代码')
    expect(indented.tagName).toBe('CODE')
    expect(indented.closest('pre')).not.toBeNull()
  })

  it('fixes the old inline parser bugs for nested emphasis and code asterisks', () => {
    render(<MarkdownView source={OLD_INLINE_BUG_DOC} />)

    const strong = document.querySelector('strong')
    expect(strong?.textContent).toBe('a b c')
    expect(strong?.querySelector('em')?.textContent).toBe('b')
    expect(screen.getByText('*not emphasis*')).toBeInTheDocument()
  })

  it('blocks unsafe links and images and keeps external links safe', () => {
    render(<MarkdownView source={SECURITY_DOC} />)

    expect(screen.queryByRole('link', { name: '危险' })).not.toBeInTheDocument()
    expect(screen.getByText('危险')).toBeInTheDocument()

    const safe = screen.getByRole('link', { name: '安全' })
    expect(safe).toHaveAttribute('href', 'https://example.com')
    expect(safe).toHaveAttribute('target', '_blank')
    expect(safe).toHaveAttribute('rel', 'noreferrer noopener')
    expect(screen.getByRole('link', { name: '邮件' })).toHaveAttribute(
      'href',
      'mailto:a@example.com',
    )
    expect(screen.getByRole('img', { name: '图' })).toHaveAttribute(
      'src',
      'https://example.com/a.png',
    )
    expect(document.querySelector('script')).toBeNull()
    expect(screen.queryByText('不可见')).not.toBeInTheDocument()
    expect(screen.getByText('正常文本')).toBeInTheDocument()
  })

  it('falls back to the whole body and shows an alert for unclosed frontmatter', () => {
    render(<MarkdownView source={UNCLOSED_FRONTMATTER_DOC} />)

    expect(screen.getByText('frontmatter 解析失败，已按正文显示（W_PARSE）')).toBeInTheDocument()
    expect(screen.getByText(/未闭合/)).toBeInTheDocument()
    expect(screen.getByText('name: 示例')).toBeInTheDocument()
  })
})
