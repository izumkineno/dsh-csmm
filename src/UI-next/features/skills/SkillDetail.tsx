import { CopyOutlined } from '@ant-design/icons'
import { Alert, Button, Descriptions, Space, Tag, Typography } from 'antd'
import type { DshSkill, DshSkillDetail, SkillSummary } from '../../../shared/types'
import { DetailHeader } from '../../shared/ui/DetailHeader'
import { EmptyState } from '../../shared/ui/EmptyState'
import { ErrorState } from '../../shared/ui/ErrorState'
import { IconButton } from '../../shared/ui/IconButton'
import { LoadingState } from '../../shared/ui/LoadingState'
import { MarkdownView } from '../../shared/ui/MarkdownView'
import type { DshDocState, SkillSelection, SkillTextEntry } from './state'
import type { DshPolicyAction } from './selectors'
import {
  selectDshInvocationLabel,
  selectDshSourceLabel,
  selectPolicyStatusLabel,
} from './selectors'
import { dshSkillLockedLabel } from './sourceLabels'

export interface SkillDetailProps {
  selection: SkillSelection
  plugin: SkillSummary | null
  dsh: DshSkill | null
  pluginText: SkillTextEntry | null
  doc: DshDocState
  shadows: Array<{ name: string; source: string }> | undefined
  catalogStatus: 'idle' | 'loading' | 'ready' | 'error'
  groups: string[]
  scopeKind: 'global' | 'workspace'
  shadowed: boolean
  policyActions: DshPolicyAction[]
  onRetryText: () => void
  onRetryDoc: () => void
  onConfigure: () => void
  onCopyPath: (path: string) => void
  onPolicy: (action: DshPolicyAction) => void
}

function pluginTags(plugin: SkillSummary, scopeKind: 'global' | 'workspace'): string[] {
  const tags = ['插件']
  if (plugin.bundled) tags.push('内置')
  if (plugin.scope === scopeKind) {
    tags.push(scopeKind === 'global' ? '全局定义' : '本层覆盖')
  } else {
    tags.push(scopeKind === 'global' ? '工作区定义' : '继承自全局')
  }
  if (plugin.enabled === false) tags.push('已停用')
  return tags
}

function dshTags(dsh: DshSkill, scopeKind: 'global' | 'workspace', shadowed: boolean): string[] {
  const tags = ['DSH', dsh.origin === 'workspace' ? '工作区' : '全局']
  if (dsh.origin === 'workspace' && scopeKind === 'workspace') tags.push('本层来源')
  if (dsh.disabled) tags.push('已停用')
  if (shadowed) tags.push('被插件遮蔽')
  if (dsh.model && !dsh.user) tags.push('仅模型')
  if (!dsh.model && dsh.user) tags.push('仅用户')
  if (!dsh.model && !dsh.user) tags.push('仅人工')
  return tags
}

function dshMarkdown(detail: DshSkillDetail): string {
  const frontmatter = ['---', 'name: ' + detail.name]
  const description = detail.description.replace(/\s+/g, ' ').trim()
  if (description) frontmatter.push('description: ' + description)
  if (detail.whenToUse)
    frontmatter.push('when-to-use: ' + detail.whenToUse.replace(/\s+/g, ' ').trim())
  if (!detail.model) frontmatter.push('disable-model-invocation: true')
  if (!detail.user) frontmatter.push('user-invocable: false')
  frontmatter.push('---')
  return frontmatter.join('\n') + '\n\n' + (detail.content || '（正文为空）')
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return bytes + ' B'
  return (bytes / 1024).toFixed(1) + ' KB'
}

