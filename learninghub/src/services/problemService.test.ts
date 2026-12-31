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
})
