import { useEffect } from 'react'
import { testsAService } from '../services/testsAService'
import { useStore } from '../stores/useStore'
import { playExamChime } from '../utils/soundEffects'

// Keep an absolute deadline across route changes, background tabs and failed submissions.
// The API remains authoritative when restoring an online attempt or checking contest time.
export function useAttemptClock() {
  const attemptId = useStore(s => s.test.attempt?.attemptId)
  const running = useStore(s =>
    Boolean(
      s.test.isActive && s.test.questions.length && !s.test.isSubmitting && s.test.timeRemaining > 0
    )
  )
  const contest = useStore(s => s.test.assessmentMode === 'contest')

  useEffect(() => {
    if (!attemptId || !running) return
    let disposed = false
    let syncing = false
    let timer: ReturnType<typeof setTimeout>
    const initial = useStore.getState().test
    const testId = initial.testInfo?.testId
    const fallbackDeadline = Date.now() + initial.timeRemaining * 1000
    function current() {
      const { test } = useStore.getState()
      if (
        disposed ||
        test.attempt?.attemptId !== attemptId ||
        !test.isActive ||
        test.isSubmitting ||
        test.timeRemaining <= 0
      )
        return
      return test
    }
    function tick() {
      clearTimeout(timer)
      const test = current()
      if (!test) return
      const deadline = test.deadlineMs ?? fallbackDeadline
      const ms = deadline - Date.now()
      const remaining = Math.min(test.timeRemaining, Math.max(0, Math.ceil(ms / 1000)))
      if (remaining !== test.timeRemaining) {
        useStore.setState({ test: { ...test, timeRemaining: remaining, deadlineMs: deadline } })
        const { addToast } = useStore.getState()
        if (remaining === 0) {
          playExamChime('time-up')
        } else if (remaining <= 60 && test.timeRemaining > 60) {
          playExamChime('warning-1m')
          addToast({
            message: 'One minute or less remaining. Check your answers.',
            type: 'warning',
          })
        } else if (remaining <= 300 && remaining > 60 && test.timeRemaining > 300) {
          playExamChime('warning-5m')
          addToast({ message: 'Five minutes or less remaining.', type: 'info' })
        }
      }
      if (remaining > 0) timer = setTimeout(tick, Math.min(1000, ms - (remaining - 1) * 1000))
    }
    async function sync() {
      if (!contest || !testId || syncing || !navigator.onLine || !current()) return
      syncing = true
      try {
        const { data } = await testsAService.getRemainingTime(testId)
        const test = current()
        if (!test || !Number.isSafeInteger(data.remainingSeconds) || data.remainingSeconds < 0)
          return
        useStore.getState().updateTestTimer(data.remainingSeconds)
        if (data.remainingSeconds === 0) playExamChime('time-up')
        tick()
      } catch {
        // Keep counting down locally until a fresh server reading is available.
      } finally {
        syncing = false
      }
    }
    function resume() {
      if (document.hidden) return
      tick()
      void sync()
    }
    tick()
    const heartbeat = contest ? setInterval(() => void sync(), 60000) : undefined
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('pageshow', resume)
    window.addEventListener('online', resume)
    return () => {
      disposed = true
      clearTimeout(timer)
      clearInterval(heartbeat)
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('pageshow', resume)
      window.removeEventListener('online', resume)
    }
  }, [attemptId, running, contest])
}
