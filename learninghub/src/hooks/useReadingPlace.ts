import { useCallback, useLayoutEffect, useRef } from 'react'

export type ReadingPlace = { block: number; fraction: number }
export type TimedReadingPlace = ReadingPlace & { updatedAt?: string | number | null }

type UseReadingPlaceOptions = {
  remotePlace?: TimedReadingPlace | null
  onSave?: (place: ReadingPlace) => void
  persistOnMount?: boolean
}

function isValidPlace(value: unknown, blockCount: number): value is ReadingPlace {
  if (!value || typeof value !== 'object') return false
  const place = value as Partial<ReadingPlace>
  return (
    Number.isInteger(place.block) &&
    Number.isFinite(place.fraction) &&
    (place.block as number) >= 0 &&
    (place.block as number) < blockCount &&
    (place.fraction as number) >= 0 &&
    (place.fraction as number) <= 1
  )
}

function getTimestamp(value: TimedReadingPlace | null | undefined): number {
  if (typeof value?.updatedAt === 'number' && Number.isFinite(value.updatedAt))
    return value.updatedAt
  if (typeof value?.updatedAt === 'string') {
    const parsed = Date.parse(value.updatedAt)
    return Number.isFinite(parsed) ? parsed : 0
  }
  return 0
}

// Prefer whichever device/server position was saved most recently. On ties, the
// server wins because it is the shared source of truth across devices.
export function chooseReadingPlace(
  local: TimedReadingPlace | null,
  remote: TimedReadingPlace | null
): ReadingPlace | null {
  if (!local) return remote ? { block: remote.block, fraction: remote.fraction } : null
  if (!remote) return { block: local.block, fraction: local.fraction }
  const chosen = getTimestamp(local) > getTimestamp(remote) ? local : remote
  return { block: chosen.block, fraction: chosen.fraction }
}

export function useReadingPlace(
  owner: string | undefined,
  book: string,
  chapter: string,
  options: UseReadingPlaceOptions = {}
) {
  const key = owner ? `lh-place:${JSON.stringify([owner, book, chapter])}` : null
  const bar = useRef<HTMLProgressElement>(null)
  const header = useRef<HTMLElement>(null)
  const found = useRef<HTMLElement>()
  const clear = useRef<number>()
  const onSaveRef = useRef(options.onSave)
  onSaveRef.current = options.onSave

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

  const remoteBlock = options.remotePlace?.block
  const remoteFraction = options.remotePlace?.fraction
  const remoteUpdatedAt = options.remotePlace?.updatedAt
  const persistOnMount = Boolean(options.persistOnMount)

  useLayoutEffect(() => {
    const pane = document.getElementById('main-content')
    const blocks = pane?.querySelector('[data-book-blocks]')
    const top = header.current
    if (!pane || !blocks?.children.length || !top) return
    pane.scrollTop = 0

    let localPlace: TimedReadingPlace | null = null
    if (key) {
      try {
        const raw = localStorage.getItem(key)
        const parsed = raw ? (JSON.parse(raw) as TimedReadingPlace) : null
        if (isValidPlace(parsed, blocks.children.length)) localPlace = parsed
      } catch {
        /* Private browsing may disable storage. */
      }
    }

    const remote: TimedReadingPlace | null =
      typeof remoteBlock === 'number' &&
      typeof remoteFraction === 'number' &&
      isValidPlace({ block: remoteBlock, fraction: remoteFraction }, blocks.children.length)
        ? { block: remoteBlock, fraction: remoteFraction, updatedAt: remoteUpdatedAt }
        : null
    const localWins = Boolean(
      localPlace && (!remote || getTimestamp(localPlace) > getTimestamp(remote))
    )
    const restored = chooseReadingPlace(localPlace, remote)
    const restoredTimestamp = restored
      ? localWins
        ? getTimestamp(localPlace)
        : getTimestamp(remote)
      : 0
    let latest: ReadingPlace = restored ?? { block: 0, fraction: 0 }
    if (restored) jump(restored.block, restored.fraction, false)

    let timer: number | undefined
    let remoteTimer: number | undefined
    let frame: number | undefined
    let dirty = false
    let remotePending = false

    const writeLocal = (place: ReadingPlace, updatedAt = Date.now()) => {
      if (!key) return
      try {
        localStorage.setItem(key, JSON.stringify({ ...place, updatedAt }))
      } catch {
        /* Reading still works without a writable store. */
      }
    }

    const flushRemote = () => {
      window.clearTimeout(remoteTimer)
      remoteTimer = undefined
      if (!remotePending || !key) return
      remotePending = false
      onSaveRef.current?.({ ...latest })
    }

    // Keep the local recovery copy aligned with whichever source won hydration.
    if (restored) writeLocal(restored, restoredTimestamp)

    const scheduleRemote = () => {
      if (!key || !onSaveRef.current) return
      remotePending = true
      window.clearTimeout(remoteTimer)
      remoteTimer = window.setTimeout(flushRemote, 900)
    }

    const save = () => {
      if (!dirty || !key || !blocks.isConnected) return
      dirty = false
      if (pane.scrollTop < 24) {
        latest = { block: 0, fraction: 0 }
      } else {
        const y = top.getBoundingClientRect().bottom + 12
        let lo = 0
        let hi = blocks.children.length - 1
        while (lo < hi) {
          const mid = (lo + hi) >>> 1
          if (blocks.children[mid].getBoundingClientRect().bottom < y) lo = mid + 1
          else hi = mid
        }
        const rect = blocks.children[lo].getBoundingClientRect()
        const fraction = Math.max(0, Math.min(1, (y - rect.top) / Math.max(rect.height, 1)))
        latest = { block: lo, fraction }
      }
      writeLocal(latest)
      scheduleRemote()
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

    const saveAndSync = () => {
      save()
      flushRemote()
    }

    const online = () => {
      if (!key) return
      try {
        const raw = localStorage.getItem(key)
        const parsed = raw ? (JSON.parse(raw) as TimedReadingPlace) : null
        if (isValidPlace(parsed, blocks.children.length)) {
          latest = { block: parsed.block, fraction: parsed.fraction }
          remotePending = true
          flushRemote()
        }
      } catch {
        /* Local recovery is optional when storage is unavailable. */
      }
    }

    draw()
    if (persistOnMount && key) {
      // Keep the prior source timestamp; the server will assign its own time
      // after this write, avoiding artificial clock skew from a device clock.
      writeLocal(latest, restoredTimestamp)
      scheduleRemote()
    }
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(draw)
    resize?.observe(blocks)
    const visibilityChange = () => {
      if (document.visibilityState === 'hidden') saveAndSync()
    }
    pane.addEventListener('scroll', scroll, { passive: true })
    window.addEventListener('pagehide', saveAndSync)
    window.addEventListener('online', online)
    document.addEventListener('visibilitychange', visibilityChange)

    return () => {
      save()
      flushRemote()
      resize?.disconnect()
      if (frame) cancelAnimationFrame(frame)
      window.clearTimeout(timer)
      window.clearTimeout(remoteTimer)
      window.clearTimeout(clear.current)
      window.removeEventListener('pagehide', saveAndSync)
      window.removeEventListener('online', online)
      document.removeEventListener('visibilitychange', visibilityChange)
      pane.removeEventListener('scroll', scroll)
    }
  }, [key, jump, remoteBlock, remoteFraction, remoteUpdatedAt, persistOnMount])

  return { jump, bar, header }
}
