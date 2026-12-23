import { useCallback, useLayoutEffect, useRef } from 'react'

type Place = { block: number; fraction: number }

// Position is local to the reader and chapter. Store no book text. A relative
// offset inside the visible block tolerates different font and screen sizes.
export function useReadingPlace(owner: string | undefined, book: string, chapter: string) {
  const key = owner ? `lh-place:${JSON.stringify([owner, book, chapter])}` : null
  const bar = useRef<HTMLProgressElement>(null)
  const header = useRef<HTMLElement>(null)
  const found = useRef<HTMLElement>()
  const clear = useRef<number>()
  const jump = useCallback((block: number, fraction = 0, mark = true) => {
    const pane = document.getElementById('main-content')
    const el = pane?.querySelector('[data-book-blocks]')?.children[block] as HTMLElement | undefined
    if (!el || !pane || !header.current) return
    const rect = el.getBoundingClientRect()
    pane.scrollTop +=
      rect.top - header.current.getBoundingClientRect().bottom - 12 + rect.height * fraction
    if (!mark) return
    window.clearTimeout(clear.current)
    found.current?.removeAttribute('data-found')
    found.current = el
    el.setAttribute('data-found', '')
    el.tabIndex = -1
    el.focus({ preventScroll: true })
    clear.current = window.setTimeout(() => el.removeAttribute('data-found'), 4000)
  }, [])
  useLayoutEffect(() => {
    const pane = document.getElementById('main-content')
    const blocks = pane?.querySelector('[data-book-blocks]')
    const top = header.current
    if (!pane || !blocks?.children.length || !top) return
    pane.scrollTop = 0
    if (key)
      try {
        const raw = localStorage.getItem(key)
        const place: Place | null = raw ? JSON.parse(raw) : null
        if (
          place &&
          Number.isInteger(place.block) &&
          Number.isFinite(place.fraction) &&
          place.fraction >= 0 &&
          place.fraction <= 1
        )
          jump(place.block, place.fraction, false)
      } catch {
        /* Private browsing may disable storage. */
      }
    let timer: number | undefined
    let frame: number | undefined
    let dirty = false
    const save = () => {
      if (!dirty || !key || !blocks.isConnected) return
      dirty = false
      try {
        if (pane.scrollTop < 24) {
          localStorage.removeItem(key)
          return
        }
        const y = top.getBoundingClientRect().bottom + 12
        let lo = 0,
          hi = blocks.children.length - 1
        while (lo < hi) {
          const mid = (lo + hi) >>> 1
          if (blocks.children[mid].getBoundingClientRect().bottom < y) lo = mid + 1
          else hi = mid
        }
        const rect = blocks.children[lo].getBoundingClientRect()
        const fraction = Math.max(0, Math.min(1, (y - rect.top) / Math.max(rect.height, 1)))
        localStorage.setItem(key, JSON.stringify({ block: lo, fraction }))
      } catch {
        /* Reading still works without a writable store. */
      }
    }
    const draw = () => {
      frame = undefined
      if (bar.current)
        bar.current.value = Math.min(
          1,
          pane.scrollTop /
            Math.max(
              1,
              blocks.getBoundingClientRect().bottom -
                pane.getBoundingClientRect().bottom +
                pane.scrollTop
            )
        )
    }
    const scroll = () => {
      dirty = true
      if (!frame) frame = requestAnimationFrame(draw)
      window.clearTimeout(timer)
      timer = window.setTimeout(save, 180)
    }
    draw()
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(draw)
    resize?.observe(blocks)
    pane.addEventListener('scroll', scroll, { passive: true })
    window.addEventListener('pagehide', save)
    document.addEventListener('visibilitychange', save)
    return () => {
      save()
      resize?.disconnect()
      if (frame) cancelAnimationFrame(frame)
      window.clearTimeout(timer)
      window.clearTimeout(clear.current)
      window.removeEventListener('pagehide', save)
      document.removeEventListener('visibilitychange', save)
      pane.removeEventListener('scroll', scroll)
    }
  }, [key, jump])
  return { jump, bar, header }
}
