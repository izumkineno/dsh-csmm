import type { Actions } from '../../contracts'
import type { ActionContext } from '../action-context'

export function createToastActions(ctx: ActionContext): Pick<Actions, 'removeToast' | 'runToastUndo'> {
  const { mutate, toast } = ctx
  return {
    removeToast(id) { mutate((s) => { s.toasts = s.toasts.filter((t) => t.id !== id) }) },
    async runToastUndo(t) {
      if (!t.undo) return
      try {
        await t.undo()
      } catch (err: unknown) {
        // 反向写没有落盘：保留 toast，让用户还能重试或看到失败原因。
        toast('撤销失败：' + (err instanceof Error ? err.message : String(err)))
        return
      }
      mutate((s) => { s.toasts = s.toasts.filter((x) => x.id !== t.id) })
    },
  }
}
