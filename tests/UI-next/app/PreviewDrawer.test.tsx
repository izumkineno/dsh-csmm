import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { PreviewDrawer } from '../../../src/UI-next/app/PreviewDrawer'
import { ThemeBridge } from '../../../src/UI-next/theme/ThemeBridge'

describe('PreviewDrawer', () => {
  it('composes PanelDrawer with a preview title and content', () => {
    const onClose = vi.fn()
    render(
      <ThemeBridge>
        <PreviewDrawer open onClose={onClose}>
          <div>预览内容</div>
        </PreviewDrawer>
      </ThemeBridge>,
    )

    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText('上下文预览')).toBeInTheDocument()
    expect(screen.getByText('预览内容')).toBeInTheDocument()
    expect(document.querySelector('.csmm-preview-drawer')).not.toBeNull()
  })
})
