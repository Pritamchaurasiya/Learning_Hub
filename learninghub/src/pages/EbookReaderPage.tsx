import { chapterCards } from '../utils/chapterStudy'
import { fetchApi } from '../utils/api'
import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  BookOpen,
  Bookmark,
  FileText,
  Sliders,
  Volume2,
  Sparkles,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { SEO } from '../components/SEO'
import { useStore } from '../stores/useStore'
import { ebookService } from '../services/ebookService'
import { useEbookReader } from '../hooks/useEbookReader'
import { useEbookTTS } from '../hooks/useEbookTTS'
import { useEbookAnnotations } from '../hooks/useEbookAnnotations'
import { EbookViewer } from '../components/ebook/EbookViewer'
import { EbookSettingsModal } from '../components/ebook/EbookSettingsModal'
import { EbookTOCDrawer } from '../components/ebook/EbookTOCDrawer'
import { EbookNotesDrawer } from '../components/ebook/EbookNotesDrawer'
import { EbookSelectionMenu } from '../components/ebook/EbookSelectionMenu'
import { EbookAIStudyTools } from '../components/ebook/EbookAIStudyTools'
import { EbookFlashcardDeck } from '../components/ebook/EbookFlashcardDeck'
import { EbookTTSPlayerBar } from '../components/ebook/EbookTTSPlayerBar'

