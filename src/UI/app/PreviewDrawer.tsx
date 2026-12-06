/** 上下文预览抽屉的薄封装。 */

import type { ReactNode } from 'react'
import { PanelDrawer } from '../shared/ui/PanelDrawer'

export interface PreviewDrawerProps {
  open: boolean
  onClose: () => void
  children: ReactNode
  title?: ReactNode
  size?: number | string
}

/** 预览抽屉：宽窄共用，只组合 PanelDrawer，不放预览业务。 */
export function PreviewDrawer({
  open,
  onClose,
  children,
  title = '上下文预览',
  size = 360,
}: PreviewDrawerProps) {
  return (
    <PanelDrawer
      open={open}
      onClose={onClose}
      title={title}
      size={size}
      className="csmm-preview-drawer"
    >
      {children}
    </PanelDrawer>
  )
}
