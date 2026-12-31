/**
 * Progressive-enhancement fallback for CSS Scroll-Driven Animations.
 * Only activates when native `animation-timeline` is unsupported AND the user
 * has not requested reduced motion.
 */
export function initScrollEffectsFallback(): () => void {
  if (typeof window === 'undefined' || typeof CSS === 'undefined') return () => {}

  const cleanups: Array<() => void> = []
  const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

  // 1. Scroll progress indicator fallback
  const supportsScrollTimeline = CSS.supports?.('animation-timeline', 'scroll()')
  if (!supportsScrollTimeline) {
    let rafId = 0
    const updateProgress = () => {
      rafId = 0
      const doc = document.documentElement
      const scrollable = doc.scrollHeight - window.innerHeight
      const ratio = scrollable > 0 ? Math.max(0, Math.min(1, window.scrollY / scrollable)) : 0
      doc.style.setProperty('--lh-scroll-progress', String(ratio))
    }
    const onScroll = () => {
      if (!rafId) rafId = window.requestAnimationFrame(updateProgress)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    updateProgress()
    cleanups.push(() => {
      window.removeEventListener('scroll', onScroll)
      if (rafId) window.cancelAnimationFrame(rafId)
    })
  }

  // 2. Scroll-entry reveal fallback via IntersectionObserver
  const supportsViewTimeline = CSS.supports?.(
    '(animation-timeline: view()) and (animation-range: entry)'
  )
  if (!supportsViewTimeline && !prefersReduced && typeof IntersectionObserver !== 'undefined') {
    const targets = Array.from(document.querySelectorAll<HTMLElement>('.lh-reveal-on-scroll'))
    if (targets.length > 0) {
      const observer = new IntersectionObserver(
        entries => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              ;(entry.target as HTMLElement).dataset.revealState = 'visible'
              observer.unobserve(entry.target)
            }
          }
        },
        { rootMargin: '0px 0px -8% 0px', threshold: 0.08 }
      )
      for (const el of targets) {
        el.dataset.revealState = 'pending'
        observer.observe(el)
      }
      cleanups.push(() => observer.disconnect())
    }
  }

  return () => {
    for (const fn of cleanups) fn()
  }
}
