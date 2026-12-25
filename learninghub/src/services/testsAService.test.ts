import { describe, it, expect, vi, beforeEach } from 'vitest'
import { testsAService } from './testsAService'
import { fetchApi } from '../utils/api'

// Mock fetchApi
vi.mock('../utils/api', () => ({
  fetchApi: vi.fn(),
}))

describe('testsAService', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('requests fresh contest time on each heartbeat', async () => {
    vi.mocked(fetchApi).mockResolvedValueOnce({ data: { remainingSeconds: 80 } })
    await testsAService.getRemainingTime('exam/1')
    expect(fetchApi).toHaveBeenCalledWith('/tests/exam%2F1/time', {
      bypassCache: true,
      cache: 'no-store',
    })
  })

  describe('getTests', () => {
    it('fetches tests with no filters', async () => {
      const mockResponse = { data: { results: [{ id: '1', title: 'Test 1' }] }, status: 'success' }
      vi.mocked(fetchApi).mockResolvedValueOnce(mockResponse)

      const result = await testsAService.getTests()
      expect(fetchApi).toHaveBeenCalledWith('/tests')
      expect(result.data.length).toBe(1)
      expect(result.data[0].id).toBe('1')
    })

    it('preserves an empty catalog and surfaces service failures', async () => {
      vi.mocked(fetchApi).mockResolvedValueOnce({ data: { results: [] } })
      expect((await testsAService.getTests()).data).toEqual([])
      vi.mocked(fetchApi).mockRejectedValueOnce(new Error('Connection lost'))
      await expect(testsAService.getTests()).rejects.toThrow('Connection lost')
      vi.mocked(fetchApi).mockResolvedValueOnce({ data: {} })
      await expect(testsAService.getTests()).rejects.toThrow('Invalid test catalog')
    })

    it('fetches tests with filters', async () => {
      const mockResponse = { data: [{ id: '1', title: 'Test 1' }] }
      vi.mocked(fetchApi).mockResolvedValueOnce(mockResponse)

      await testsAService.getTests({ exam: 'NEET', difficulty: 'hard' })
      expect(fetchApi).toHaveBeenCalledWith('/tests?exam=NEET&difficulty=hard')
    })
  })

  describe('getTest', () => {
    it('fetches single test by ID', async () => {
      const mockResponse = { data: { quiz: { id: 'test-1', title: 'Sample' } } }
      vi.mocked(fetchApi).mockResolvedValueOnce(mockResponse)

      const result = await testsAService.getTest('test-1')
      expect(fetchApi).toHaveBeenCalledWith('/tests/test-1')
      expect(result.data.id).toBe('test-1')
    })
  })

  describe('generateTest', () => {
    it('calls AI generate-test endpoint', async () => {
      vi.mocked(fetchApi).mockResolvedValueOnce({ data: { id: 'ai-1' } })

      const config = { topic: 'Math', difficulty: 'easy' }
      await testsAService.generateTest(config)

      expect(fetchApi).toHaveBeenCalledWith('/ai/generate-test', {
        method: 'POST',
        body: JSON.stringify(config),
      })
    })
  })

  describe('startTest', () => {
    it('starts a test and returns attempt data', async () => {
      vi.mocked(fetchApi).mockResolvedValueOnce({ data: { attemptId: 'att-1' } })

      await testsAService.startTest('test-1')
      expect(fetchApi).toHaveBeenCalledWith('/tests/test-1/start', {
        method: 'POST',
        body: '{}',
      })
    })
  })

  describe('autosaveAnswer and batchAutosave', () => {
    it('autosaves single answer', async () => {
      vi.mocked(fetchApi).mockResolvedValueOnce({ data: { saved: true } })

      await testsAService.autosaveAnswer('test-1', 'q-1', 'opt-1', 'att-1')
      expect(fetchApi).toHaveBeenCalledWith('/tests/test-1/autosave', {
        method: 'POST',
        body: JSON.stringify({ answers: { 'q-1': 'opt-1' }, attempt_id: 'att-1' }),
      })
    })

    it('autosaves batch answers', async () => {
      vi.mocked(fetchApi).mockResolvedValueOnce({ data: { saved: true } })

      await testsAService.batchAutosave('test-1', { 'q-1': 'opt-1' }, 'att-1')
      expect(fetchApi).toHaveBeenCalledWith('/tests/test-1/autosave', {
        method: 'POST',
        body: JSON.stringify({ answers: { 'q-1': 'opt-1' }, attempt_id: 'att-1' }),
      })
    })

    it('sends keepalive only when asked, so leave-flushes survive page unload', async () => {
      vi.mocked(fetchApi).mockResolvedValue({ data: { saved: true } })

      await testsAService.batchAutosave('test-1', { 'q-1': 'opt-1' }, 'att-1', ['s-1'], true)
      expect(fetchApi).toHaveBeenLastCalledWith(
        '/tests/test-1/autosave',
        expect.objectContaining({ method: 'POST', keepalive: true })
      )

      await testsAService.batchAutosave('test-1', { 'q-1': 'opt-1' }, 'att-1')
      expect(vi.mocked(fetchApi).mock.lastCall?.[1]).not.toHaveProperty('keepalive')
    })
  })

  describe('submitTest', () => {
    it('submits a test', async () => {
      vi.mocked(fetchApi).mockResolvedValueOnce({ data: { score: 100 } })

      await testsAService.submitTest('test-1', { 'q-1': 'opt-1' }, 120, 'att-1')
      expect(fetchApi).toHaveBeenCalledWith('/tests/test-1/submit', {
        method: 'POST',
        body: JSON.stringify({ answers: { 'q-1': 'opt-1' }, timeTaken: 120, attempt_id: 'att-1' }),
      })
    })
  })

  describe('getResult and getAttemptResult', () => {
    it('gets test result', async () => {
      vi.mocked(fetchApi).mockResolvedValueOnce({ data: { score: 90 } })
      await testsAService.getResult('test-1')
      expect(fetchApi).toHaveBeenCalledWith('/tests/test-1/result')
    })

    it('gets attempt result with normalization', async () => {
      vi.mocked(fetchApi).mockResolvedValueOnce({
        data: { id: 'att-1', score: 85, question_results: [] },
      })
      const res = await testsAService.getAttemptResult('att-1')
      expect(fetchApi).toHaveBeenCalledWith('/tests/attempts/att-1', { bypassCache: true })
      expect(res.data.score).toBe(85)
    })
  })

  it.each([
    { id: 'att-2', score: 85 },
    { id: 'att-1', score: null },
    { id: 'att-1', score: 0, status: 'IN_PROGRESS' },
    { id: 'att-1', mode: 'ADAPTIVE', score: 88, question_results: [] },
  ])('keeps incomplete and mismatched grades off the results screen', async data => {
    vi.mocked(fetchApi).mockResolvedValueOnce({ data })
    await expect(testsAService.getAttemptResult('att-1')).rejects.toThrow(/try again/i)
  })

  it('preserves a verified zero grade and an incorrect response', async () => {
    vi.mocked(fetchApi).mockResolvedValueOnce({
      data: {
        attemptId: 'att-1',
        status: 'COMPLETED',
        mode: 'ADAPTIVE',
        score: 0,
        questionResults: [
          { questionId: 'first', isCorrect: false, selectedOptions: [{ id: 'a', text: 'A' }] },
        ],
      },
    })
    const result = await testsAService.getAttemptResult('att-1')
    expect(result.data.score).toBe(0)
    expect(result.data.incorrect_count).toBe(1)
    expect(result.data.question_results[0].is_correct).toBe(false)
  })

  describe('Attempts list', () => {
    it('gets user attempts via getAttempts', async () => {
      vi.mocked(fetchApi).mockResolvedValueOnce({
        data: { results: [{ id: 'att-1', status: 'completed' }] },
      })
      const res = await testsAService.getAttempts()
      expect(fetchApi).toHaveBeenCalledWith('/tests/attempts', { bypassCache: true })
      expect(res.data.length).toBe(1)
      expect(res.data[0].status).toBe('submitted')
    })

    it('gets user attempts via getMyResults', async () => {
      vi.mocked(fetchApi).mockResolvedValueOnce({
        data: {
          results: [
            { id: 'att-2', status: 'in_progress', time_remaining_seconds: 0 },
            { id: 'att-3', status: 'COMPLETED', grading_status: 'review', passed: null },
          ],
          topics: [{ topic: 'Trees', correct: 2, attempts: 3 }],
        },
      })
      const res = await testsAService.getMyResults()
      expect(fetchApi).toHaveBeenCalledWith('/tests/attempts?insights=true', {
        bypassCache: true,
        signal: undefined,
      })
      expect(res.data[1]).toMatchObject({ grading_status: 'review', passed: null })
      expect(res.topics).toEqual([{ topic: 'Trees', correct: 2, attempts: 3 }])
      expect(res.data[0].status).toBe('in_progress')
      expect(res.data[0].time_remaining_seconds).toBe(0)
    })

    it('keeps the current page for a compact unchanged response and scopes the cursor', async () => {
      const previous = {
        status: 'success',
        topics: [],
        data: [],
        page: {
          revision: 'r1',
          pending: 1,
          waiting: 2,
          passed: 4,
          total: 9,
          graded: 7,
          average: 52,
          best: 95,
          trend: [],
          next: null,
        },
      }
      vi.mocked(fetchApi).mockResolvedValueOnce({ data: { unchanged: true } })
      const value = await testsAService.getMyResults(undefined, {
        view: 'FAILED',
        after: 'older&a',
        previous,
      })
      expect(fetchApi).toHaveBeenCalledWith(
        '/tests/attempts?insights=true&pageSize=12&view=FAILED&after=older%26a&revision=r1',
        expect.objectContaining({ bypassCache: true })
      )
      expect(value).toBe(previous)
    })

    it('gets specific attempt detail', async () => {
      vi.mocked(fetchApi).mockResolvedValueOnce({ data: { id: 'att-3' } })
      await testsAService.getAttempt('att-3')
      expect(fetchApi).toHaveBeenCalledWith('/tests/attempts/att-3', { bypassCache: true })
    })
  })

  describe('listTests', () => {
    it('lists all available tests', async () => {
      vi.mocked(fetchApi).mockResolvedValueOnce({ data: [{ id: '1' }] })
      const res = await testsAService.listTests()
      expect(fetchApi).toHaveBeenCalledWith('/tests')
      expect(res.data[0].id).toBe('1')
    })
  })
})
