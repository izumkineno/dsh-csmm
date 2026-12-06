/** Markdown 渲染与安全外链。 */

import { Alert, Checkbox, Descriptions, Space, Tag, Typography } from 'antd'
import { useMemo, type ReactNode } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { issueMessage } from '../lib/errors'
import { parseFrontmatter, type FrontmatterData, type FrontmatterValue } from '../lib/frontmatter'

export interface MarkdownViewProps {
  source: string
  className?: string
  showFrontmatter?: boolean
  ariaLabel?: string
}

function safeUrl(url: string): string | null {
  const value = url.trim()
  return /^(https?:|mailto:)/i.test(value) ? value : null
}

function FrontmatterValueView({ value }: { value: FrontmatterValue }) {
  if (Array.isArray(value)) {
    if (value.length === 0) {
      return <Typography.Text type="secondary">—</Typography.Text>
    }
    return (
      <Space size={[4, 4]} wrap>
        {value.map((item, index) => (
          <Tag key={`${item}-${index}`}>{item}</Tag>
        ))}
      </Space>
    )
  }
  if (typeof value === 'boolean') {
    return value ? <Tag color="green">true</Tag> : <Tag>false</Tag>
  }
  if (typeof value === 'number') {
    return <Typography.Text>{value}</Typography.Text>
  }
  return <Typography.Text>{value === '' ? '—' : value}</Typography.Text>
}

function FrontmatterPanel({ data }: { data: FrontmatterData }) {
  const items = Object.entries(data).map(([key, value]) => ({
    key,
    label: key,
    children: <FrontmatterValueView value={value} />,
  }))
  return <Descriptions className="csmm-md-meta" size="small" bordered column={1} items={items} />
}

function MarkdownLink({
  href,
  title,
  children,
}: {
  href?: string
  title?: string
  children?: ReactNode
}) {
  const safe = href ? safeUrl(href) : null
  if (!safe) return <span className="csmm-md-link-blocked">{children}</span>
  return (
    <Typography.Link href={safe} title={title} target="_blank" rel="noreferrer noopener">
      {children}
    </Typography.Link>
  )
}

const components: Components = {
  h1: ({ children }) => (
    <Typography.Title level={1} className="csmm-md-heading">
      {children}
    </Typography.Title>
  ),
  h2: ({ children }) => (
    <Typography.Title level={2} className="csmm-md-heading">
      {children}
    </Typography.Title>
  ),
  h3: ({ children }) => (
    <Typography.Title level={3} className="csmm-md-heading">
      {children}
    </Typography.Title>
  ),
  h4: ({ children }) => (
    <Typography.Title level={4} className="csmm-md-heading">
      {children}
    </Typography.Title>
  ),
  h5: ({ children }) => (
    <Typography.Title level={5} className="csmm-md-heading">
      {children}
    </Typography.Title>
  ),
  h6: ({ children }) => (
    <Typography.Title level={5} className="csmm-md-heading csmm-md-h6">
      {children}
    </Typography.Title>
  ),
  p: ({ children }) => (
    <Typography.Paragraph className="csmm-md-paragraph">{children}</Typography.Paragraph>
  ),
  a: ({ href, title, children }) => (
    <MarkdownLink href={href} title={title}>
      {children}
    </MarkdownLink>
  ),
  code: ({ className, children, node }) => {
    const hastNode = node as unknown as { parent?: { type?: string; tagName?: string } } | undefined
    const parent = hastNode?.parent
    const isBlock = Boolean(className) || (parent?.type === 'element' && parent.tagName === 'pre')
    if (isBlock) return <code className={className}>{children}</code>
    return (
      <Typography.Text code className="csmm-md-inline-code">
        {children}
      </Typography.Text>
    )
  },
  pre: ({ children }) => <pre className="csmm-md-pre">{children}</pre>,
  table: ({ children }) => (
    <div className="csmm-md-table-wrap">
      <table className="csmm-md-table">{children}</table>
    </div>
  ),
  input: ({ type, checked }) => {
    if (type !== 'checkbox') return null
    return (
      <Checkbox
        className="csmm-md-task"
        checked={Boolean(checked)}
        disabled
        aria-label={checked ? '已完成' : '未完成'}
      />
    )
  },
  img: ({ src, alt, title }) => {
    const safe = src ? safeUrl(src) : null
    if (!safe) return null
    return <img className="csmm-md-image" src={safe} alt={alt ?? ''} title={title} loading="lazy" />
  },
  blockquote: ({ children }) => <blockquote className="csmm-md-quote">{children}</blockquote>,
  hr: () => <hr className="csmm-md-hr" />,
  ul: ({ children }) => <ul className="csmm-md-list">{children}</ul>,
  ol: ({ children }) => <ol className="csmm-md-list">{children}</ol>,
  li: ({ children }) => <li className="csmm-md-list-item">{children}</li>,
}

export function MarkdownView({
  source,
  className,
  showFrontmatter = true,
  ariaLabel,
}: MarkdownViewProps) {
  const parsed = useMemo(() => parseFrontmatter(source), [source])
  const classes = ['csmm-markdown', className].filter(Boolean).join(' ')
  const showMeta =
    showFrontmatter && parsed.ok && parsed.present && Object.keys(parsed.data).length > 0

  return (
    <div className={classes} aria-label={ariaLabel}>
      {showFrontmatter && !parsed.ok ? (
        <Alert
          className="csmm-md-meta-error"
          type="warning"
          showIcon
          title={issueMessage('W_PARSE')}
          description={`${parsed.error}；已按整段正文显示。`}
        />
      ) : null}
      {showMeta ? <FrontmatterPanel data={parsed.data} /> : null}
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        urlTransform={safeUrl}
        components={components}
      >
        {parsed.body}
      </ReactMarkdown>
    </div>
  )
}