function shadowNote(
  dsh: DshSkill,
  shadows: Array<{ name: string; source: string }> | undefined,
  catalogStatus: 'idle' | 'loading' | 'ready' | 'error',
) {
  if (!dsh.disabled) return null
  if (shadows?.some((entry) => entry.name === dsh.name)) {
    return <Alert type="success" showIcon title="已确认宿主生成停用影子；模型不可调用。" />
  }
  if (catalogStatus === 'ready') {
    return (
      <Alert
        type="warning"
        showIcon
        title="本次刷新未检测到停用影子"
        description="停用可能不生效，请刷新技能目录或重开会话后复查；本插件不保证该技能绝对不可调用。"
      />
    )
  }
  return (
    <Alert
      type="info"
      showIcon
      title="刷新技能目录后可核对停用影子是否存在"
      description="本插件不保证该技能绝对不可调用。"
    />
  )
}

/** 技能详情：插件技能正文按需加载；DSH 技能展示目录元数据、策略与 SKILL.md。 */
export function SkillDetail({
  selection,
  plugin,
  dsh,
  pluginText,
  doc,
  shadows,
  catalogStatus,
  groups,
  scopeKind,
  shadowed,
  policyActions,
  onRetryText,
  onRetryDoc,
  onConfigure,
  onCopyPath,
  onPolicy,
}: SkillDetailProps) {
  if (selection.kind === 'plugin') {
    if (!plugin) {
      return (
        <EmptyState
          title="该技能已不存在"
          description="它可能已被删除或换了作用域；请从左侧重新选择。"
        />
      )
    }
    const tags = pluginTags(plugin, scopeKind)
    return (
      <div className="csmm-skills-detail">
        <DetailHeader
          title={plugin.label || plugin.name}
          status={
            <Space size={[6, 4]} wrap>
              {tags.map((tag) => (
                <Tag key={tag} color={tag === '已停用' ? 'warning' : undefined}>
                  {tag}
                </Tag>
              ))}
            </Space>
          }
          meta={<Typography.Text type="secondary">{plugin.name}</Typography.Text>}
        />
        <Descriptions className="csmm-skills-facts" size="small" column={1} bordered>
          <Descriptions.Item label="来源">
            {plugin.scope === 'global' ? '全局定义' : '工作区定义'}
          </Descriptions.Item>
          <Descriptions.Item label="位置">
            {plugin.scope === 'global'
              ? 'dsh-csmm store · 全局定义（插件管理，无独立 SKILL.md）'
              : 'dsh-csmm store · 当前工作区定义（插件管理，无独立 SKILL.md）'}
          </Descriptions.Item>
          {plugin.copiedFrom ? (
            <Descriptions.Item label="复制自">
              {`复制自${plugin.copiedFrom.from === 'global' ? '全局' : '工作区'} DSH 技能 ${plugin.copiedFrom.name}`}
              {plugin.copiedFrom.source ? ` · 源 ${plugin.copiedFrom.source}` : ''}
            </Descriptions.Item>
          ) : null}
          <Descriptions.Item label="体积">
            {plugin.tokens} tokens · {formatBytes(plugin.bytes)}
          </Descriptions.Item>
          <Descriptions.Item label="状态">
            {plugin.enabled === false ? '停用' : '启用'}
          </Descriptions.Item>
          <Descriptions.Item label="配置集">
            {groups.length > 0 ? groups.join('、') : '未加入生效配置集'}
          </Descriptions.Item>
          <Descriptions.Item label="调用策略">
            {plugin.model ? '模型可调用' : plugin.user ? '仅用户可用' : '不可调用'}
            {' · '}
            {plugin.user ? '用户可调用' : '不向用户暴露'}
          </Descriptions.Item>
        </Descriptions>
        <div className="csmm-skills-body">
          {!pluginText || pluginText.status === 'loading' || pluginText.status === 'idle' ? (
            <LoadingState label="正在读取技能正文" rows={4} />
          ) : pluginText.status === 'error' ? (
            <ErrorState error={pluginText.error ?? '读取技能正文失败'} onRetry={onRetryText} />
          ) : pluginText.text?.trim() ? (
            <MarkdownView source={pluginText.text} ariaLabel={plugin.name + ' 正文'} />
          ) : (
            <EmptyState title="正文为空" description="该技能没有可显示的正文。" />
          )}
        </div>
        <div className="csmm-skills-footnote">
          <Space wrap>
            <Button onClick={onConfigure}>在配置集中编辑</Button>
            <Typography.Text type="secondary">
              工作区同名定义覆盖全局；停用只影响当前作用域。
            </Typography.Text>
          </Space>
        </div>
      </div>
    )
  }

  if (!dsh) {
    return (
      <EmptyState
        title="该 DSH 技能已不存在"
        description="技能目录可能已变化；请刷新宿主后重新选择。"
      />
    )
  }
  const tags = dshTags(dsh, scopeKind, shadowed)
  const detail = doc.status === 'ready' && doc.name === dsh.name ? doc.detail : null
  return (
    <div className="csmm-skills-detail">
      <DetailHeader
        title={dsh.name}
        status={
          <Space size={[6, 4]} wrap>
            {tags.map((tag) => (
              <Tag key={tag} color={tag === '已停用' ? 'warning' : undefined}>
                {tag}
              </Tag>
            ))}
          </Space>
        }
        meta={<Typography.Text type="secondary">{selectDshSourceLabel(dsh)}</Typography.Text>}
        actions={
          dsh.path ? (
            <IconButton
              label="复制技能路径"
              icon={<CopyOutlined />}
              onClick={() => onCopyPath(dsh.path as string)}
            />
          ) : null
        }
      />
      <Descriptions className="csmm-skills-facts" size="small" column={1} bordered>
        <Descriptions.Item label="来源">{selectDshSourceLabel(dsh)}</Descriptions.Item>
        <Descriptions.Item label="根优先级">
          {dsh.rootPriority} · {dsh.rootLabel}
        </Descriptions.Item>
        <Descriptions.Item label="作用域策略">
          {selectPolicyStatusLabel(dsh, { kind: scopeKind })}
        </Descriptions.Item>
        <Descriptions.Item label="位置">{dsh.path ?? 'DSH 注册表未提供路径'}</Descriptions.Item>
        <Descriptions.Item label="作用域">
          {dsh.origin === 'workspace' ? '当前工作区可见' : '全局可见'}
        </Descriptions.Item>
        <Descriptions.Item label="调用策略">{selectDshInvocationLabel(dsh)}</Descriptions.Item>
        <Descriptions.Item label="说明">{dsh.description || '无描述'}</Descriptions.Item>
        {dsh.whenToUse ? (
          <Descriptions.Item label="何时使用">{dsh.whenToUse}</Descriptions.Item>
        ) : null}
      </Descriptions>

      {shadowNote(dsh, shadows, catalogStatus)}

      <div className="csmm-skills-policy-actions">
        {policyActions.length > 0 ? (
          <Space wrap>
            {policyActions.map((action) => (
              <Button key={action.value} onClick={() => onPolicy(action)}>
                {action.label}
              </Button>
            ))}
          </Space>
        ) : (
          <Typography.Text type="secondary">
            不可停用：{dshSkillLockedLabel(dsh.source)}
          </Typography.Text>
        )}
      </div>

      <div className="csmm-skills-body">
        {doc.status === 'loading' || doc.status === 'idle' ? (
          <LoadingState label="正在读取技能正文" rows={4} />
        ) : doc.status === 'error' ? (
          <ErrorState error={doc.error ?? '读取技能正文失败'} onRetry={onRetryDoc} />
        ) : detail ? (
          <MarkdownView source={dshMarkdown(detail)} ariaLabel={dsh.name + ' SKILL.md'} />
        ) : (
          <EmptyState title="没有读到技能正文" description="宿主返回了空结果；可以重试。" />
        )}
      </div>
    </div>
  )
}

export function skillTitle(
  selection: SkillSelection,
  plugin: SkillSummary | null,
  dsh: DshSkill | null,
): string {
  if (selection.kind === 'plugin') return plugin?.label || plugin?.name || selection.name
  return dsh?.name ?? selection.name
}
