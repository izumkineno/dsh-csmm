/** DSH 项目技能源编辑器：草稿、CAS 保存与冲突恢复。 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, Button, Input, Space, Tag, Typography } from 'antd'
import type { DshSkillDetail, Scope } from '../../../shared/types'
import { MAX_SKILL_TEXT_BYTES, byteLengthUtf8 } from '../../../shared/skillMarkdown'
import { useCopy } from '../../shared/hooks/useCopy'
import { useRegisterDirty } from '../../app/DirtyState'
import { useConfirm } from '../../shared/hooks/useConfirm'
import { useToast } from '../../shared/hooks/useToast'
import { formatHostError } from '../../shared/lib/errors'
import { usePanelHost } from '../../app/PanelHostProvider'
import { SkillBackups } from './SkillBackups'

type SourceStatus = 'idle' | 'loading' | 'ready' | 'saving' | 'saved' | 'error' | 'conflict'

const STATUS_LABEL: Record<SourceStatus, string> = {
  idle: '等待读取',
  loading: '正在读取源文件',
  ready: '已读取源文件',
  saving: '正在保存',
  saved: '已保存',
  error: '读取或保存失败',
  conflict: '源文件已在磁盘上变化',
}

const STATUS_COLOR: Record<SourceStatus, string | undefined> = {
  idle: undefined,
  loading: 'processing',
  ready: 'success',
  saving: 'processing',
  saved: 'success',
  error: 'error',
  conflict: 'warning',
}

export interface SkillSourceEditorProps {
  detail: DshSkillDetail
  scope: Scope
  /** 当前工作区是否受信任；不传时按受信任处理。 */
  workspaceTrusted?: boolean
  /** 保存或重新载入后的最新 detail，调用方应回写 dshDoc。 */
  onDetailChange?: (detail: DshSkillDetail) => void
  /** 全局来源的复制入口；未提供时不显示。 */
  onCopyToWorkspace?: () => void
  copyingToWorkspace?: boolean
}

function errorCode(error: unknown): string | null {
  if (error && typeof error === 'object') {
    const code = (error as { code?: unknown }).code
    if (typeof code === 'string' && code.trim()) return code.trim()
  }
  const message = errorMessage(error)
  const match = /\b(E_[A-Z][A-Z0-9_]*)\b/.exec(message)
  return match ? match[1] : null
}

function errorMessage(error: unknown): string {
  if (typeof error === 'string') return error
  if (error && typeof error === 'object') {
    const message = (error as { message?: unknown }).message
    if (typeof message === 'string') return message
  }
  return error == null ? '' : String(error)
}

function readOnlyReason(
  detail: DshSkillDetail,
  scope: Scope,
  workspaceTrusted: boolean | undefined,
): string {
  if (scope.kind === 'global') {
    return '当前是全局作用域；切换到目标工作区作用域后，才能编辑该工作区的项目 .dsh 技能源文件。'
  }
  if (workspaceTrusted === false) return '当前工作区未受信任，不能读取或保存源文件。'
  if (detail.origin === 'global') {
    return '该技能来自全局或用户级来源，不能直接编辑；复制到工作区形成副本后再修改。'
  }
  if (detail.source === 'project-agents') {
    return '项目 .agents 技能由 Git 仓库管理，插件只读，不能在此改写源文件。'
  }
  if (detail.source !== 'project-dsh') return '该来源没有可受控编辑的 SKILL.md 源文件。'
  if (detail.raw === undefined || !detail.sha256 || !detail.path) {
    return '宿主没有返回可编辑的 SKILL.md 原文、路径或 SHA-256，无法安全保存。'
  }
  return '该来源不可直接编辑。'
}

