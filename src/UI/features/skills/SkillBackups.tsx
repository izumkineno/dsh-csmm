/** DSH 项目技能源文件备份的读取与恢复。 */

import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Table, Typography } from 'antd'
import type { TableProps } from 'antd'
import type { DshSkillDetail, Scope, SkillSourceBackup } from '../../../shared/types'
import { usePanelHost } from '../../app/PanelHostProvider'
import { useConfirm } from '../../shared/hooks/useConfirm'
import { useToast } from '../../shared/hooks/useToast'
import { formatHostError } from '../../shared/lib/errors'

export interface SkillBackupsProps {
  detail: DshSkillDetail
  scope: Scope
  /** 当前工作区是否受信任；不传时按受信任处理。 */
  workspaceTrusted?: boolean
  /** 恢复成功后的最新 detail，调用方应回写编辑器与 dshDoc。 */
  onRestored?: (detail: DshSkillDetail) => void
}

type BackupList =
  | {
      key: string
      status: 'ready'
      backups: SkillSourceBackup[]
      errors: string[]
    }
  | { key: string; status: 'error'; error: string }

function scopeKeyOf(scope: Scope): string {
  return scope.kind === 'workspace' ? 'workspace:' + (scope.id ?? '') : 'global'
}

function formatTime(value: string): string {
  const time = new Date(value)
  if (Number.isNaN(time.getTime())) return value || '—'
  const pad = (input: number) => String(input).padStart(2, '0')
  return (
    time.getFullYear() +
    '-' +
    pad(time.getMonth() + 1) +
    '-' +
    pad(time.getDate()) +
    ' ' +
    pad(time.getHours()) +
    ':' +
    pad(time.getMinutes()) +
    ':' +
    pad(time.getSeconds())
  )
}

function readOnlyText(
  detail: DshSkillDetail,
  scope: Scope,
  workspaceTrusted: boolean | undefined,
): string {
  if (scope.kind === 'global') {
    return '历史版本只在工作区技能上可用；切换到目标工作区作用域后查看。'
  }
  if (workspaceTrusted === false) return '当前工作区未受信任，不能读取或恢复历史版本。'
  if (detail.origin !== 'workspace' || detail.source !== 'project-dsh') {
    return '该来源没有可恢复的历史版本；只有工作区 project .dsh 技能源文件会在保存时写入备份。'
  }
  return '宿主没有返回源文件路径或 SHA-256，无法安全恢复历史版本。'
}