export default function EbookReaderPage() {
  const { id = 'ebook-dsa-handbook', chapterId } = useParams<{ id: string; chapterId?: string }>()
  const owner = useStore(state => state.auth.user?.id)
  return <Reader key={JSON.stringify([owner, id])} owner={owner} id={id} chapterId={chapterId} />
}
function Reader({ id, chapterId, owner }: { id: string; chapterId?: string; owner?: string }) {
  const navigate = useNavigate()
  const client = useQueryClient()
  const addToast = useStore(state => state.addToast)

  const [saveFailed, setSaveFailed] = useState(false)
  const [selectedTextPopover, setSelectedTextPopover] = useState<{
    text: string
    x: number
    y: number
  } | null>(null)
  const [isTTSActive, setIsTTSActive] = useState(false)

  const {
    settings,
    updateSetting,
    isTOCOpen,
    setIsTOCOpen,
    isSettingsOpen,
    setIsSettingsOpen,
    isNotesOpen,
    setIsNotesOpen,
    isAIToolsOpen,
    setIsAIToolsOpen,
    isFlashcardsOpen,
    setIsFlashcardsOpen,
  } = useEbookReader()

  const bookQuery = useQuery({
    queryKey: ['ebook-details', id],
    queryFn: () => ebookService.getEbookById(id),
  })

  const ebook = bookQuery.data
  const chapterQuery = useQuery({
    queryKey: ['ebook-chapters', id],
    queryFn: () => ebookService.getChapters(id),
  })

  const chapters = chapterQuery.data ?? []
  const selected = chapterId ? chapters.find(c => c.id === chapterId) : chapters[0]
  const currentChapter = selected ?? {
    id: '',
    title: '',
    contentMarkdown: '',
    ebookId: id,
    order: 0,
    estimatedReadTimeMins: 0,
  }
  const selectedId = selected?.id
  const bookId = ebook?.id
  useEffect(() => {
    if (!owner || !selectedId || !bookId) return
    setSaveFailed(false)
    let active = true
    const timer = window.setTimeout(() => {
      void fetchApi(`/ebooks/${encodeURIComponent(bookId)}/progress`, {
        method: 'POST',
        body: JSON.stringify({ chapterId: selectedId }),
      })
        .then(() => client.invalidateQueries({ queryKey: ['reading-list', owner] }))
        .catch(() => {
          if (active) setSaveFailed(true)
        })
    }, 350)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [bookId, selectedId, owner, client])

  const {
    highlights,
    bookmarks,
    isBookmarked,
    addHighlight,
    removeHighlight,
    updateHighlightNote,
    toggleBookmark,
    exportStudyGuideMarkdown,
  } = useEbookAnnotations(id, currentChapter.id, owner)

  const tts = useEbookTTS(currentChapter.contentMarkdown)

  const currentChapterIdx = chapters.findIndex(c => c.id === currentChapter.id)
  const prevChapter = currentChapterIdx > 0 ? chapters[currentChapterIdx - 1] : null
  const nextChapter =
    currentChapterIdx < chapters.length - 1 ? chapters[currentChapterIdx + 1] : null

  const handleSelectChapter = (newChapterId: string) => {
    void navigate(`/ebook/${encodeURIComponent(id)}/${encodeURIComponent(newChapterId)}`, {
      replace: true,
    })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleExportGuide = () => {
    const md = exportStudyGuideMarkdown(ebook?.title || 'Ebook')
    const blob = new Blob([md], { type: 'text/markdown' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${(ebook?.title || 'study-guide').toLowerCase().replace(/\s+/g, '-')}-notes.md`
    a.click()
    URL.revokeObjectURL(url)
    addToast({ message: 'Study guide exported successfully!', type: 'success' })
  }

  if (bookQuery.isLoading || chapterQuery.isLoading)
    return (
      <p role="status" className="p-6">
        Opening ebook…
      </p>
    )
  if (!ebook || !selected || bookQuery.isError || chapterQuery.isError)
    return (
      <div className="p-6 space-y-4">
        <p role="alert">This chapter is unavailable.</p>
        <button
          className="min-h-11 font-bold"
          onClick={() => {
            void bookQuery.refetch()
            void chapterQuery.refetch()
          }}
        >
          Retry
        </button>
        <button className="ml-4 min-h-11 font-bold" onClick={() => navigate('/ebooks')}>
          All ebooks
        </button>
      </div>
    )
  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 text-gray-900 dark:text-white flex flex-col">
      <SEO title={`${currentChapter.title} | ${ebook?.title || 'Interactive Ebook'}`} />

      {/* Top Floating App Bar */}
      <header className="sticky top-0 z-30 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-gray-200 dark:border-slate-800 px-3 py-2 flex flex-col gap-2 lg:flex-row lg:items-center justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <button
            onClick={() => navigate('/ebooks')}
            className="p-2 rounded-xl text-gray-500 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors"
            title="Back to Library"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h2 className="text-xs font-bold text-gray-400 truncate max-w-xs">
              {ebook?.title || 'Interactive Reader'}
            </h2>
            <h1 className="text-sm font-black text-gray-900 dark:text-white truncate max-w-md">
              {currentChapter.title}
            </h1>
          </div>
        </div>

        {/* Toolbar Controls */}
        <div className="flex max-w-full flex-wrap items-center justify-between gap-1 lg:flex-nowrap">
          <button
            onClick={() => setIsTOCOpen(true)}
            className="p-2.5 rounded-xl text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-slate-800 flex items-center gap-1.5 text-xs font-bold transition-colors"
            title="Table of Contents"
          >
            <BookOpen className="w-4 h-4 text-indigo-500" />
            <span className="hidden sm:inline">Contents</span>
          </button>

          <button
            onClick={() => {
              toggleBookmark(currentChapter.title)
              addToast({
                message: isBookmarked ? 'Bookmark removed' : 'Chapter bookmarked!',
                type: 'info',
              })
            }}
            className={`p-2.5 rounded-xl text-xs font-bold transition-colors ${
              isBookmarked
                ? 'text-amber-500 bg-amber-50 dark:bg-amber-950/40'
                : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-slate-800'
            }`}
            title="Bookmark this chapter"
          >
            <Bookmark className={`w-4 h-4 ${isBookmarked ? 'fill-amber-500' : ''}`} />
          </button>

          <button
            onClick={() => setIsNotesOpen(true)}
            className="p-2.5 rounded-xl text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-slate-800 flex items-center gap-1 text-xs font-bold relative transition-colors"
            title="View Highlights & Notes"
          >
            <FileText className="w-4 h-4 text-purple-500" />
            <span className="hidden sm:inline">Notes</span>
            {highlights.length > 0 && (
              <span className="w-2 h-2 rounded-full bg-purple-500 absolute top-2 right-2" />
            )}
          </button>

          <button
            onClick={() => setIsAIToolsOpen(true)}
            className="p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 flex items-center gap-1.5 text-xs font-black shadow-sm transition-colors"
            title="AI Study Tools & Summarizer"
          >
            <Sparkles className="w-4 h-4" />
            <span className="hidden sm:inline">AI Suite</span>
          </button>

          <button
            onClick={() => setIsTTSActive(!isTTSActive)}
            className={`p-2.5 rounded-xl text-xs font-bold transition-colors ${
              isTTSActive
                ? 'bg-indigo-600 text-white'
                : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-slate-800'
            }`}
            title="Audio Narration (TTS)"
          >
            <Volume2 className="w-4 h-4" />
          </button>

          <button
            onClick={() => setIsSettingsOpen(true)}
            className="p-2.5 rounded-xl text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors"
            title="Reader Settings"
          >
            <Sliders className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Reading Container */}
      <main className="flex-1 max-w-4xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>
            Chapter {currentChapterIdx + 1} of {chapters.length}
          </span>
          <button
            className="min-h-11 font-semibold text-indigo-700 dark:text-indigo-300"
            onClick={() =>
              navigate('/ai-tutor', {
                state: {
                  initialPrompt: `Help me understand ${currentChapter.title} from ${
                    ebook.title
                  }. Explain it with one example and a practice question.`,
                },
              })
            }
          >
            Ask AI Tutor
          </button>
        </div>
        {saveFailed && (
          <p role="alert" className="text-sm text-red-600">
            Your reading position could not be saved. Check your connection.
          </p>
        )}
        <EbookViewer
          contentMarkdown={currentChapter.contentMarkdown}
          settings={settings}
          highlights={highlights}
          onTextSelected={setSelectedTextPopover}
        />

        {/* Chapter Navigation Footer */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-6 border-t border-gray-200 dark:border-slate-800 pb-20">
          {prevChapter ? (
            <button
              onClick={() => handleSelectChapter(prevChapter.id)}
              className="px-5 py-3 rounded-2xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 text-gray-900 dark:text-white font-bold text-xs flex items-center justify-between sm:justify-start gap-2 hover:border-indigo-500 shadow-sm transition-all"
            >
              <div className="flex items-center gap-2">
                <ChevronLeft className="w-4 h-4" />
                <div className="text-left">
                  <span className="text-[10px] text-gray-400 block font-normal">
                    Previous Chapter
                  </span>
                  <span className="truncate max-w-[160px] sm:max-w-[200px] block">
                    {prevChapter.title}
                  </span>
                </div>
              </div>
            </button>
          ) : (
            <div />
          )}

          {nextChapter && (
            <button
              onClick={() => handleSelectChapter(nextChapter.id)}
              className="px-5 py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs flex items-center justify-between sm:justify-end gap-2 shadow-lg shadow-indigo-600/20 transition-all"
            >
              <div className="text-left sm:text-right">
                <span className="text-[10px] text-indigo-200 block font-normal">Next Chapter</span>
                <span className="truncate max-w-[160px] sm:max-w-[200px] block">
                  {nextChapter.title}
                </span>
              </div>
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </main>

      {/* Floating Selection Tooltip */}
      <EbookSelectionMenu
        position={
          selectedTextPopover ? { x: selectedTextPopover.x, y: selectedTextPopover.y } : null
        }
        onHighlight={color => {
          if (selectedTextPopover) {
            addHighlight(selectedTextPopover.text, color)
            addToast({ message: 'Highlight saved!', type: 'success' })
            setSelectedTextPopover(null)
          }
        }}
        onExplainAI={() => {
          if (selectedTextPopover) {
            void navigate('/ai-tutor', {
              state: {
                initialPrompt: `Explain this passage from ${currentChapter.title} in simple terms. Give one example.\n${selectedTextPopover.text.slice(0, 4000)}`,
              },
            })
            setSelectedTextPopover(null)
          }
        }}
        onAddNote={() => {
          if (selectedTextPopover) {
            addHighlight(selectedTextPopover.text, 'yellow', 'Personal Note')
            setIsNotesOpen(true)
            setSelectedTextPopover(null)
          }
        }}
        onTTSSelection={() => {
          if (selectedTextPopover) {
            const utterance = new SpeechSynthesisUtterance(selectedTextPopover.text)
            window.speechSynthesis.speak(utterance)
            setSelectedTextPopover(null)
          }
        }}
        onClose={() => setSelectedTextPopover(null)}
      />

      {/* Overlays & Drawers */}
      <EbookSettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        settings={settings}
        onUpdateSetting={updateSetting}
      />

      <EbookTOCDrawer
        isOpen={isTOCOpen}
        onClose={() => setIsTOCOpen(false)}
        chapters={chapters}
        activeChapterId={currentChapter.id}
        onSelectChapter={handleSelectChapter}
        bookmarks={bookmarks}
        onSelectBookmark={handleSelectChapter}
      />

      <EbookNotesDrawer
        isOpen={isNotesOpen}
        onClose={() => setIsNotesOpen(false)}
        ebookTitle={ebook?.title || 'Ebook'}
        highlights={highlights}
        onRemoveHighlight={removeHighlight}
        onUpdateNote={updateHighlightNote}
        onExportGuide={handleExportGuide}
      />

      <EbookAIStudyTools
        isOpen={isAIToolsOpen}
        onClose={() => setIsAIToolsOpen(false)}
        chapter={currentChapter}
        onOpenFlashcards={() => {
          setIsAIToolsOpen(false)
          setIsFlashcardsOpen(true)
        }}
      />

      <EbookFlashcardDeck
        isOpen={isFlashcardsOpen}
        onClose={() => setIsFlashcardsOpen(false)}
        key={currentChapter.id}
        flashcards={chapterCards(currentChapter)}
      />

      {isTTSActive && (
        <EbookTTSPlayerBar
          isPlaying={tts.isPlaying}
          isPaused={tts.isPaused}
          currentSentence={tts.currentSentenceIndex}
          totalSentences={tts.totalSentences}
          rate={tts.rate}
          ambientNoise={tts.ambientNoise}
          onPlay={tts.play}
          onPause={tts.pause}
          onStop={() => {
            tts.stop()
            setIsTTSActive(false)
          }}
          onJump={tts.jump}
          onChangeRate={tts.setRate}
          onChangeAmbient={tts.setAmbientNoise}
        />
      )}
    </div>
  )
}
