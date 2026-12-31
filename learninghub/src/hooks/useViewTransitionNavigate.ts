import { useCallback } from 'react'
import { useNavigate, type NavigateOptions, type To } from 'react-router-dom'

type ViewTransitionDocument = Document & {
  startViewTransition?: (updateCallback: () => void | Promise<void>) => {
    finished: Promise<void>
  }
}

/**
 * Progressive-enhancement wrapper around React Router `useNavigate` using the
 * Same-Document View Transitions API, with mandatory accessibility focus routing
 * to the updated page heading or `#main-content` after the transition finishes.
 */
export function useViewTransitionNavigate() {
  const navigate = useNavigate()

  return useCallback(
    (
      to: To,
      options?: NavigateOptions & { transitionSource?: HTMLElement | null; transitionName?: string }
    ) => {
      const doc = document as ViewTransitionDocument
      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

      const routeFocus = () => {
        window.requestAnimationFrame(() => {
          const target = document.querySelector<HTMLElement>(
            'main h1, #main-content h1, #main-content'
          )
          if (!target) return
          if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1')
          target.focus({ preventScroll: true })
        })
      }

      if (!doc.startViewTransition || prefersReduced) {
        void navigate(to, options)
        routeFocus()
        return
      }

      const sourceEl = options?.transitionSource
      const name = options?.transitionName
      if (sourceEl && name) {
        sourceEl.style.viewTransitionName = name
      }

      const transition = doc.startViewTransition(() => {
        void navigate(to, options)
      })

      void transition.finished.finally(() => {
        if (sourceEl && name) {
          sourceEl.style.viewTransitionName = ''
        }
        routeFocus()
      })
    },
    [navigate]
  )
}
