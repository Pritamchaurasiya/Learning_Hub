/**
 * Lightweight Core Web Vitals observer (LCP, INP, CLS) using native
 * PerformanceObserver APIs. Flushes once on `pagehide` / `visibilitychange`
 * without blocking rendering or adding third-party bundle weight.
 */
interface VitalSnapshot {
  lcp?: number
  cls: number
  inp?: number
  path: string
}

export function initWebVitalsTelemetry(onReport?: (snapshot: VitalSnapshot) => void): () => void {
  if (typeof window === 'undefined' || typeof PerformanceObserver === 'undefined') {
    return () => {}
  }

  const snapshot: VitalSnapshot = { cls: 0, path: window.location.pathname }
  const observers: PerformanceObserver[] = []
  let reported = false

  try {
    const lcpObs = new PerformanceObserver(list => {
      const entries = list.getEntries()
      const last = entries[entries.length - 1]
      if (last) snapshot.lcp = Math.round(last.startTime)
    })
    lcpObs.observe({ type: 'largest-contentful-paint', buffered: true })
    observers.push(lcpObs)
  } catch {
    // Unsupported entry type
  }

  try {
    const clsObs = new PerformanceObserver(list => {
      for (const entry of list.getEntries() as Array<
        PerformanceEntry & { hadRecentInput?: boolean; value?: number }
      >) {
        if (!entry.hadRecentInput && typeof entry.value === 'number') {
          snapshot.cls = Number((snapshot.cls + entry.value).toFixed(4))
        }
      }
    })
    clsObs.observe({ type: 'layout-shift', buffered: true })
    observers.push(clsObs)
  } catch {
    // Unsupported entry type
  }

  try {
    const inpObs = new PerformanceObserver(list => {
      for (const entry of list.getEntries() as Array<PerformanceEntry & { duration?: number }>) {
        if (typeof entry.duration === 'number') {
          snapshot.inp = Math.max(snapshot.inp ?? 0, Math.round(entry.duration))
        }
      }
    })
    inpObs.observe({
      type: 'event',
      buffered: true,
      durationThreshold: 40,
    } as PerformanceObserverInit)
    observers.push(inpObs)
  } catch {
    // Unsupported entry type
  }

  const flush = () => {
    if (reported) return
    reported = true
    snapshot.path = window.location.pathname
    if (onReport) {
      onReport(snapshot)
      return
    }
    const endpoint = import.meta.env?.VITE_VITALS_ENDPOINT
    if (endpoint && typeof endpoint === 'string' && typeof navigator.sendBeacon === 'function') {
      try {
        const consent = localStorage.getItem('lh_analytics_consent')
        if (consent === 'denied') return
        navigator.sendBeacon(
          endpoint,
          new Blob([JSON.stringify(snapshot)], { type: 'application/json' })
        )
      } catch {
        // Ignore telemetry transport errors
      }
    }
  }

  const onVisibility = () => {
    if (document.visibilityState === 'hidden') flush()
  }

  window.addEventListener('pagehide', flush)
  document.addEventListener('visibilitychange', onVisibility)

  return () => {
    window.removeEventListener('pagehide', flush)
    document.removeEventListener('visibilitychange', onVisibility)
    for (const obs of observers) obs.disconnect()
  }
}
