/** 普通消息与可撤销通知的统一入口。 */

import { useMemo, type ReactNode } from 'react'
import { App, Button } from 'antd'

export interface ToastApi {
  success(content: ReactNode): void
  info(content: ReactNode): void
  warning(content: ReactNode): void
  error(content: ReactNode): void
  undo(content: ReactNode, onUndo: () => void): void
  action(content: ReactNode, label: string, onAction: () => void): void
}

/** 普通反馈走 message，需要撤销的反馈走 notification；不直接调用静态方法。 */
export function useToast(): ToastApi {
  const { message, notification } = App.useApp()

  return useMemo<ToastApi>(() => {
    return {
      success: (content) => {
        void message.success(content)
      },
      info: (content) => {
        void message.info(content)
      },
      warning: (content) => {
        void message.warning(content)
      },
      error: (content) => {
        void message.error(content)
      },
      undo: (content, onUndo) => {
        const key = `csmm-undo-${Date.now()}`
        notification.open({
          key,
          title: content,
          duration: 5,
          actions: (
            <Button
              size="small"
              type="link"
              onClick={() => {
                onUndo()
                notification.destroy(key)
              }}
            >
              撤销
            </Button>
          ),
        })
      },
      action: (content, label, onAction) => {
        const key = `csmm-action-${Date.now()}`
        notification.open({
          key,
          title: content,
          duration: 6,
          actions: (
            <Button
              size="small"
              type="link"
              onClick={() => {
                onAction()
                notification.destroy(key)
              }}
            >
              {label}
            </Button>
          ),
        })
      },
    }
  }, [message, notification])
}
