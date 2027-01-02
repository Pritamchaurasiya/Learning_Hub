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
  const { pathname, key } = useLocation()

  useEffect(() => {
    // The reader restores a block after the chapter has mounted.
    if (/^\/ebooks?\//.test(pathname)) return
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
  }, [pathname, key])

  return null
}

export default ScrollRestoration
