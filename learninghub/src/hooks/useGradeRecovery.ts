import { useEffect } from 'react'
import { testsAService, type TestResult } from '../services/testsAService'
import { useStore } from '../stores/useStore'
import { mergeGradeSnapshot, type GradeSnapshot } from '../utils/subjectiveGrade'

// Socket messages can arrive before the submit response or while a device is
// asleep. Reconcile unresolved grades without resubmitting an exam or grading it.
export function watchGrades(attemptId: string, receive: (snapshot: GradeSnapshot) => void) {
  let delay = 4000
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let active: AbortController | undefined
  const visible = () => !document.hidden && navigator.onLine !== false

  function schedule(ms: number) {
    if (timer) clearTimeout(timer)
    if (!stopped && !active && visible()) timer = setTimeout(() => void check(), ms)
  }

  async function check() {
    if (stopped || active || !visible()) return
    const request = new AbortController()
    active = request
    try {
      const snapshot = await testsAService.getGradeSnapshot(attemptId, request.signal)
      if (!stopped && !request.signal.aborted && snapshot?.testResultId === attemptId)
        receive(snapshot)
    } catch {
      // Keep the last saved result on screen across transient disconnects.
    } finally {
      if (active === request) {
        active = undefined
        delay = Math.min(delay * 2, 30000)
        schedule(delay)
      }
    }
  }

  function resume() {
    if (!visible()) {
      active?.abort()
      active = undefined
    }
    delay = 4000
    schedule(0)
  }
  schedule(delay)
  document.addEventListener('visibilitychange', resume)
  window.addEventListener('online', resume)
  window.addEventListener('offline', resume)
  return () => {
    stopped = true
    if (timer) clearTimeout(timer)
    active?.abort()
    document.removeEventListener('visibilitychange', resume)
    window.removeEventListener('online', resume)
    window.removeEventListener('offline', resume)
  }
}

export function useGradeRecovery(result: TestResult | null | undefined) {
  const attemptId = result?.question_results?.some(
    q => q.grading_status === 'pending' && q.is_correct === null
  )
    ? result.attempt_id
    : undefined
  useEffect(() => {
    if (!attemptId) return
    return watchGrades(attemptId, snapshot => {
      const { test, setTestResults } = useStore.getState()
      if (test.isActive || !test.results || test.results.attempt_id !== attemptId) return
      const merged = mergeGradeSnapshot(test.results, snapshot)
      if (merged !== test.results) setTestResults(merged)
    })
  }, [attemptId])
}
