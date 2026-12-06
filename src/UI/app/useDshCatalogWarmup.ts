/** 挂载时预热 DSH 技能目录，供页签计数使用。 */

import { useEffect, useRef } from 'react'
import type { Scope } from '../../shared/types'
import { formatHostError } from '../shared/lib/errors'
import type { PanelHost } from '../data/host'
import { usePanelHost } from './PanelHostProvider'
import { useDispatch } from './state/DispatchContext'
import { useSessionSelector } from './state/StateContext'
import { selectScope } from './state/selectors'

function keyOf(scope: Scope): string {
  return scope.kind === 'workspace' ? `workspace:${scope.id ?? ''}` : 'global'
}

/**
 * Shell 挂载后立即加载 DSH 技能注册表，使技能页签在用户访问技能或配置集页
 * 之前就能显示计数。页面级加载器仍负责显式刷新与重试；本 Hook 只按作用域
 * 预热共享目录一次。
 */
export function useDshCatalogWarmup(): void {
  const host = usePanelHost()
  const dispatch = useDispatch()
  const scope = useSessionSelector(selectScope)
  const scopeKey = keyOf(scope)
  const latest = useRef<{ host: PanelHost; scope: Scope; dispatch: typeof dispatch }>({
    host,
    scope,
    dispatch,
  })
  const request = useRef(0)

  useEffect(() => {
    latest.current = { host, scope, dispatch }
  }, [dispatch, host, scope])

  useEffect(() => {
    const id = ++request.current
    const current = latest.current
    current.dispatch({ type: 'skills/dshLoading' })
    void current.host
      .listDshSkills(current.scope)
      .then((result) => {
        if (request.current !== id) return
        latest.current.dispatch({ type: 'skills/dshLoaded', result })
      })
      .catch((error: unknown) => {
        if (request.current !== id) return
        latest.current.dispatch({ type: 'skills/dshFailed', error: formatHostError(error) })
      })
    return () => {
      request.current += 1
    }
  }, [scopeKey])
}
