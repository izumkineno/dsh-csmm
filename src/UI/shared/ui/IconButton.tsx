/** 带 aria-label 与 Tooltip 的图标按钮。 */

import type { ReactNode } from 'react'
import { Button, Tooltip } from 'antd'
import type { ButtonProps } from 'antd'

export interface IconButtonProps extends Omit<ButtonProps, 'aria-label' | 'children' | 'icon'> {
  label: string
  icon: ReactNode
}

/** 图标按钮的唯一入口；label 必填，同时用于 aria-label 与 Tooltip。 */
export function IconButton({ label, icon, type = 'text', ...rest }: IconButtonProps) {
  return (
    <Tooltip title={label}>
      <Button {...rest} type={type} icon={icon} aria-label={label} />
    </Tooltip>
  )
}