/** DSH 工作区项目技能源文件编辑器：本地草稿、CAS 保存、冲突保留与重新载入。 */
export function SkillSourceEditor({
  detail,
  scope,
  workspaceTrusted,
  onDetailChange,
  onCopyToWorkspace,
  copyingToWorkspace = false,
}: SkillSourceEditorProps) {
  const host = usePanelHost()
  const toast = useToast()
  const copy = useCopy()
  const confirm = useConfirm()
  const [current, setCurrent] = useState<DshSkillDetail>(detail)
  const [raw, setRaw] = useState(detail.raw ?? '')
  const [status, setStatus] = useState<SourceStatus>(detail.raw === undefined ? 'idle' : 'ready')
  const [error, setError] = useState<string | null>(null)
  const [conflictSha, setConflictSha] = useState<string | null>(null)
  const alive = useRef(true)

  useEffect(() => {
    return () => {
      alive.current = false
    }
  }, [])

  const editable =
    scope.kind === 'workspace' &&
    workspaceTrusted !== false &&
    detail.origin === 'workspace' &&
    detail.source === 'project-dsh' &&
    detail.raw !== undefined &&
    Boolean(detail.sha256) &&
    Boolean(detail.path)
  const hasRaw = current.raw !== undefined
  const dirty = hasRaw && raw !== current.raw
  useRegisterDirty('skill-source:' + detail.name, dirty)
  const busy = status === 'loading' || status === 'saving'
  const reason = readOnlyReason(detail, scope, workspaceTrusted)

  const adopt = useCallback(
    (next: DshSkillDetail) => {
      setCurrent(next)
      setRaw(next.raw ?? '')
      onDetailChange?.(next)
    },
    [onDetailChange],
  )

  const handleRestored = useCallback(
    (next: DshSkillDetail) => {
      adopt(next)
      setStatus('saved')
      setError(null)
      setConflictSha(null)
    },
    [adopt],
  )

  const save = useCallback(async () => {
    if (!editable || !dirty || status === 'saving' || !current.sha256) return
    if (!raw.trim()) {
      setStatus('error')
      setError('源文件正文不能为空')
      toast.error('源文件正文不能为空')
      return
    }
    const bytes = byteLengthUtf8(raw)
    if (bytes > MAX_SKILL_TEXT_BYTES) {
      const message = '源文件超过 ' + MAX_SKILL_TEXT_BYTES.toLocaleString() + ' 字节，未保存'
      setStatus('error')
      setError(message)
      toast.error(message)
      return
    }
    setStatus('saving')
    setError(null)
    setConflictSha(null)
    try {
      const saved = await host.saveDshSkillSource(current.name, raw, current.sha256, scope)
      if (!alive.current) return
      const next: DshSkillDetail = { ...current, path: saved.path, raw, sha256: saved.sha256 }
      adopt(next)
      setStatus('saved')
      toast.success('源文件已保存；当前会话已加载的正文不会自动刷新，重开会话后读取新正文')
    } catch (caught) {
      if (!alive.current) return
      if (errorCode(caught) === 'E_SKILL_CONFLICT') {
        const sha = /([0-9a-f]{64})/i.exec(errorMessage(caught))?.[1] ?? current.sha256
        setStatus('conflict')
        setConflictSha(sha)
        setError(null)
        toast.warning('源文件已在磁盘上变化；已保留本地文本，请重新载入最新版本')
        return
      }
      const message = formatHostError(caught)
      setStatus('error')
      setError(message)
      toast.error('保存源文件失败：' + message)
    }
  }, [adopt, current, dirty, editable, host, raw, scope, status, toast])

  useEffect(() => {
    if (!editable) return
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        void save()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editable, save])

  const reload = useCallback(async () => {
    setStatus('loading')
    setError(null)
    try {
      const result = await host.getDshSkill(current.name, scope)
      if (!alive.current) return
      if (!result.skill) {
        const message = formatHostError(result.errors[0] ?? '宿主没有返回该技能的源文件')
        setStatus('error')
        setError(message)
        toast.error('重新载入失败：' + message)
        return
      }
      const next = result.skill
      adopt(next)
      setStatus(next.raw === undefined ? 'idle' : 'ready')
      setConflictSha(null)
      toast.success('已重新载入磁盘上的最新源文件')
    } catch (caught) {
      if (!alive.current) return
      const message = formatHostError(caught)
      setStatus('error')
      setError(message)
      toast.error('重新载入失败：' + message)
    }
  }, [adopt, current.name, host, scope, toast])

  const requestReload = useCallback(async () => {
    if (!dirty) {
      await reload()
      return
    }
    const ok = await confirm({
      title: '重新载入会丢弃未保存的编辑',
      content: '编辑器中尚未保存的内容会被磁盘上的最新版本替换。需要保留时，请先复制我的版本。',
      okText: '确认重新载入',
      danger: true,
    })
    if (ok) await reload()
  }, [confirm, dirty, reload])

  const copyMine = async () => {
    const ok = await copy(raw)
    if (ok) toast.success('已复制我的版本')
    else toast.error('复制失败，请手动选中文本复制')
  }

  return (
    <div className="csmm-skill-source" data-dshsource-status={status}>
      <div className="csmm-skill-source-toolbar">
        <Typography.Text type="secondary" ellipsis={{ tooltip: current.path ?? '' }}>
          {current.path ?? '（源文件路径不可用）'}
        </Typography.Text>
        <Space size={8} wrap>
          <Tag color={STATUS_COLOR[status]}>{STATUS_LABEL[status]}</Tag>
          <Typography.Text type="secondary" className="csmm-skill-source-sha">
            SHA {current.sha256 ? current.sha256.slice(0, 12) : '—'}
          </Typography.Text>
          {editable ? (
            <>
              <Button disabled={busy} onClick={() => void requestReload()}>
                重新载入
              </Button>
              <Button
                type="primary"
                disabled={!dirty || busy || status === 'conflict'}
                loading={status === 'saving'}
                onClick={() => void save()}
              >
                保存源文件
              </Button>
            </>
          ) : null}
        </Space>
      </div>

      {status === 'conflict' ? (
        <Alert
          type="warning"
          showIcon
          title={
            '源文件已被其他操作修改' +
            (conflictSha ? '（当前 ' + conflictSha.slice(0, 12) + '…）' : '')
          }
          description="为避免覆盖，请先重新载入最新版本；编辑器中的本地文本已保留，可先复制。"
          action={
            <Space>
              <Button size="small" onClick={() => void copyMine()}>
                复制我的版本
              </Button>
              <Button size="small" onClick={() => void requestReload()}>
                重新载入最新
              </Button>
            </Space>
          }
        />
      ) : null}

      {status === 'error' && error ? <Alert type="error" showIcon title={error} /> : null}

      {editable ? (
        <>
          <Input.TextArea
            aria-label="SKILL.md 源文件"
            className="csmm-skill-source-text"
            value={raw}
            readOnly={busy}
            spellCheck={false}
            autoSize={{ minRows: 16, maxRows: 32 }}
            onChange={(event) => {
              setRaw(event.target.value)
              if (status === 'saved' || status === 'error') setStatus('ready')
              setError(null)
            }}
          />
          <Typography.Text type="secondary">
            保存前会做 SHA-256 并发校验并备份旧文件；当前会话已加载的正文不会自动刷新。
          </Typography.Text>
        </>
      ) : (
        <>
          <Alert
            type="info"
            showIcon
            title="源文件只读"
            description={reason}
            action={
              onCopyToWorkspace ? (
                <Button
                  size="small"
                  loading={copyingToWorkspace}
                  disabled={copyingToWorkspace}
                  onClick={onCopyToWorkspace}
                >
                  复制到工作区并编辑
                </Button>
              ) : undefined
            }
          />
          {current.raw !== undefined ? (
            <pre className="csmm-skill-source-readonly">{current.raw}</pre>
          ) : null}
        </>
      )}

      <SkillBackups
        detail={current}
        scope={scope}
        workspaceTrusted={workspaceTrusted}
        onRestored={handleRestored}
      />
    </div>
  )
}
