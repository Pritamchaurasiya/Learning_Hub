import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

/**
 * ScrollRestoration - Component that handles scroll behavior on route changes
 *
 * Features:
 * - Scrolls to top on navigation to new pages
 * - Respects reduced motion preferences
 * - Works with React Router
 *
 * Usage:
 * <ScrollRestoration />
 */
export function ScrollRestoration() {
  const { pathname, hash, key } = useLocation()

  useEffect(() => {
    // The reader restores a block after the chapter has mounted.
    if (/^\/ebooks?\//.test(pathname)) return

    const scrollToTop = () => {
      const mainEl = document.querySelector<HTMLElement>('main#main-content')
      if (mainEl) {
        mainEl.scrollTo({
          top: 0,
          left: 0,
          behavior: 'auto',
        })
      } else {
        window.scrollTo({
          top: 0,
          left: 0,
          behavior: 'auto',
        })
      }
    }

    if (hash) {
      const rawId = hash.slice(1)
      let targetId = ''
      if (rawId) {
        try {
          targetId = decodeURIComponent(rawId)
        } catch {
          targetId = ''
        }
      }

      if (targetId) {
        const prefersReduced =
          typeof window !== 'undefined' &&
          Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
        const behavior: ScrollBehavior = prefersReduced ? 'auto' : 'smooth'

        const scrollIntoAnchor = (el: HTMLElement) => {
          el.scrollIntoView?.({ behavior, block: 'start' })
        }

        const immediate = document.getElementById(targetId)
        if (immediate) {
          scrollIntoAnchor(immediate)
          return
        }

        const rafId = window.requestAnimationFrame(() => {
          const delayed = document.getElementById(targetId)
          if (delayed) {
            scrollIntoAnchor(delayed)
          } else {
            scrollToTop()
          }
        })
        return () => window.cancelAnimationFrame(rafId)
      }
    }

    scrollToTop()
  }, [pathname, hash, key])

  return null
}

export default ScrollRestoration
