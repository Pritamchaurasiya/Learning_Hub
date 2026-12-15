import { useCallback, useEffect, useRef } from 'react'
import { testsAService } from '../services/testsAService'
import { useStore } from '../stores/useStore'

/** Keep at most one draft write in flight and acknowledge only the edits it actually sent. */
export function useAttemptAutosave(online: boolean) {
  const pending = useStore(s => s.test.pendingAnswers)
  const attemptId = useStore(s => s.test.attempt?.attemptId)
  const active = useStore(
    s =>
      s.test.isActive &&
      s.test.questions.length > 0 &&
      !s.test.isSubmitting &&
      !s.test.isOfflineMode
  )
  const inFlight = useRef<string>()

  const flush = useCallback(async () => {
    const { test } = useStore.getState()
    const patch = test.pendingAnswers
    if (
      !active ||
      !attemptId ||
      !test.testInfo ||
      !test.isActive ||
      test.isSubmitting ||
      test.attempt?.attemptId !== attemptId ||
      !patch ||
      !Object.keys(patch).length ||
      inFlight.current === attemptId
    )
      return

    const updateStatus = (status: 'saving' | 'offline' | 'retrying') => {
      useStore.setState(state =>
        state.test.attempt?.attemptId === attemptId && state.test.isActive
          ? { test: { ...state.test, autosaveStatus: status } }
          : state
      )
    }
    if (!navigator.onLine) {
      updateStatus('offline')
      return
    }
    inFlight.current = attemptId
    updateStatus('saving')
    try {
      // The store disallows edits after section lock. A pending edit was made
      // before the lock and must reach the server even if its debounce fires later.
      const { data } = await testsAService.batchAutosave(test.testInfo.testId, patch, attemptId)
      if (
        !data.saved ||
        data.ignored_count ||
        data.saved_count !== Object.keys(patch).length ||
        data.attempt_id !== attemptId
      ) {
        updateStatus('retrying')
        return
      }
      useStore.setState(state => {
        const current = state.test
        if (!current.isActive || current.attempt?.attemptId !== attemptId) return state
        const remaining = Object.fromEntries(
          Object.entries(current.pendingAnswers ?? {}).filter(
            ([key, value]) => patch[key] !== value
          )
        )
        const dirty = Object.keys(remaining).length > 0
        return {
          test: {
            ...current,
            pendingAnswers: remaining,
            autosaveStatus: dirty ? 'saving' : 'saved',
            lastAutosavedAt: new Date().toISOString(),
          },
        }
      })
    } catch {
      updateStatus(navigator.onLine ? 'retrying' : 'offline')
    } finally {
      if (inFlight.current === attemptId) inFlight.current = undefined
    }
  }, [active, attemptId])

  useEffect(() => {
    if (!active || !pending || !Object.keys(pending).length) return
    const timer = window.setTimeout(() => void flush(), online ? 2500 : 0)
    return () => clearTimeout(timer)
  }, [active, pending, online, flush])

  useEffect(() => {
    if (!active || !online) return
    const interval = window.setInterval(() => void flush(), 15000)
    const onHide = () => {
      if (document.hidden) void flush()
    }
    document.addEventListener('visibilitychange', onHide)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onHide)
    }
  }, [active, online, flush])
}
