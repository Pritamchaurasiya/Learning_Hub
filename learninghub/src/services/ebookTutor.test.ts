import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchApi } from '../utils/api'
import { chapterExcerpts, explainSelection, studySummary, TutorLimit } from './ebookTutor'

vi.mock('../utils/api', () => ({ fetchApi: vi.fn() }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

function connect() {
  vi.mocked(fetchApi).mockResolvedValue({ data: { ticket: 'single-use' } })
  const send = vi.fn().mockResolvedValueOnce(Response.json({ profile: 'account' }))
  vi.stubGlobal('fetch', send)
  return send
}

describe('ebook tutor', () => {
  it('keeps beginning, middle and end within the UTF-8 limit', () => {
    expect(chapterExcerpts('Raft leader')).toBe('Raft leader')
    const value = chapterExcerpts(
      'Start ' + 'पढ़ाई 📖'.repeat(900) + ' middle ' + 'पढ़ाई 📖'.repeat(900) + ' end'
    )
    expect(value).toMatch(/^Start .*middle.*end$/)
    expect(value.length).toBeLessThanOrEqual(2600)
    expect(new TextEncoder().encode(JSON.stringify(value)).length).toBeLessThanOrEqual(3480)
  })
  it('exchanges the ticket once and only sends book excerpts for study', async () => {
    const send = connect().mockResolvedValueOnce(
      Response.json({ summary: 'Raft', keyTakeaways: ['A leader replicates entries.'] })
    )
    expect((await studySummary('Leader election', 'Hinglish')).summary).toBe('Raft')
    expect(fetchApi).toHaveBeenCalledWith('/ai/tutor/launch', { method: 'POST', body: '{}' })
    expect(send.mock.calls[0][0]).toBe('/api/studio/session')
    expect(send.mock.calls[1][0]).toBe('/api/studio/coach')
    const body = send.mock.calls[1][1].body
    expect(JSON.parse(body)).toMatchObject({
      mode: 'Summary',
      source: 'Leader election',
      language: 'Hinglish',
      history: [],
    })
    expect(body).not.toContain('single-use')
  })
  it('does not send content to a guest session', async () => {
    vi.mocked(fetchApi).mockResolvedValue({ data: { ticket: 'single-use' } })
    const send = vi.fn().mockResolvedValueOnce(Response.json({ profile: 'device' }))
    vi.stubGlobal('fetch', send)
    await expect(studySummary('Material', 'English')).rejects.toThrow()
    expect(send).toHaveBeenCalledTimes(1)
  })
  it('rejects partial summaries and respects the daily limit without retrying', async () => {
    connect().mockResolvedValueOnce(Response.json({ summary: 'No evidence', keyTakeaways: [] }))
    await expect(studySummary('A chapter', 'English')).rejects.toThrow('Incomplete')
    const send = connect().mockResolvedValueOnce(
      Response.json({ error: 'Daily limit' }, { status: 429 })
    )
    await expect(explainSelection('A paragraph', 'हिन्दी')).rejects.toBeInstanceOf(TutorLimit)
    expect(send).toHaveBeenCalledTimes(2)
  })
})
