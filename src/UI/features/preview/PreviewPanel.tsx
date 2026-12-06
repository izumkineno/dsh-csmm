/** 上下文预览：预算、生效摘要与明细。 */

import { Button, Card, Collapse, Descriptions, Empty, Progress, Space, Tag, Typography } from 'antd'
import { ErrorState } from '../../shared/ui/ErrorState'
import { LoadingState } from '../../shared/ui/LoadingState'
import type { PreviewModel, PreviewRow } from './selectors'
import { budgetPercentText, formatWindow } from './tokenEstimate'

export interface PreviewPanelProps {
  model: PreviewModel
  copying?: boolean
  onCopy: () => void
  loading?: boolean
  error?: unknown
  onRetry?: () => void
  /** 没有生效配置集时，返回配置集列表新建或启用。 */
  onOpenGroups?: () => void
}

const LEVEL_TEXT: Record<PreviewModel['level'], { label: string; tone: string }> = {
  ok: { label: '余量充足', tone: 'success' },
  warn: { label: '接近 70% 警戒线', tone: 'warning' },
  danger: { label: '超过 90%，建议拆分', tone: 'error' },
}

function PreviewRowView({ row }: { row: PreviewRow }) {
  const tags: string[] = []
  if (row.disabled) tags.push('已停用')
  if (row.missing) tags.push('缺失')
  if (row.loadable) tags.push('正文按需读取')
  return (
    <div className="csmm-preview-row">
      <div className="csmm-preview-row-head">
        <Typography.Text strong>{row.label || row.name}</Typography.Text>
        <span className="csmm-preview-row-tokens">{row.tokens.toLocaleString()} tok</span>
      </div>
      <div className="csmm-preview-row-meta">
        <Typography.Text type="secondary">{row.meta ?? row.source}</Typography.Text>
        {tags.map((tag) => (
          <Tag key={tag}>{tag}</Tag>
        ))}
      </div>
      {row.text ? (
        <Typography.Paragraph
          className="csmm-preview-row-text"
          ellipsis={{ rows: 3, expandable: 'collapsible' }}
        >
          {row.text}
        </Typography.Paragraph>
      ) : (
        <Typography.Text type="secondary">
          {row.kind === 'skill' && row.loadable
            ? '技能正文不随快照下发，复制时会按需读取。'
            : '（空）'}
        </Typography.Text>
      )}
    </div>
  )
}

