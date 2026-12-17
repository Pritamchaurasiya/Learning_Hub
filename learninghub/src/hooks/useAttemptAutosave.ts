import { applyPatch, reconcileDraft, sameAnswer } from '../utils/attemptDraft'
import { useEffect } from 'react'
import { testsAService } from '../services/testsAService'
import { useStore } from '../stores/useStore'

// Send just the changed responses. Keep edits made during a request in the next batch.
export function useAttemptAutosave(attemptId?: string) {
  useEffect(() => {
    if (!attemptId) return
    let disposed = false
    let saving = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const current = () => {
      const { test } = useStore.getState()
      return test.attempt?.attemptId === attemptId &&
        test.isActive &&
        test.questions.length &&
        !test.isSubmitting &&
        !test.conflicts?.length &&
        !test.isOfflineMode &&
        test.testInfo
        ? test
        : null
    }
    const schedule = (delay = 1200) => {
      if (disposed || saving || timer || !Object.keys(current()?.pendingAnswers ?? {}).length)
        return
      timer = setTimeout(() => void flush(), delay)
    }
    const flush = async (keepalive = false) => {
      clearTimeout(timer)
      timer = undefined
      const test = current()
      const sent = test?.pendingAnswers
      if (saving || !test?.testInfo || !sent || !Object.keys(sent).length || !navigator.onLine)
        return
      saving = true
      let retry = false
      try {
        const response = await testsAService.batchAutosave(
          test.testInfo.testId,
          sent,
          attemptId,
          undefined,
          keepalive,
          test.draftRevision
        )
        if (
          !response.data.saved ||
          response.data.ignored_count ||
          response.data.saved_count !== Object.keys(sent).length ||
          response.data.attempt_id !== attemptId
        )
          throw new Error('Incomplete save')
        const latest = current()
        if (!latest || latest.draftRevision !== test.draftRevision) return
        const remaining = { ...latest.pendingAnswers }
        for (const [key, value] of Object.entries(sent)) {
          if (sameAnswer(remaining[key], value)) delete remaining[key]
        }
        useStore.setState({
          test: {
            ...latest,
            savedAnswers: applyPatch(latest.savedAnswers ?? {}, sent),
            draftRevision: response.data.draft_revision ?? latest.draftRevision,
            pendingAnswers: remaining,
            autosaveStatus: Object.keys(remaining).length ? 'saving' : 'saved',
            lastAutosavedAt: new Date().toISOString(),
          },
        })
      } catch (error) {
        const latest = current()
        if (!latest || latest.draftRevision !== test.draftRevision) return
        const refreshed = reconcileDraft(latest, error)
        retry = !refreshed
        useStore.setState({ test: refreshed ?? { ...latest, autosaveStatus: 'retrying' } })
      } finally {
        saving = false
        schedule(retry ? 10000 : 1200)
      }
    }
    const unsubscribe = useStore.subscribe((state, prev) => {
      if (
        state.test.pendingAnswers !== prev.test.pendingAnswers ||
        state.test.isSubmitting !== prev.test.isSubmitting
      )
        schedule()
    })
    const hide = () => {
      if (document.hidden) void flush(true)
    }
    const reconnect = () => void flush()
    schedule()
    window.addEventListener('online', reconnect)
    document.addEventListener('visibilitychange', hide)
    return () => {
      disposed = true
      unsubscribe()
      clearTimeout(timer)
      window.removeEventListener('online', reconnect)
      document.removeEventListener('visibilitychange', hide)
      if (timer) void flush(true)
    }
  }, [attemptId])
}
