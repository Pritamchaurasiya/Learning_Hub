import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ebookService } from '../services/ebookService'
import { useEbookAnnotations } from './useEbookAnnotations'

vi.mock('../services/ebookService', () => ({
  ebookService: {
    getHighlights: vi.fn(),
    saveHighlight: vi.fn(),
    updateHighlightNote: vi.fn(),
    deleteHighlight: vi.fn(),
  },
}))

const persisted = {
  id: 'server-highlight-1',
  serverId: 'server-highlight-1',
  chapterId: 'chapter-1',
  text: 'Important passage',
  color: 'yellow' as const,
  startOffset: 0,
  endOffset: 18,
  note: 'Initial',
  createdAt: '2026-12-26T10:00:00.000Z',
}

describe('useEbookAnnotations', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
    vi.mocked(ebookService.getHighlights).mockResolvedValue([])
    vi.mocked(ebookService.saveHighlight).mockResolvedValue(persisted)
    vi.mocked(ebookService.updateHighlightNote).mockResolvedValue({
      ...persisted,
      note: 'Updated note',
    })
    vi.mocked(ebookService.deleteHighlight).mockResolvedValue()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('loads account highlights and synchronizes new highlights, edits and deletions', async () => {
    vi.mocked(ebookService.getHighlights).mockResolvedValueOnce([persisted])
    const newlySaved = {
      ...persisted,
      id: 'server-new-highlight',
      serverId: 'server-new-highlight',
      text: 'New passage',
      color: 'coral' as const,
      note: 'Review later',
    }
    vi.mocked(ebookService.saveHighlight).mockResolvedValueOnce(newlySaved)
    vi.mocked(ebookService.updateHighlightNote).mockResolvedValueOnce({
      ...newlySaved,
      note: 'Updated note',
    })
    const { result } = renderHook(() =>
      useEbookAnnotations('book-1', 'chapter-1', 'reader-1')
    )

    await waitFor(() => {
      expect(result.current.highlights.some(item => item.serverId === persisted.id)).toBe(true)
    })

    let localId = ''
    act(() => {
      localId = result.current.addHighlight('New passage', 'coral', 'Review later', {
        startOffset: 42,
        endOffset: 53,
      }).id
    })

    await waitFor(() => {
      expect(ebookService.saveHighlight).toHaveBeenCalledWith(
        'book-1',
        expect.objectContaining({
          chapterId: 'chapter-1',
          text: 'New passage',
          color: 'coral',
          note: 'Review later',
          startOffset: 42,
          endOffset: 53,
        })
      )
      expect(result.current.highlights.find(item => item.id === localId)?.serverId).toBe(
        newlySaved.id
      )
    })

    act(() => result.current.updateHighlightNote(localId, 'Updated note'))
    await waitFor(() => {
      expect(ebookService.updateHighlightNote).toHaveBeenCalledWith(
        'book-1',
        newlySaved.id,
        'Updated note'
      )
      expect(result.current.highlights.find(item => item.id === localId)?.pendingNoteSync).toBe(
        false
      )
    })

    act(() => result.current.removeHighlight(localId))
    await waitFor(() => {
      expect(ebookService.deleteHighlight).toHaveBeenCalledWith('book-1', newlySaved.id)
      expect(result.current.highlights.some(item => item.id === localId)).toBe(false)
    })
  })

  it('preserves cached server annotations when a refresh is unauthorized', async () => {
    const scope = JSON.stringify(['reader-1', 'book-1'])
    localStorage.setItem(`lh_ebook_highlights_${scope}`, JSON.stringify([persisted]))
    vi.mocked(ebookService.getHighlights).mockRejectedValueOnce(new Error('unauthorized'))

    const { result } = renderHook(() =>
      useEbookAnnotations('book-1', 'chapter-1', 'reader-1')
    )

    await waitFor(() => expect(ebookService.getHighlights).toHaveBeenCalledWith('book-1'))
    expect(result.current.highlights).toEqual([persisted])
    expect(
      JSON.parse(localStorage.getItem(`lh_ebook_highlights_${scope}`) || '[]')
    ).toEqual([persisted])
    expect(ebookService.saveHighlight).not.toHaveBeenCalled()
  })

  it('synchronizes a note edit made while the first highlight upload is in flight', async () => {
    let finishUpload!: (value: typeof persisted) => void
    vi.mocked(ebookService.saveHighlight).mockImplementationOnce(
      () =>
        new Promise(resolve => {
          finishUpload = resolve
        })
    )
    vi.mocked(ebookService.updateHighlightNote).mockResolvedValueOnce({
      ...persisted,
      id: 'server-concurrent',
      serverId: 'server-concurrent',
      text: 'Concurrent passage',
      note: 'Edited during upload',
    })
    const { result } = renderHook(() =>
      useEbookAnnotations('book-1', 'chapter-1', 'reader-1')
    )
    await waitFor(() => expect(ebookService.getHighlights).toHaveBeenCalled())

    let localId = ''
    act(() => {
      localId = result.current.addHighlight('Concurrent passage', 'yellow', 'Original note').id
    })
    await waitFor(() => expect(ebookService.saveHighlight).toHaveBeenCalledTimes(1))

    act(() => result.current.updateHighlightNote(localId, 'Edited during upload'))
    await act(async () => {
      finishUpload({
        ...persisted,
        id: 'server-concurrent',
        serverId: 'server-concurrent',
        text: 'Concurrent passage',
        note: 'Original note',
      })
    })

    await waitFor(() =>
      expect(ebookService.updateHighlightNote).toHaveBeenCalledWith(
        'book-1',
        'server-concurrent',
        'Edited during upload'
      )
    )
    await waitFor(() => {
      expect(result.current.highlights.find(item => item.id === localId)?.note).toBe(
        'Edited during upload'
      )
      expect(result.current.highlights.find(item => item.id === localId)?.pendingNoteSync).toBe(
        false
      )
    })
  })

  it('restores a highlight if deletion races its upload and the server delete fails', async () => {
    let finishUpload!: (value: typeof persisted) => void
    vi.mocked(ebookService.saveHighlight).mockImplementationOnce(
      () =>
        new Promise(resolve => {
          finishUpload = resolve
        })
    )
    vi.mocked(ebookService.deleteHighlight).mockRejectedValueOnce(new Error('offline'))

    const { result } = renderHook(() =>
      useEbookAnnotations('book-1', 'chapter-1', 'reader-1')
    )
    await waitFor(() => expect(ebookService.getHighlights).toHaveBeenCalled())

    let localId = ''
    act(() => {
      localId = result.current.addHighlight('Delete race passage').id
    })
    await waitFor(() => expect(ebookService.saveHighlight).toHaveBeenCalledTimes(1))

    act(() => result.current.removeHighlight(localId))
    expect(result.current.highlights.some(item => item.id === localId)).toBe(false)

    await act(async () => {
      finishUpload({
        ...persisted,
        id: 'server-delete-race',
        serverId: 'server-delete-race',
        text: 'Delete race passage',
      })
    })

    await waitFor(() => {
      expect(ebookService.deleteHighlight).toHaveBeenCalledWith('book-1', 'server-delete-race')
      expect(result.current.highlights.some(item => item.serverId === 'server-delete-race')).toBe(
        true
      )
    })
  })

  it('keeps local annotations offline and retries their upload after reconnect', async () => {
    vi.mocked(ebookService.saveHighlight)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(persisted)

    const { result } = renderHook(() =>
      useEbookAnnotations('book-1', 'chapter-1', 'reader-1')
    )
    await waitFor(() => expect(ebookService.getHighlights).toHaveBeenCalled())

    let localId = ''
    act(() => {
      localId = result.current.addHighlight('Offline passage').id
    })
    await waitFor(() => expect(ebookService.saveHighlight).toHaveBeenCalledTimes(1))
    expect(result.current.highlights.find(item => item.id === localId)?.serverId).toBeUndefined()

    await act(async () => {
      window.dispatchEvent(new Event('online'))
    })
    await waitFor(() => {
      expect(ebookService.saveHighlight).toHaveBeenCalledTimes(2)
      expect(result.current.highlights.find(item => item.id === localId)?.serverId).toBe(
        persisted.id
      )
    })
  })

  it('does not remove a server annotation when deletion fails', async () => {
    vi.mocked(ebookService.getHighlights).mockResolvedValueOnce([persisted])
    vi.mocked(ebookService.deleteHighlight).mockRejectedValueOnce(new Error('offline'))
    const { result } = renderHook(() =>
      useEbookAnnotations('book-1', 'chapter-1', 'reader-1')
    )
    await waitFor(() =>
      expect(result.current.highlights.some(item => item.serverId === persisted.id)).toBe(true)
    )

    const id = result.current.highlights[0].id
    act(() => result.current.removeHighlight(id))
    await waitFor(() =>
      expect(ebookService.deleteHighlight).toHaveBeenCalledWith('book-1', persisted.id)
    )
    expect(result.current.highlights.some(item => item.id === id)).toBe(true)
  })
})
