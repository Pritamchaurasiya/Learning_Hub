import { useCallback } from 'react'
import { flushSync } from 'react-dom'
import { useNavigate, type NavigateOptions, type To } from 'react-router-dom'

type ViewTransitionDocument = Document & {
  startViewTransition?: (updateCallback: () => void | Promise<void>) => {
    finished: Promise<void>
  }
}

export interface ViewTransitionNavigateOptions extends NavigateOptions {
  /** Optional shared `view-transition-name` applied from source to destination heading/target. */
  transitionName?: string
  /** Optional CSS selector for the destination element to morph into and focus. */
  focusSelector?: string
  /** Optional clicked element initiating the transition. */
  transitionSource?: HTMLElement | null
}

function findDestinationTarget(focusSelector?: string): HTMLElement | null {
  if (typeof document === 'undefined') return null
  return (
    (focusSelector ? document.querySelector<HTMLElement>(focusSelector) : null) ??
    document.querySelector<HTMLElement>('main h1, #main-content h1') ??
    document.querySelector<HTMLElement>('#main-content')
  )
}

function routeFocus(focusSelector?: string): void {
  const focusTarget = () => {
    const target = findDestinationTarget(focusSelector)
    if (!target) return
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1')
    target.focus({ preventScroll: true })
  }

  if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    window.requestAnimationFrame(focusTarget)
  } else {
    queueMicrotask(focusTarget)
  }
}

/**
 * Progressive-enhancement wrapper around React Router `useNavigate` using the
 * Same-Document View Transitions API, with synchronous `flushSync` commits,
 * unique `view-transition-name` pairing/cleanup, and mandatory accessibility
 * focus routing to `focusSelector`, the updated heading, or `#main-content`.
 */
export function useViewTransitionNavigate() {
  const navigate = useNavigate()

  return useCallback(
    (to: To, options?: ViewTransitionNavigateOptions) => {
      const { transitionName, focusSelector, transitionSource, ...navOptions } = options ?? {}
      const cleanName = typeof transitionName === 'string' ? transitionName.trim() : ''

      if (typeof document === 'undefined') {
        void navigate(to, navOptions)
        return
      }

      const doc = document as ViewTransitionDocument
      const prefersReduced =
        typeof window !== 'undefined' &&
        Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)

      if (!doc.startViewTransition || prefersReduced) {
        void navigate(to, navOptions)
        routeFocus(focusSelector)
        return
      }

      const sourceEl = transitionSource ?? null
      const prevSourceName = sourceEl && cleanName ? sourceEl.style.viewTransitionName : ''
      let destinationEl: HTMLElement | null = null
      let prevDestinationName = ''
      let cleaned = false

      const cleanupNames = () => {
        if (cleaned) return
        cleaned = true
        if (sourceEl && cleanName) {
          sourceEl.style.viewTransitionName = prevSourceName
        }
        if (destinationEl && cleanName && destinationEl !== sourceEl) {
          destinationEl.style.viewTransitionName = prevDestinationName
        }
      }

      if (sourceEl && cleanName) {
        sourceEl.style.viewTransitionName = cleanName
      }

      try {
        const transition = doc.startViewTransition(() => {
          flushSync(() => {
            void navigate(to, { ...navOptions, flushSync: true })
          })

          destinationEl = findDestinationTarget(focusSelector)
          if (cleanName && destinationEl) {
            // Ensure two connected elements never share the same view-transition-name
            // simultaneously, which causes the browser to abort the transition.
            if (sourceEl && sourceEl !== destinationEl && sourceEl.isConnected) {
              sourceEl.style.viewTransitionName = ''
            }
            if (destinationEl !== sourceEl) {
              prevDestinationName = destinationEl.style.viewTransitionName
              destinationEl.style.viewTransitionName = cleanName
            }
          }
        })

        if (transition?.finished) {
          void transition.finished
            .catch(() => undefined)
            .finally(() => {
              cleanupNames()
              routeFocus(focusSelector)
            })
        } else {
          cleanupNames()
          routeFocus(focusSelector)
        }
      } catch {
        cleanupNames()
        void navigate(to, navOptions)
        routeFocus(focusSelector)
      }
    },
    [navigate]
  )
}
