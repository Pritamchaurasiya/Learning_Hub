import { useState, useEffect, useCallback, useRef } from 'react'
import type { EbookHighlight, EbookBookmark, HighlightColor } from '../types/ebook'
import { ebookService } from '../services/ebookService'

function createLocalId(prefix: string): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2, 10)
  return `${prefix}_${Date.now()}_${randomPart}`
}

function highlightKey(highlight: EbookHighlight): string {
  return JSON.stringify([
    highlight.chapterId,
    highlight.startOffset,
    highlight.endOffset,
    highlight.text,
  ])
}

export function useEbookAnnotations(ebookId: string, chapterId: string, owner?: string) {
  // Never assign earlier, unowned notes to the next person using a shared device.
  const scope = owner ? JSON.stringify([owner, ebookId]) : ebookId
  const storageKeyHighlights = `lh_ebook_highlights_${scope}`
  const storageKeyBookmarks = `lh_ebook_bookmarks_${scope}`
  const inFlight = useRef(new Set<string>())
  const deletedWhileSyncing = useRef(new Set<string>())
  const [syncTick, setSyncTick] = useState(0)

  const [highlights, setHighlights] = useState<EbookHighlight[]>(() => {
    try {
      const saved = localStorage.getItem(storageKeyHighlights)
      const entries = saved ? JSON.parse(saved) : []
      return Array.isArray(entries) ? entries : []
    } catch {
      return []
    }
  })

  const [bookmarks, setBookmarks] = useState<EbookBookmark[]>(() => {
    try {
      const saved = localStorage.getItem(storageKeyBookmarks)
      const entries = saved ? JSON.parse(saved) : []
      return Array.isArray(entries) ? entries : []
    } catch {
      return []
    }
  })

  useEffect(() => {
    try {
      localStorage.setItem(storageKeyHighlights, JSON.stringify(highlights))
    } catch {}
  }, [highlights, storageKeyHighlights])

  useEffect(() => {
    try {
      localStorage.setItem(storageKeyBookmarks, JSON.stringify(bookmarks))
    } catch {}
  }, [bookmarks, storageKeyBookmarks])

  // The local copy stays available offline. A successful server fetch replaces
  // stale synchronized records while preserving unsynchronized local additions.
  useEffect(() => {
    if (!owner) return
    let cancelled = false
    void ebookService
      .getHighlights(ebookId)
      .then(remoteHighlights => {
        if (cancelled) return
        setHighlights(previous => {
          const consumedLocal = new Set<string>()
          const remote = remoteHighlights.map(serverItem => {
            const localMatch = previous.find(
              item =>
                !consumedLocal.has(item.id) &&
                ((item.serverId && item.serverId === serverItem.serverId) ||
                  (!item.serverId && highlightKey(item) === highlightKey(serverItem)))
            )
            if (!localMatch) return serverItem
            consumedLocal.add(localMatch.id)
            const noteChanged = localMatch.note !== serverItem.note
            return {
              ...serverItem,
              id: localMatch.id,
              note: localMatch.note,
              pendingNoteSync: noteChanged,
            }
          })
          const remoteKeys = new Set(remote.map(highlightKey))
          const pendingLocal = previous.filter(
            item =>
              !consumedLocal.has(item.id) &&
              (!item.serverId || item.pendingNoteSync) &&
              !remoteKeys.has(highlightKey(item))
          )
          return [...remote, ...pendingLocal]
        })
      })
      .catch(() => {
        // Keep the local annotations available when the server is offline.
      })
    return () => {
      cancelled = true
    }
  }, [owner, ebookId])

  const syncPendingHighlights = useCallback(
    (items: EbookHighlight[]) => {
      if (!owner) return
      for (const item of items) {
        const needsCreate = !item.serverId
        const needsNoteUpdate = !!item.serverId && !!item.pendingNoteSync
        if ((!needsCreate && !needsNoteUpdate) || inFlight.current.has(item.id)) continue

        inFlight.current.add(item.id)
        let succeeded = false
        const operation = needsCreate
          ? ebookService.saveHighlight(ebookId, {
              chapterId: item.chapterId,
              text: item.text,
              color: item.color,
              startOffset: item.startOffset,
              endOffset: item.endOffset,
              note: item.note,
            })
          : ebookService.updateHighlightNote(ebookId, item.serverId ?? '', item.note ?? '')

        void operation
          .then(saved => {
            succeeded = true
            if (deletedWhileSyncing.current.delete(item.id)) {
              void ebookService
                .deleteHighlight(ebookId, saved.serverId ?? saved.id)
                .catch(() => {
                  // If deletion cannot reach the server, show the persisted item again.
                  setHighlights(previous =>
                    previous.some(current => current.serverId === saved.serverId)
                      ? previous
                      : [saved, ...previous]
                  )
                })
              return
            }
            setHighlights(previous =>
              previous.map(current => {
                if (current.id !== item.id) return current
                const noteIsUnchanged = current.note === item.note
                return {
                  ...current,
                  serverId: saved.serverId ?? saved.id,
                  note: noteIsUnchanged ? saved.note : current.note,
                  pendingNoteSync: !noteIsUnchanged,
                }
              })
            )
          })
          .catch(() => {
            if (deletedWhileSyncing.current.delete(item.id)) return
            // Failed writes remain local and retry on the next online event or edit.
          })
          .finally(() => {
            inFlight.current.delete(item.id)
            if (succeeded) setSyncTick(value => value + 1)
          })
      }
    },
    [owner, ebookId]
  )

  useEffect(() => {
    syncPendingHighlights(highlights)
  }, [highlights, syncPendingHighlights, syncTick])

  useEffect(() => {
    const retryWhenOnline = () => setSyncTick(value => value + 1)
    window.addEventListener('online', retryWhenOnline)
    return () => window.removeEventListener('online', retryWhenOnline)
  }, [])

  const addHighlight = useCallback(
    (
      text: string,
      color: HighlightColor = 'yellow',
      note?: string,
      anchor?: { startOffset: number; endOffset: number }
    ) => {
      const newHighlight: EbookHighlight = {
        id: createLocalId('hl'),
        chapterId,
        text,
        color,
        startOffset: anchor?.startOffset ?? 0,
        endOffset: anchor?.endOffset ?? text.length,
        note,
        createdAt: new Date().toISOString(),
      }
      setHighlights(previous => [newHighlight, ...previous])
      return newHighlight
    },
    [chapterId]
  )

  const removeHighlight = useCallback(
    (id: string) => {
      const current = highlights.find(item => item.id === id)
      if (!current) return
      const removeLocal = () => setHighlights(previous => previous.filter(item => item.id !== id))

      if (!current.serverId && inFlight.current.has(id)) {
        deletedWhileSyncing.current.add(id)
        removeLocal()
        return
      }

      if (owner && current.serverId) {
        void ebookService
          .deleteHighlight(ebookId, current.serverId)
          .then(removeLocal)
          .catch(() => {
            // Keep the annotation visible until the server confirms deletion.
          })
        return
      }
      removeLocal()
    },
    [highlights, owner, ebookId]
  )

  const updateHighlightNote = useCallback(
    (id: string, note: string) => {
      setHighlights(previous =>
        previous.map(item =>
          item.id === id
            ? { ...item, note, pendingNoteSync: !!owner && !!item.serverId }
            : item
        )
      )
    },
    [owner]
  )

  const toggleBookmark = useCallback(
    (chapterTitle: string, note?: string) => {
      setBookmarks(previous => {
        const exists = previous.some(bookmark => bookmark.chapterId === chapterId)
        if (exists) {
          return previous.filter(bookmark => bookmark.chapterId !== chapterId)
        }
        const newBookmark: EbookBookmark = {
          id: createLocalId('bm'),
          chapterId,
          chapterTitle,
          note,
          createdAt: new Date().toISOString(),
        }
        return [newBookmark, ...previous]
      })
    },
    [chapterId]
  )

  const isBookmarked = bookmarks.some(bookmark => bookmark.chapterId === chapterId)

  const exportStudyGuideMarkdown = useCallback(
    (ebookTitle: string) => {
      const lines: string[] = []
      lines.push(`# Study Guide: ${ebookTitle}`)
      lines.push(`Generated on ${new Date().toLocaleDateString()}\n`)
      lines.push('## Highlights & Key Takeaways\n')

      highlights.forEach((highlight, index) => {
        lines.push(`### ${index + 1}. [${highlight.color.toUpperCase()}] Highlight`)
        lines.push(`> "${highlight.text}"\n`)
        if (highlight.note) lines.push(`*Note: ${highlight.note}*\n`)
      })

      if (bookmarks.length > 0) {
        lines.push('## Bookmarked Sections\n')
        bookmarks.forEach(bookmark => {
          lines.push(
            `- **${bookmark.chapterTitle}** (Bookmarked ${
              new Date(bookmark.createdAt).toLocaleDateString()
            })`
          )
        })
      }

      return lines.join('\n')
    },
    [highlights, bookmarks]
  )

  return {
    highlights,
    chapterHighlights: highlights.filter(highlight => highlight.chapterId === chapterId),
    bookmarks,
    isBookmarked,
    addHighlight,
    removeHighlight,
    updateHighlightNote,
    toggleBookmark,
    exportStudyGuideMarkdown,
  }
}
