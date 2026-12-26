import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchApi } from '../utils/api'
import { ebookService } from './ebookService'

vi.mock('../utils/api', () => ({ fetchApi: vi.fn() }))
vi.mock('./ebookTutor', () => ({
  usesStudio: () => false,
  explainSelection: vi.fn(),
  studySummary: vi.fn(),
}))

const record = {
  id: 'highlight-1',
  chapterId: 'chapter-1',
  text: 'Important passage',
  color: 'coral',
  startOffset: 12,
  endOffset: 30,
  note: 'Exam point',
  createdAt: '2026-12-26T10:00:00.000Z',
}

afterEach(() => {
  vi.resetAllMocks()
})

describe('ebook annotation API', () => {
  it('loads server annotations and attaches a server identity', async () => {
    vi.mocked(fetchApi).mockResolvedValueOnce({ data: [record] })

    const result = await ebookService.getHighlights('book/1')

    expect(fetchApi).toHaveBeenCalledWith('/ebooks/book%2F1/highlights', {
      bypassCache: true,
      signal: undefined,
    })
    expect(result).toEqual([{ ...record, serverId: record.id }])
  })

  it('creates a validated local annotation on the server', async () => {
    vi.mocked(fetchApi).mockResolvedValueOnce({ data: record })

    const result = await ebookService.saveHighlight('book-1', {
      chapterId: 'chapter-1',
      text: 'Important passage',
      color: 'coral',
      startOffset: 12,
      endOffset: 30,
      note: 'Exam point',
    })

    expect(fetchApi).toHaveBeenCalledWith('/ebooks/book-1/highlights', {
      method: 'POST',
      body: JSON.stringify({
        chapterId: 'chapter-1',
        text: 'Important passage',
        color: 'coral',
        startOffset: 12,
        endOffset: 30,
        note: 'Exam point',
      }),
    })
    expect(result.serverId).toBe('highlight-1')
  })

  it('updates notes and deletes only through the owner-scoped API routes', async () => {
    vi.mocked(fetchApi)
      .mockResolvedValueOnce({ data: { ...record, note: 'Review again' } })
      .mockResolvedValueOnce({ data: { deleted: true } })

    const updated = await ebookService.updateHighlightNote('book-1', 'highlight-1', 'Review again')
    await ebookService.deleteHighlight('book-1', 'highlight-1')

    expect(fetchApi).toHaveBeenNthCalledWith(1, '/ebooks/book-1/highlights/highlight-1', {
      method: 'PATCH',
      body: JSON.stringify({ note: 'Review again' }),
    })
    expect(fetchApi).toHaveBeenNthCalledWith(2, '/ebooks/book-1/highlights/highlight-1', {
      method: 'DELETE',
    })
    expect(updated.note).toBe('Review again')
  })

  it('rejects malformed API data instead of presenting it as a synced highlight', async () => {
    vi.mocked(fetchApi).mockResolvedValueOnce({ data: { not: 'an array' } })
    await expect(ebookService.getHighlights('book-1')).rejects.toThrow(
      'Invalid ebook highlights response'
    )
  })
})
