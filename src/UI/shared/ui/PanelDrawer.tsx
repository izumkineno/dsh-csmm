/** 面板内统一抽屉原语。 */

import { useEffect, type ReactNode } from 'react'
import { Drawer } from 'antd'
import type { DrawerProps } from 'antd'
import { useRootContainer } from '../../theme/ThemeBridge'

export interface PanelDrawerProps {
  open: boolean
  title: ReactNode
  onClose: () => void
  children: ReactNode
  size?: DrawerProps['size']
  placement?: DrawerProps['placement']
  className?: string
  extra?: ReactNode
}

/** 面板内统一的抽屉原语；焦点与 Escape 交给 antd Drawer，滚动锁住面板根容器。 */
export function PanelDrawer({
  open,
  title,
  onClose,
  children,
  size = 360,
  placement = 'right',
  className,
  extra,
}: PanelDrawerProps) {
  const root = useRootContainer()

  useEffect(() => {
    if (!open) return
    const element = document.querySelector<HTMLElement>('.csmm-root')
    if (!element) return
    const previous = element.style.overflow
    element.style.overflow = 'hidden'
    return () => {
      element.style.overflow = previous
    }
  }, [open])

  return (
    <Drawer
      open={open}
      title={title}
      onClose={onClose}
      size={size}
      placement={placement}
      getContainer={root ?? undefined}
      rootClassName={['csmm-panel-drawer', className].filter(Boolean).join(' ')}
      extra={extra}
    >
      {children}
    </Drawer>
  )
}
