/** 预览页局部状态。 */

export interface PreviewState {
  expanded: Record<string, boolean>
  showBudget: boolean
}

export function createInitialPreviewState(): PreviewState {
  return { expanded: {}, showBudget: false }
}
