import { describe, it, expect, vi, beforeEach } from 'vitest'
import { problemService } from './problemService'
import { fetchApi } from '../utils/api'

vi.mock('../utils/api', () => ({
  fetchApi: vi.fn(),
}))

describe('problemService honest failure handling', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
  })

  it('does not fabricate AC when submitSolution fails', async () => {
    vi.mocked(fetchApi).mockRejectedValueOnce(new Error('Network offline'))
    const res = await problemService.submitSolution('two-sum', 'javascript', 'return []')
    expect(res.status).toBe('error')
    expect(res.data.status).not.toBe('AC')
    expect(res.data.passed_tests).toBe(0)
    expect(localStorage.getItem('dsa_submissions_two-sum')).toBeNull()
  })

  it('does not fabricate AC when runCode fails', async () => {
    vi.mocked(fetchApi).mockRejectedValueOnce(new Error('Judge unavailable'))
    const res = await problemService.runCode('two-sum', 'javascript', 'return []')
    expect(res.status).toBe('error')
    expect(res.data.status).not.toBe('AC')
    expect(res.data.passed_tests).toBe(0)
  })

  it('returns honest error with null data from getDsaStats on network failure', async () => {
    vi.mocked(fetchApi).mockRejectedValueOnce(new Error('Network offline'))
    const res = await problemService.getDsaStats()
    expect(res.status).toBe('error')
    expect(res.data).toBeNull()
    expect(res.isFallback).toBe(false)
    expect(res.meta).toEqual({ isFallback: false, reason: 'offline' })
    expect(res.message).toBe('Unable to load DSA statistics right now.')
  })

  it('returns honest error with null data from getDsaStats when response data is missing', async () => {
    vi.mocked(fetchApi).mockResolvedValueOnce({ status: 'success', data: undefined })
    const res = await problemService.getDsaStats()
    expect(res.status).toBe('error')
    expect(res.data).toBeNull()
    expect(res.isFallback).toBe(false)
    expect(res.meta).toEqual({ isFallback: false, reason: 'empty_response' })
  })

  it('rejects error status payloads in getDsaStats and encodes getSubmissions problemId', async () => {
    vi.mocked(fetchApi).mockResolvedValueOnce({
      status: 'error',
      data: { solved_problems: 99 },
    })
    const statsRes = await problemService.getDsaStats()
    expect(statsRes.status).toBe('error')
    expect(statsRes.data).toBeNull()

    vi.mocked(fetchApi).mockResolvedValueOnce({ status: 'success', data: [] })
    await problemService.getSubmissions('a/b/../c')
    expect(fetchApi).toHaveBeenLastCalledWith('/problems/a%2Fb%2F..%2Fc/submissions')
  })

  it('tags offline fallback responses from getProblems and filters by difficulty, search, and status', async () => {
    vi.mocked(fetchApi).mockRejectedValueOnce(new Error('Network offline'))
    const res = await problemService.getProblems({
      difficulty: 'EASY',
      search: 'two sum',
      status: 'UNATTEMPTED',
    })
    expect(res.status).toBe('success')
    expect(res.isFallback).toBe(true)
    expect(res.meta).toEqual({ isFallback: true, reason: 'offline' })
    expect(res.message).toContain('offline sample problems')
    expect(!Array.isArray(res.data)).toBe(true)
    if (!Array.isArray(res.data)) {
      expect(res.data.results.map(p => p.slug)).toEqual(['two-sum'])
      expect(res.data.total).toBe(1)
      expect(res.data.page).toBe(1)
      expect(res.data.pages).toBe(1)
    }

    vi.mocked(fetchApi).mockRejectedValueOnce(new Error('Network offline'))
    const solvedRes = await problemService.getProblems({ status: 'SOLVED' })
    if (!Array.isArray(solvedRes.data)) {
      expect(solvedRes.data.results).toHaveLength(0)
      expect(solvedRes.data.total).toBe(0)
    }
  })

  it('does not tag live getProblems responses as fallback', async () => {
    vi.mocked(fetchApi).mockResolvedValueOnce({
      status: 'success',
      data: { results: [], total: 0, page: 1, pages: 1 },
    })
    const res = await problemService.getProblems()
    expect(res.status).toBe('success')
    expect(res.isFallback).toBeUndefined()
    expect(res.meta).toBeUndefined()
  })

  it('tags known offline slug fallback and returns not_found error for unknown slugs in getProblem', async () => {
    vi.mocked(fetchApi).mockRejectedValueOnce(new Error('Network offline'))
    const knownRes = await problemService.getProblem('binary-search')
    expect(fetchApi).toHaveBeenCalledWith('/problems/binary-search')
    expect(knownRes.status).toBe('success')
    expect(knownRes.isFallback).toBe(true)
    expect(knownRes.meta).toEqual({ isFallback: true, reason: 'offline' })
    expect(knownRes.data?.slug).toBe('binary-search')

    vi.mocked(fetchApi).mockRejectedValueOnce(new Error('Network offline'))
    const unknownRes = await problemService.getProblem('does not exist/here')
    expect(fetchApi).toHaveBeenCalledWith('/problems/does%20not%20exist%2Fhere')
    expect(unknownRes.status).toBe('error')
    expect(unknownRes.isFallback).toBe(true)
    expect(unknownRes.meta).toEqual({ isFallback: true, reason: 'not_found' })
    expect(unknownRes.data).toBeNull()
    expect(unknownRes.message).toBe(
      'Problem "does not exist/here" could not be loaded while offline.'
    )
  })

  it('guards nullish fetchApi responses in getProblem without returning Two Sum', async () => {
    vi.mocked(fetchApi).mockResolvedValueOnce(undefined)
    const res = await problemService.getProblem('unknown-problem-id')
    expect(res.status).toBe('error')
    expect(res.data).toBeNull()
    expect(res.meta).toEqual({ isFallback: true, reason: 'not_found' })
  })
})
