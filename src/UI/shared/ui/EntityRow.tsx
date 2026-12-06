/** 资源列表通用行。 */

import type { ReactNode } from 'react'

export interface EntityRowProps {
  title: ReactNode
  description?: ReactNode
  meta?: ReactNode
  status?: ReactNode
  actions?: ReactNode
  selected?: boolean
  onSelect?: () => void
  className?: string
}

/** 资源列表的通用行：主区域可选中，操作区独立，避免嵌套可交互元素。 */
export function EntityRow({
  title,
  description,
  meta,
  status,
  actions,
  selected = false,
  onSelect,
  className,
}: EntityRowProps) {
  const content = (
    <>
      <span className="csmm-entity-row-title">
        <span>{title}</span>
        {status}
      </span>
      {description ? <span className="csmm-entity-row-description">{description}</span> : null}
      {meta ? <span className="csmm-entity-row-meta">{meta}</span> : null}
    </>
  )

  return (
    <div
      className={['csmm-entity-row', className].filter(Boolean).join(' ')}
      data-selected={selected ? 'true' : undefined}
    >
      {onSelect ? (
        <button
          type="button"
          className="csmm-entity-row-main"
          aria-pressed={selected}
          onClick={onSelect}
        >
          {content}
        </button>
      ) : (
        <div className="csmm-entity-row-main">{content}</div>
      )}
      {actions ? <div className="csmm-entity-row-actions">{actions}</div> : null}
    </div>
  )
}
