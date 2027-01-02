import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { testsAService, type TestQuestion } from '../services/testsAService'
import { useStore } from '../stores/useStore'
import { useAttemptAutosave } from './useAttemptAutosave'

const saved = {
  status: 'success',
  data: { saved: true, ignored_count: 0, saved_count: 1, attempt_id: 'attempt1' },
}
const tick = async () => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1300)
  })
}

describe('attempt autosave', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    useStore.getState().resetTestState()
    useStore.getState().startTest('tests-a', 'algebra', 'Algebra', 1, 10)
    useStore
      .getState()
      .setTestQuestions(
        [{ id: 'q1', text: '1 + 1?' } as TestQuestion],
        { testId: 'algebra', testTitle: 'Algebra', timeLimit: 10, totalQuestions: 1 },
        'attempt1',
        {},
        600
      )
  })
  afterEach(() => {
    useStore.getState().resetTestState()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('preserves a clear made while the previous answer is saving', async () => {
    let resolve!: (value: typeof saved) => void
    const save = vi
      .spyOn(testsAService, 'batchAutosave')
      .mockResolvedValue(saved)
      .mockImplementationOnce(
        () =>
          new Promise(done => {
            resolve = done
          })
      )
    const { unmount } = renderHook(() => useAttemptAutosave('attempt1'))
    act(() => useStore.getState().answerQuestion('q1', 'two'))
    await tick()
    expect(save).toHaveBeenCalledWith(
      'algebra',
      { q1: 'two' },
      'attempt1',
      undefined,
      false,
      undefined
    )
    expect(useStore.getState().test.lastAutosavedAt).toBeNull()
    act(() => useStore.getState().clearQuestionAnswer('q1'))
    await act(async () => {
      resolve(saved)
    })
    expect(useStore.getState().test.pendingAnswers).toEqual({ q1: [] })
    await tick()
    expect(save).toHaveBeenLastCalledWith(
      'algebra',
      { q1: [] },
      'attempt1',
      undefined,
      false,
      undefined
    )
    expect(useStore.getState().test.pendingAnswers).toEqual({})
    expect(useStore.getState().test.autosaveStatus).toBe('saved')
    unmount()
  })

  it('retries unacknowledged changes on reconnect', async () => {
    const save = vi
      .spyOn(testsAService, 'batchAutosave')
      .mockResolvedValue(saved)
      .mockRejectedValueOnce(new Error('offline'))
    const { unmount } = renderHook(() => useAttemptAutosave('attempt1'))
    act(() => useStore.getState().answerQuestion('q1', 'two'))
    await tick()
    expect(useStore.getState().test.autosaveStatus).toBe('retrying')
    expect(useStore.getState().test.lastAutosavedAt).toBeNull()
    await act(async () => {
      window.dispatchEvent(new Event('online'))
    })
    expect(save).toHaveBeenCalledTimes(2)
    expect(useStore.getState().test.autosaveStatus).toBe('saved')
    unmount()
  })

  it('flushes on pagehide without replaying the pending timer', async () => {
    const save = vi.spyOn(testsAService, 'batchAutosave').mockResolvedValue(saved)
    const { unmount } = renderHook(() => useAttemptAutosave('attempt1'))
    act(() => useStore.getState().answerQuestion('q1', 'two'))
    await act(async () => {
      window.dispatchEvent(new Event('pagehide'))
    })
    expect(save).toHaveBeenCalledWith(
      'algebra',
      { q1: 'two' },
      'attempt1',
      undefined,
      true,
      undefined
    )
    await tick()
    expect(save).toHaveBeenCalledTimes(1)
    unmount()
  })

  it('flushes edits made during an in-flight save with keepalive after pagehide', async () => {
    let resolveFirst!: (value: typeof saved) => void
    const save = vi
      .spyOn(testsAService, 'batchAutosave')
      .mockResolvedValue(saved)
      .mockImplementationOnce(
        () =>
          new Promise(done => {
            resolveFirst = done
          })
      )
    const { unmount } = renderHook(() => useAttemptAutosave('attempt1'))
    act(() => useStore.getState().answerQuestion('q1', 'two'))
    await tick()
    expect(save).toHaveBeenCalledTimes(1)

    act(() => useStore.getState().answerQuestion('q1', 'three'))
    await act(async () => {
      window.dispatchEvent(new Event('pagehide'))
      resolveFirst(saved)
      await Promise.resolve()
    })

    expect(save).toHaveBeenCalledTimes(2)
    expect(save).toHaveBeenLastCalledWith(
      'algebra',
      { q1: 'three' },
      'attempt1',
      undefined,
      true,
      undefined
    )
    expect(useStore.getState().test.pendingAnswers).toEqual({})
    unmount()
  })

  it('flushes queued answers with keepalive when the hook unmounts', () => {
    const save = vi.spyOn(testsAService, 'batchAutosave').mockResolvedValue(saved)
    const { unmount } = renderHook(() => useAttemptAutosave('attempt1'))
    act(() => useStore.getState().answerQuestion('q1', 'two'))
    act(() => unmount())

    expect(save).toHaveBeenCalledWith(
      'algebra',
      { q1: 'two' },
      'attempt1',
      undefined,
      true,
      undefined
    )
  })

  it('flushes edits made during an in-flight save before unmount completes', async () => {
    let resolveFirst!: (value: typeof saved) => void
    const save = vi
      .spyOn(testsAService, 'batchAutosave')
      .mockResolvedValue(saved)
      .mockImplementationOnce(
        () =>
          new Promise(done => {
            resolveFirst = done
          })
      )
    const { unmount } = renderHook(() => useAttemptAutosave('attempt1'))
    act(() => useStore.getState().answerQuestion('q1', 'two'))
    await tick()
    expect(save).toHaveBeenCalledTimes(1)

    act(() => useStore.getState().clearQuestionAnswer('q1'))
    act(() => unmount())
    expect(save).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolveFirst(saved)
      await Promise.resolve()
    })
    await tick()

    expect(save).toHaveBeenCalledTimes(2)
    expect(save).toHaveBeenLastCalledWith(
      'algebra',
      { q1: [] },
      'attempt1',
      undefined,
      true,
      undefined
    )
    expect(useStore.getState().test.pendingAnswers).toEqual({})
  })

  it('leaves expired edits for final submission instead of racing it on reconnect', async () => {
    const save = vi.spyOn(testsAService, 'batchAutosave').mockResolvedValue(saved)
    const { unmount } = renderHook(() => useAttemptAutosave('attempt1'))
    act(() => {
      useStore.getState().answerQuestion('q1', 'two')
      useStore.getState().updateTestTimer(0)
      window.dispatchEvent(new Event('online'))
    })
    await tick()
    expect(save).not.toHaveBeenCalled()
    expect(useStore.getState().test.pendingAnswers).toEqual({ q1: 'two' })
    unmount()
  })

  it('pauses retries on disagreement and sends the chosen edit against the latest revision', async () => {
    const { resolveAnswer } = await import('../utils/attemptDraft')
    const save = vi
      .spyOn(testsAService, 'batchAutosave')
      .mockRejectedValueOnce({
        code: 'DRAFT_CHANGED',
        details: { attempt_id: 'attempt1', draft_revision: 1, answers: { q1: 'other' } },
      })
      .mockResolvedValueOnce({ ...saved, data: { ...saved.data, draft_revision: 2 } })
    useStore.setState(state => ({ test: { ...state.test, draftRevision: 0 } }))
    const { unmount } = renderHook(() => useAttemptAutosave('attempt1'))
    act(() => useStore.getState().answerQuestion('q1', 'mine'))
    await tick()
    expect(useStore.getState().test.conflicts).toEqual(['q1'])
    await act(async () => {
      await vi.advanceTimersByTimeAsync(12000)
    })
    expect(save).toHaveBeenCalledTimes(1)
    act(() => useStore.setState(state => ({ test: resolveAnswer(state.test, 'q1', true) })))
    await tick()
    expect(save).toHaveBeenLastCalledWith(
      'algebra',
      { q1: 'mine' },
      'attempt1',
      undefined,
      false,
      1
    )
    expect(useStore.getState().test).toMatchObject({
      savedAnswers: { q1: 'mine' },
      draftRevision: 2,
      pendingAnswers: {},
      conflicts: [],
    })
    unmount()
  })
})
