import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { watchGrades } from './useGradeRecovery'
import { testsAService } from '../services/testsAService'
import type { GradeSnapshot } from '../utils/subjectiveGrade'

vi.mock('../services/testsAService', () => ({ testsAService: { getGradeSnapshot: vi.fn() } }))
vi.mock('../stores/useStore', () => ({ useStore: {} }))
const fetchGrades = vi.mocked(testsAService.getGradeSnapshot)
const sample: GradeSnapshot = {
  testResultId: 'a',
  gradeRevision: 2,
  newTotalScore: 10,
  passed: true,
  percentage: 100,
  grades: [],
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  fetchGrades.mockReset().mockResolvedValue(sample)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

it('backs off after a failed request and stops on cleanup', async () => {
  const receive = vi.fn()
  fetchGrades.mockRejectedValueOnce(new Error('offline'))
  const stop = watchGrades('a', receive)
  await vi.advanceTimersByTimeAsync(11999)
  expect(fetchGrades).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(1)
  expect(receive).toHaveBeenCalledWith(sample)
  stop()
  await vi.advanceTimersByTimeAsync(60000)
  expect(fetchGrades).toHaveBeenCalledTimes(2)
})

it('pauses while hidden, resumes on return and drops responses after navigation', async () => {
  const receive = vi.fn()
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
  let finish!: (s: GradeSnapshot) => void
  fetchGrades.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        finish = resolve
      })
  )
  const stop = watchGrades('a', receive)
  await vi.advanceTimersByTimeAsync(60000)
  expect(fetchGrades).not.toHaveBeenCalled()
  hidden.mockReturnValue(false)
  document.dispatchEvent(new Event('visibilitychange'))
  await vi.advanceTimersByTimeAsync(32000)
  expect(fetchGrades).toHaveBeenCalledTimes(1)
  stop()
  expect(fetchGrades.mock.calls[0][1].aborted).toBe(true)
  finish(sample)
  await vi.advanceTimersByTimeAsync(1)
  expect(receive).not.toHaveBeenCalled()
})
