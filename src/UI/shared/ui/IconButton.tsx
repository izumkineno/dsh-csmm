/** 带 aria-label 与 Tooltip 的图标按钮。 */

import type { ReactNode } from 'react'
import { Button, Tooltip } from 'antd'
import type { ButtonProps } from 'antd'

export interface IconButtonProps
  extends Omit<ButtonProps, 'aria-label' | 'children' | 'icon' | 'title'> {
  label: string
  icon: ReactNode
  /** Tooltip 第二行的补充说明；label 始终是第一行。禁止给 Button 传原生 title，否则会叠出第二层系统提示。 */
  hint?: ReactNode
}

/** 图标按钮的唯一入口；label 必填，同时用于 aria-label 与 Tooltip 首行。 */
export function IconButton({ label, icon, hint, type = 'text', ...rest }: IconButtonProps) {
  const tooltipTitle = hint ? (
    <span className="csmm-icon-button-tooltip">
      <span>{label}</span>
      <span className="csmm-icon-button-tooltip-hint">{hint}</span>
    </span>
  ) : (
    label
  )

  return (
    <Tooltip title={tooltipTitle} placement="top">
      <Button {...rest} type={type} icon={icon} aria-label={label} />
    </Tooltip>
  )
}
