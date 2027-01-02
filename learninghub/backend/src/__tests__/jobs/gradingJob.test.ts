import { startGradingJob, stopGradingJob, wakeGradingJob } from '../../jobs/gradingJob'
import { claimGradeTasks } from '../../services/gradeTasks'
import { runGradeTask } from '../../services/subjectiveGrading'

jest.mock('../../services/gradeTasks', () => ({ claimGradeTasks: jest.fn(), GRADE_BATCH_SIZE: 2 }))
jest.mock('../../services/subjectiveGrading', () => ({ runGradeTask: jest.fn() }))
jest.mock('../../utils/metrics', () => ({ gradeTaskOutcomes: { inc: jest.fn() } }))
jest.mock('../../utils/logger', () => ({ warn: jest.fn() }))

const claim = claimGradeTasks as jest.Mock
const grade = runGradeTask as jest.Mock

beforeEach(() => {
  jest.useFakeTimers()
  claim.mockReset().mockResolvedValue([])
  grade.mockReset().mockResolvedValue('graded')
})
afterEach(() => {
  stopGradingJob()
  jest.useRealTimers()
})

it('coalesces wake-ups and drains a full batch before claiming more work', async () => {
  let finish!: () => void
  const blocked = new Promise<void>(resolve => {
    finish = resolve
  })
  claim.mockResolvedValueOnce([{}, {}])
  grade.mockImplementationOnce(() => blocked)
  startGradingJob()
  startGradingJob()
  await jest.advanceTimersByTimeAsync(1)
  expect(grade).toHaveBeenCalledTimes(2)
  wakeGradingJob()
  wakeGradingJob()
  await jest.advanceTimersByTimeAsync(120000)
  expect(claim).toHaveBeenCalledTimes(1)
  finish()
  await jest.advanceTimersByTimeAsync(10)
  expect(claim).toHaveBeenCalledTimes(2)
  stopGradingJob()
  wakeGradingJob()
  await jest.advanceTimersByTimeAsync(120000)
  expect(claim).toHaveBeenCalledTimes(2)
})

it('backs off after a database failure and accepts a new submission during idle time', async () => {
  claim.mockRejectedValueOnce(new Error('database busy'))
  startGradingJob()
  await jest.advanceTimersByTimeAsync(14000)
  expect(claim).toHaveBeenCalledTimes(1)
  await jest.advanceTimersByTimeAsync(1001)
  expect(claim).toHaveBeenCalledTimes(2)
  wakeGradingJob()
  await jest.advanceTimersByTimeAsync(1)
  expect(claim).toHaveBeenCalledTimes(3)
})
