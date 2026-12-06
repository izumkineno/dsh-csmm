/** 统一确认弹窗入口。 */

import { useCallback, type ReactNode } from 'react'
import { App } from 'antd'
import { useRootContainer } from '../../theme/ThemeBridge'

export interface ConfirmOptions {
  title: ReactNode
  content?: ReactNode
  danger?: boolean
  okText?: string
  cancelText?: string
}

export type Confirm = (options: ConfirmOptions) => Promise<boolean>

/** 统一确认入口：始终使用 App 上下文里的 modal，保证主题与容器一致。 */
export function useConfirm(): Confirm {
  const { modal } = App.useApp()
  const root = useRootContainer()

  return useCallback<Confirm>(
    (options) =>
      new Promise<boolean>((resolve) => {
        let settled = false
        const finish = (value: boolean) => {
          if (settled) return
          settled = true
          resolve(value)
        }

        modal.confirm({
          title: options.title,
          content: options.content,
          centered: true,
          mask: { closable: false },
          getContainer: () => root ?? document.body,
          okText: options.okText ?? '确定',
          cancelText: options.cancelText ?? '取消',
          okButtonProps: options.danger ? { danger: true } : undefined,
          onOk: () => finish(true),
          onCancel: () => finish(false),
          afterClose: () => finish(false),
        })
      }),
    [modal, root],
  )
}
