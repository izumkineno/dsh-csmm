/** 存储锁诊断：只读检查、刷新与清理残留锁。 */

import { useCallback, useEffect, useState } from 'react'
import { Alert, Button, Modal, Space, Table, Typography } from 'antd'
import type { TableProps } from 'antd'
import type { Scope, StoreLockInspection, StoreLockStatus } from '../../../shared/types'
import { formatHostError } from '../../shared/lib/errors'
import { useConfirm } from '../../shared/hooks/useConfirm'
import { useToast } from '../../shared/hooks/useToast'
import { usePanelHost } from '../../app/PanelHostProvider'
import { useSession } from '../../app/state/StateContext'

const STATUS_LABEL: Record<StoreLockStatus, string> = {
  absent: '无锁文件',
  held: '持有中',
  stale: '残留',
  corrupt: '损坏',
}

function formatTime(value?: string | number): string {
  if (value === undefined || value === null || value === '') return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString('zh-CN')
}

export interface StoreLocksModalProps {
  open: boolean
  scope: Scope
  onClose(): void
}

/** 存储锁诊断：只读检查、刷新与清理可移除的残留锁。 */
export function StoreLocksModal({ open, scope, onClose }: StoreLocksModalProps) {
  const host = usePanelHost()
  const session = useSession()
  const confirm = useConfirm()
  const toast = useToast()
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [locks, setLocks] = useState<StoreLockInspection[]>([])
  const [error, setError] = useState<string | null>(null)
  const [clearing, setClearing] = useState<string | null>(null)

  const load = useCallback(async () => {
    setStatus('loading')
    setError(null)
    try {
      if (typeof host.listStoreLocks !== 'function') {
        throw new Error('宿主未提供存储锁诊断接口')
      }
      const result = await host.listStoreLocks(scope)
      setLocks(result)
      setStatus('ready')
    } catch (failure) {
      setError(formatHostError(failure))
      setStatus('error')
    }
  }, [host, scope])

  useEffect(() => {
    if (!open) return
    void load()
  }, [open, load])

  const clearLock = async (lock: StoreLockInspection) => {
    const confirmed = await confirm({
      title: '确认删除这个残留锁？',
      content: '删除后下一次保存会重新获取锁。',
      danger: true,
      okText: '确认删除',
    })
    if (!confirmed) return
    setClearing(lock.path)
    try {
      if (typeof host.clearStoreLock !== 'function') {
        throw new Error('宿主未提供存储锁清理接口')
      }
      const result = await host.clearStoreLock(lock.kind, lock.id, lock.fingerprint)
      toast.success(result.cleared ? '已清理残留存储锁' : '锁文件已不存在，未做修改')
      await load()
    } catch (failure) {
      toast.error('清理存储锁失败：' + formatHostError(failure))
    } finally {
      setClearing(null)
    }
  }

  const columns: TableProps<StoreLockInspection>['columns'] = [
    {
      title: '作用域',
      dataIndex: 'kind',
      width: 130,
      render: (_value, lock) => {
        if (lock.kind === 'global') return '全局'
        const title = session.workspaces.find((workspace) => workspace.id === lock.id)?.title
        return '工作区 ' + (title ?? lock.id ?? '')
      },
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 96,
      render: (value: StoreLockStatus) => STATUS_LABEL[value] ?? value,
    },
    {
      title: '路径',
      dataIndex: 'path',
      ellipsis: true,
    },
    {
      title: 'PID',
      dataIndex: 'pid',
      width: 80,
      render: (value?: number) => value ?? '—',
    },
    {
      title: '创建时间',
      dataIndex: 'createdAt',
      width: 170,
      render: (value?: string) => formatTime(value),
    },
    {
      title: '修改时间',
      dataIndex: 'mtimeMs',
      width: 170,
      render: (value: number) => formatTime(value),
    },
    {
      title: '大小',
      dataIndex: 'size',
      width: 88,
      render: (value: number) => value + ' B',
    },
    {
      title: '说明',
      dataIndex: 'reason',
      ellipsis: true,
    },
    {
      title: '操作',
      key: 'actions',
      width: 130,
      render: (_value, lock) =>
        lock.removable ? (
          <Button
            size="small"
            loading={clearing === lock.path}
            onClick={() => void clearLock(lock)}
          >
            清理残留锁
          </Button>
        ) : null,
    },
  ]

  return (
    <Modal
      open={open}
      title="存储锁诊断"
      width={980}
      onCancel={onClose}
      footer={
        <Space>
          <Button onClick={() => void load()} loading={status === 'loading'}>
            刷新
          </Button>
          <Button onClick={onClose}>关闭</Button>
        </Space>
      }
    >
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <Typography.Text type="secondary">
          只读检查当前 store 的锁文件；残留锁可以清理，持有中的锁不会提供清理入口。
        </Typography.Text>
        <Alert
          type="info"
          showIcon
          title="持有中的锁需要人工确认"
          description="「持有中」表示锁文件属于一个仍存活的进程。请先确认对应 DSH 进程已经退出，再按表中「路径」手动删除该 .lock 文件；插件不会强制解锁存活进程的锁。"
        />
        {error ? <Alert type="error" showIcon title={error} /> : null}
        <Table
          size="small"
          rowKey="path"
          loading={status === 'loading'}
          dataSource={locks}
          columns={columns}
          pagination={false}
          scroll={{ x: 1100 }}
          locale={{ emptyText: '没有锁文件记录' }}
        />
      </Space>
    </Modal>
  )
}
