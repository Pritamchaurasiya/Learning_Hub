import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { testsAService, type TestQuestion } from '../services/testsAService'
import { useStore } from '../stores/useStore'
import { playExamChime } from '../utils/soundEffects'
import { useAttemptClock } from './useAttemptClock'

vi.mock('../utils/soundEffects', () => ({ playExamChime: vi.fn() }))
const info = { testId: 'math', testTitle: 'Math', timeLimit: 10, totalQuestions: 1 }
const questions = [{ id: 'q1', text: '1+1?' } as TestQuestion]
const restore = (id: string, seconds: number) =>
  useStore.getState().setTestQuestions(questions, info, id, {}, seconds)
const test = () => useStore.getState().test

describe('attempt clock', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    useStore.getState().resetTestState()
    restore('first', 120)
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
    useStore.getState().resetTestState()
  })

  it('catches up after tab suspension and ignores changes after the deadline, even before a tick', () => {
    const { unmount } = renderHook(useAttemptClock)
    const { answerQuestion, clearQuestionAnswer, setConfidence } = useStore.getState()
    act(() => answerQuestion('q1', 'two'))
    vi.setSystemTime(Date.now() + 60500)
    act(() => {
      window.dispatchEvent(new Event('pageshow'))
    })
    expect(test().timeRemaining).toBe(60)
    expect(playExamChime).toHaveBeenCalledWith('warning-1m')
    vi.setSystemTime(Date.now() + 60000)
    act(() => {
      clearQuestionAnswer('q1')
      answerQuestion('q1', 'three')
      setConfidence('q1', 'high')
      window.dispatchEvent(new Event('pageshow'))
      vi.advanceTimersByTime(4000)
    })
    expect(test().timeRemaining).toBe(0)
    expect(test().answers).toEqual({ q1: 'two' })
    expect(test().confidences).toEqual({})
    expect(playExamChime).toHaveBeenCalledTimes(2)
    expect(playExamChime).toHaveBeenLastCalledWith('time-up')
    unmount()
  })

  it('counts time spent waiting for a failed submit or away from the page', () => {
    const { unmount } = renderHook(useAttemptClock)
    act(() => {
      useStore.setState({ test: { ...test(), isSubmitting: true } })
    })
    vi.advanceTimersByTime(5000)
    act(() => {
      useStore.setState({ test: { ...test(), isSubmitting: false } })
    })
    expect(test().timeRemaining).toBe(115)
    unmount()
    vi.advanceTimersByTime(10000)
    const next = renderHook(useAttemptClock)
    expect(test().timeRemaining).toBe(105)
    next.unmount()
  })

  it('keeps an offline deadline after recovery and replaces it for a fresh attempt', () => {
    useStore.getState().setAssessmentMode('offline')
    vi.advanceTimersByTime(45000)
    restore('first', 120)
    expect(test().timeRemaining).toBe(75)
    restore('next', 120)
    expect(test().timeRemaining).toBe(120)
  })

  it('ignores a late contest response from the previous attempt and accepts a fresh reading', async () => {
    useStore.getState().setAssessmentMode('contest')
    let finish!: (result: { data: { remainingSeconds: number } }) => void
    const clock = vi
      .spyOn(testsAService, 'getRemainingTime')
      .mockImplementationOnce(
        () =>
          new Promise(resolve => {
            finish = resolve
          })
      )
      .mockResolvedValue({ data: { remainingSeconds: 80 } })
    const { unmount } = renderHook(useAttemptClock)
    act(() => {
      window.dispatchEvent(new Event('online'))
      window.dispatchEvent(new Event('online'))
    })
    expect(clock).toHaveBeenCalledTimes(1)
    act(() => restore('second', 110))
    await act(async () => {
      finish({ data: { remainingSeconds: 0 } })
    })
    expect(test().timeRemaining).toBe(110)
    await act(async () => {
      window.dispatchEvent(new Event('online'))
    })
    expect(test().timeRemaining).toBe(80)
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(test().timeRemaining).toBe(79)
    unmount()
  })
})
