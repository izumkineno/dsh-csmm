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
 * Load the DSH skill registry as soon as the shell mounts so the skill tab can
 * show its count before the user visits the skills or groups page. Page-level
 * loaders still own explicit refreshes and retries; this hook only warms the
 * shared catalog once per scope.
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