export function PreviewPanel({
  model,
  copying = false,
  onCopy,
  loading = false,
  error,
  onRetry,
  onOpenGroups,
}: PreviewPanelProps) {
  if (error !== null && error !== undefined) {
    return (
      <div className="csmm-preview-panel" aria-label="上下文预览">
        <ErrorState error={error} title="预览数据读取失败" onRetry={onRetry} />
      </div>
    )
  }
  if (loading) {
    return (
      <div className="csmm-preview-panel" aria-label="上下文预览">
        <LoadingState label="正在读取预览数据" rows={4} />
      </div>
    )
  }
  const budget = model.breakdown
  const level = LEVEL_TEXT[model.level]
  const composition: Array<[string, number]> = [
    ['运行上下文', budget.context],
    ['提示词段', budget.section],
    ['技能', budget.skill],
    ['MCP', budget.mcp],
    ['工具', budget.tool],
    ['自定义', budget.custom],
  ]
  const view = model.viewGroup
  const groups = [
    { key: 'context', label: '运行上下文（' + model.contexts.length + '）', rows: model.contexts },
    { key: 'section', label: '提示词段（' + model.sections.length + '）', rows: model.sections },
    { key: 'skill', label: '技能（' + model.skills.length + '）', rows: model.skills },
    { key: 'mcp', label: 'MCP（' + model.mcp.length + '）', rows: model.mcp },
    { key: 'tool', label: '工具（' + model.tools.length + '）', rows: model.tools },
    { key: 'custom', label: '自定义提示词（' + model.customs.length + '）', rows: model.customs },
  ].filter((entry) => entry.rows.length > 0)

  return (
    <div className="csmm-preview-panel" aria-label="上下文预览">
      <Card size="small" className="csmm-preview-budget">
        <div className="csmm-preview-budget-head">
          <div>
            <Typography.Text type="secondary">估算用量</Typography.Text>
            <div className="csmm-preview-budget-value">
              {budget.total.toLocaleString()} / {formatWindow(model.contextWindow)} tok
            </div>
          </div>
          <Tag color={level.tone}>{level.label}</Tag>
        </div>
        <Progress
          percent={Math.min(100, Math.round(model.percent))}
          status={model.level === 'danger' ? 'exception' : 'normal'}
          showInfo={false}
        />
        <div className="csmm-preview-budget-caption">
          {budgetPercentText(model.percent)} 预算 · 估算
        </div>
        <div className="csmm-preview-composition">
          {composition.map(([label, value]) => (
            <span key={label} className="csmm-preview-composition-item">
              {label} {value.toLocaleString()}
            </span>
          ))}
        </div>
        <Typography.Text type="secondary">
          按 70% 警戒、90% 建议拆分；上限 {formatWindow(model.contextWindow)}{' '}
          token，数字为粗略估算。
        </Typography.Text>
      </Card>

      <Card size="small" title="生效摘要" className="csmm-preview-summary">
        <Typography.Paragraph type="secondary" className="csmm-preview-note">
          配置集是总闸：没有生效配置集时，本层提示词、技能、MCP 与工具都不会注入；运行上下文与
          dsh-csmm 工具仍保留。
        </Typography.Paragraph>
        {view ? (
          <>
            <Descriptions
              size="small"
              column={1}
              items={[
                {
                  key: 'group',
                  label: '预览对象',
                  children: (
                    <Space size={4} wrap>
                      <Typography.Text strong>{view.group.name}</Typography.Text>
                      <Tag>{view.scopeTitle}</Tag>
                      {view.draft ? (
                        <Tag color="warning">未生效草稿</Tag>
                      ) : (
                        <Tag color="success">生效中</Tag>
                      )}
                      {view.inherited ? <Tag>继承</Tag> : null}
                    </Space>
                  ),
                },
                {
                  key: 'counts',
                  label: '条目',
                  children:
                    budget.counts.section +
                    ' 段 / ' +
                    budget.counts.tool +
                    ' 工具 / ' +
                    budget.counts.skill +
                    ' 技能 / ' +
                    budget.counts.mcp +
                    ' MCP',
                },
                {
                  key: 'tokens',
                  label: '估算',
                  children: budget.total.toLocaleString() + ' tok',
                },
              ]}
            />
            <Typography.Paragraph type="secondary" className="csmm-preview-note">
              {view.draft
                ? '正在编辑「' + view.group.name + '」：按未保存草稿预览，尚未写入宿主。'
                : '空组即白名单：生效组存在时，未列入的提示词段与工具不会注入。'}
            </Typography.Paragraph>
          </>
        ) : (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="当前作用域没有生效配置集">
            {onOpenGroups ? (
              <Button type="primary" onClick={onOpenGroups}>
                去配置集启用
              </Button>
            ) : null}
          </Empty>
        )}
        {model.activeGroup && view && model.activeGroup.group.id !== view.group.id ? (
          <Typography.Paragraph type="secondary" className="csmm-preview-note">
            实际生效：{model.activeGroup.group.name}（{model.activeGroup.scopeTitle}）。
          </Typography.Paragraph>
        ) : null}
        {model.covered.length ? (
          <Collapse
            size="small"
            items={[
              {
                key: 'covered',
                label: '被覆盖的配置集（' + model.covered.length + '）',
                children: (
                  <ul className="csmm-preview-covered">
                    {model.covered.map((entry) => (
                      <li key={entry.scopeTitle + ':' + entry.group.id}>
                        {entry.group.name}（{entry.scopeTitle}）· {entry.items} 项
                      </li>
                    ))}
                  </ul>
                ),
              },
            ]}
          />
        ) : null}
      </Card>

      {groups.length ? (
        <Card size="small" title="生效明细" className="csmm-preview-details">
          <Collapse
            size="small"
            defaultActiveKey={groups.map((entry) => entry.key)}
            items={groups.map((entry) => ({
              key: entry.key,
              label: entry.label,
              children: (
                <div className="csmm-preview-rows">
                  {entry.rows.map((row) => (
                    <PreviewRowView key={row.kind + ':' + row.name} row={row} />
                  ))}
                </div>
              ),
            }))}
          />
        </Card>
      ) : null}

      <div className="csmm-preview-footer">
        <Button type="primary" block loading={copying} onClick={onCopy}>
          复制生效内容
        </Button>
        <Typography.Text type="secondary">
          复制会读取启用的技能正文；任一正文读取失败时中止，不会写入不完整内容。
        </Typography.Text>
      </div>
    </div>
  )
}
