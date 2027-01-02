/**
 * Progressive-enhancement fallback for CSS Scroll-Driven Animations.
 * Supports both the document root scroller (`window`) and an inner scroll
 * container (e.g. `main#main-content` inside `Layout.tsx`), while honoring
 * `prefers-reduced-motion: reduce` so content is never trapped invisible.
 */
export function initScrollEffectsFallback(scrollContainer?: HTMLElement | null): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return () => {}

  const cleanups: Array<() => void> = []
  const prefersReduced = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  const supportsScrollTimeline =
    typeof CSS !== 'undefined' && Boolean(CSS.supports?.('animation-timeline', 'scroll()'))
  const supportsViewTimeline =
    typeof CSS !== 'undefined' &&
    Boolean(CSS.supports?.('(animation-timeline: view()) and (animation-range: entry)'))

  const rootDoc = document.documentElement

  // 1. Scroll progress indicator fallback (also active whenever a non-root container is passed,
  // because the CSS scroll(root block) timeline only tracks the document root scroller).
  if (scrollContainer) {
    rootDoc.dataset.lhScrollSource = 'container'
    let rafId = 0

    const updateContainerProgress = () => {
      rafId = 0
      const max = scrollContainer.scrollHeight - scrollContainer.clientHeight
      const raw = max > 0 ? scrollContainer.scrollTop / max : 0
      const ratio = Number.isFinite(raw) ? Math.min(1, Math.max(0, raw)) : 0
      const value = String(ratio)
      rootDoc.style.setProperty('--lh-scroll-progress', value)
      scrollContainer.style.setProperty('--lh-scroll-progress', value)
    }

    const onContainerScroll = () => {
      if (!rafId) rafId = window.requestAnimationFrame(updateContainerProgress)
    }

    scrollContainer.addEventListener('scroll', onContainerScroll, { passive: true })
    updateContainerProgress()

    cleanups.push(() => {
      scrollContainer.removeEventListener('scroll', onContainerScroll)
      if (rafId) window.cancelAnimationFrame(rafId)
      if (rootDoc.dataset.lhScrollSource === 'container') {
        delete rootDoc.dataset.lhScrollSource
      }
      scrollContainer.style.removeProperty('--lh-scroll-progress')
      rootDoc.style.removeProperty('--lh-scroll-progress')
    })
  } else if (!supportsScrollTimeline) {
    let rafId = 0

    const updateWindowProgress = () => {
      rafId = 0
      const max = rootDoc.scrollHeight - window.innerHeight
      const raw = max > 0 ? window.scrollY / max : 0
      const ratio = Number.isFinite(raw) ? Math.min(1, Math.max(0, raw)) : 0
      rootDoc.style.setProperty('--lh-scroll-progress', String(ratio))
    }

    const onWindowScroll = () => {
      if (!rafId) rafId = window.requestAnimationFrame(updateWindowProgress)
    }

    window.addEventListener('scroll', onWindowScroll, { passive: true })
    updateWindowProgress()

    cleanups.push(() => {
      window.removeEventListener('scroll', onWindowScroll)
      if (rafId) window.cancelAnimationFrame(rafId)
    })
  }

  // 2. Scroll-entry reveal fallback via IntersectionObserver
  const queryRoot: ParentNode = scrollContainer ?? document
  const targets = Array.from(queryRoot.querySelectorAll<HTMLElement>('.lh-reveal-on-scroll'))

  if (prefersReduced) {
    for (const el of targets) {
      el.dataset.revealState = 'visible'
    }
  } else if (!supportsViewTimeline && typeof IntersectionObserver !== 'undefined') {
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
        { root: scrollContainer ?? null, rootMargin: '0px 0px -8% 0px', threshold: 0.08 }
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