/** DSH 项目技能源文件的历史备份：读取、二次确认与恢复。 */
export function SkillBackups({ detail, scope, workspaceTrusted, onRestored }: SkillBackupsProps) {
  const host = usePanelHost()
  const toast = useToast()
  const confirm = useConfirm()
  const [refreshKey, setRefreshKey] = useState(0)
  const [list, setList] = useState<BackupList | null>(null)
  const [restoring, setRestoring] = useState<{ key: string; file: string } | null>(null)
  const [restoreError, setRestoreError] = useState<{ key: string; message: string } | null>(null)
  const generationRef = useRef(0)
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const eligible =
    scope.kind === 'workspace' &&
    Boolean(scope.id) &&
    workspaceTrusted !== false &&
    detail.origin === 'workspace' &&
    detail.source === 'project-dsh' &&
    Boolean(detail.path) &&
    Boolean(detail.sha256)
  const key = scopeKeyOf(scope) + ':' + detail.name + ':' + refreshKey
  const loading = eligible && (!list || list.key !== key)
  const currentList = list && list.key === key ? list : null
  const activeRestoring = restoring && restoring.key === key ? restoring.file : null
  const activeRestoreError = restoreError && restoreError.key === key ? restoreError.message : null

  useEffect(() => {
    if (!eligible) return
    let cancelled = false
    const generation = ++generationRef.current
    void (async () => {
      try {
        const result = await host.listDshSkillBackups(detail.name, scope)
        if (cancelled || generation !== generationRef.current) return
        setList({ key, status: 'ready', backups: result.backups, errors: result.errors })
      } catch (caught) {
        if (cancelled || generation !== generationRef.current) return
        setList({ key, status: 'error', error: formatHostError(caught) })
      }
    })()
    return () => {
      cancelled = true
      if (generationRef.current === generation) generationRef.current += 1
    }
  }, [detail.name, eligible, host, key, scope])

  const restore = async (backup: SkillSourceBackup) => {
    if (!detail.sha256 || activeRestoring) return
    const generation = generationRef.current
    const ok = await confirm({
      title: '恢复历史版本',
      content:
        '将用历史版本 ' +
        backup.file +
        ' 覆盖当前源文件；若内容不同，当前内容会先写成新的历史版本。',
      okText: '确认恢复',
      cancelText: '取消',
      danger: true,
    })
    if (!ok || !alive.current || generation !== generationRef.current) return
    setRestoring({ key, file: backup.file })
    setRestoreError(null)
    try {
      const result = await host.restoreDshSkillBackup(
        detail.name,
        backup.file,
        detail.sha256,
        scope,
      )
      if (!alive.current || generation !== generationRef.current) return
      onRestored?.({ ...detail, raw: result.text, sha256: result.sha256, path: result.path })
      toast.success('已恢复历史版本；当前会话已加载的正文不会自动刷新，重开会话后读取新正文')
      setRefreshKey((value) => value + 1)
    } catch (caught) {
      if (!alive.current || generation !== generationRef.current) return
      const message = formatHostError(caught)
      setRestoreError({ key, message })
      toast.error('恢复历史版本失败：' + message)
    } finally {
      setRestoring((current) => (current && current.key === key ? null : current))
    }
  }

  const columns: TableProps<SkillSourceBackup>['columns'] = [
    {
      title: '时间',
      dataIndex: 'modifiedAt',
      key: 'modifiedAt',
      width: 190,
      render: (value: string) => formatTime(value),
    },
    {
      title: '大小',
      dataIndex: 'bytes',
      key: 'bytes',
      width: 100,
      render: (value: number) => value + ' B',
    },
    {
      title: 'SHA-256',
      dataIndex: 'contentSha256Prefix',
      key: 'contentSha256Prefix',
      width: 130,
      render: (value: string) => <Typography.Text code>{value}…</Typography.Text>,
    },
    {
      title: '操作',
      key: 'action',
      width: 110,
      render: (_, backup) => (
        <Button
          size="small"
          danger
          loading={activeRestoring === backup.file}
          disabled={activeRestoring !== null}
          onClick={() => void restore(backup)}
        >
          恢复
        </Button>
      ),
    },
  ]

  return (
    <section className="csmm-skill-backups" aria-label="历史版本">
      <div className="csmm-skill-backups-header">
        <Typography.Text strong>历史版本</Typography.Text>
        {eligible ? (
          <Button
            size="small"
            disabled={loading || activeRestoring !== null}
            onClick={() => setRefreshKey((value) => value + 1)}
          >
            刷新
          </Button>
        ) : null}
      </div>

      {!eligible ? (
        <Alert
          type="info"
          showIcon
          title="历史版本只读"
          description={readOnlyText(detail, scope, workspaceTrusted)}
        />
      ) : null}

      {eligible && currentList?.status === 'error' ? (
        <Alert
          type="error"
          showIcon
          title={'读取历史版本失败：' + currentList.error}
          action={
            <Button size="small" onClick={() => setRefreshKey((value) => value + 1)}>
              重试
            </Button>
          }
        />
      ) : null}

      {eligible && currentList?.status === 'ready' && currentList.errors.length > 0 ? (
        <Alert
          type="warning"
          showIcon
          title={'部分历史版本不可读：' + currentList.errors.join('；')}
        />
      ) : null}

      {eligible && activeRestoreError ? (
        <Alert type="error" showIcon title={'恢复历史版本失败：' + activeRestoreError} />
      ) : null}

      {eligible ? (
        <Table
          size="small"
          rowKey="file"
          columns={columns}
          dataSource={currentList?.status === 'ready' ? currentList.backups : []}
          loading={loading}
          pagination={false}
          scroll={{ x: 560 }}
          locale={{
            emptyText: loading
              ? '正在读取历史版本…'
              : '还没有历史版本；保存源文件后旧版本会出现在这里。',
          }}
        />
      ) : null}

      {eligible && currentList?.status === 'ready' && currentList.backups.length > 0 ? (
        <Typography.Text type="secondary">
          恢复会用历史版本覆盖当前源文件；若内容不同，当前内容会先写成新的历史版本。
        </Typography.Text>
      ) : null}
    </section>
  )
}
