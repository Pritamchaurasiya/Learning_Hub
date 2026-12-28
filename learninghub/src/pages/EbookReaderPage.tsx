import { TutorLimit, type TutorLanguage } from '../services/ebookTutor'
import { lazy, Suspense, useState, useEffect, useMemo, useRef, useCallback } from 'react'
import { useReadingPlace, type ReadingPlace } from '../hooks/useReadingPlace'
import { useTutorLanguage } from '../hooks/useTutorLanguage'
import { BookSearch } from '../components/ebook/BookSearch'
import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  BookOpen,
  Bookmark,
  FileText,
  Search,
  Sliders,
  Volume2,
  Sparkles,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { chapterStudy } from '../utils/chapterStudy'
import type { EbookChapter, EbookMetadata } from '../types/ebook'
import { StudyLoading } from '../components/StudyLoading'
import { Modal } from '../components/ui/Modal'
import { SEO } from '../components/SEO'
import { useStore } from '../stores/useStore'
import { ebookService, type EbookReadingProgress } from '../services/ebookService'
import { useEbookReader } from '../hooks/useEbookReader'
import { useEbookTTS } from '../hooks/useEbookTTS'
import { useEbookAnnotations } from '../hooks/useEbookAnnotations'
import { EbookViewer } from '../components/ebook/EbookViewer'
import { EbookSelectionMenu } from '../components/ebook/EbookSelectionMenu'
import { EbookAIStudyTools } from '../components/ebook/EbookAIStudyTools'

const EbookSettingsModal = lazy(() =>
  import('../components/ebook/EbookSettingsModal').then(m => ({ default: m.EbookSettingsModal }))
)
const EbookTOCDrawer = lazy(() =>
  import('../components/ebook/EbookTOCDrawer').then(m => ({ default: m.EbookTOCDrawer }))
)
const EbookNotesDrawer = lazy(() =>
  import('../components/ebook/EbookNotesDrawer').then(m => ({ default: m.EbookNotesDrawer }))
)
const EbookTTSPlayerBar = lazy(() =>
  import('../components/ebook/EbookTTSPlayerBar').then(m => ({ default: m.EbookTTSPlayerBar }))
)
const EbookFlashcardDeck = lazy(() =>
  import('../components/ebook/EbookFlashcardDeck').then(m => ({ default: m.EbookFlashcardDeck }))
)

export default function EbookReaderPage() {
  const { id = 'ebook-dsa-handbook', chapterId } = useParams<{ id: string; chapterId?: string }>()
  const owner = useStore(state => state.auth.user?.id)
  const [language, setLanguage] = useTutorLanguage(owner)
  const book = useQuery({
    queryKey: ['ebook-details', id],
    queryFn: ({ signal }) => ebookService.getEbookById(id, signal),
    staleTime: 300000,
  })
  const chaptersQuery = useQuery({
    queryKey: ['ebook-chapters', id],
    queryFn: ({ signal }) => ebookService.getChapters(id, signal),
    staleTime: 300000,
    retry: false,
  })
  const resume = useQuery({
    queryKey: ['ebook-progress', owner, id],
    enabled: Boolean(owner),
    queryFn: ({ signal }) => ebookService.getProgress(id, signal),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
  })
  const navigate = useNavigate()
  const waitingOffline = chaptersQuery.isPaused && !chaptersQuery.data
  if (waitingOffline || chaptersQuery.isLoading || resume.isLoading)
    return (
      <div className="px-6">
        <StudyLoading label="Opening book…" paused={waitingOffline} />
      </div>
    )
  const chapters = chaptersQuery.data ?? []
  const chapter = chapterId
    ? chapters.find(c => c.id === chapterId)
    : (chapters.find(c => c.id === resume.data?.lastChapterId) ?? chapters[0])
  if (!chapter)
    return (
      <section role="alert" className="mx-auto max-w-lg p-6">
        <h1 className="text-xl font-bold">This chapter is unavailable</h1>
        <div className="flex flex-wrap gap-3 text-indigo-600 dark:text-indigo-300">
          <button onClick={() => navigate('/library?tab=ebooks')}>Back to library</button>
          {chapters.length ? (
            <button onClick={() => navigate(`/ebook/${encodeURIComponent(id)}`, { replace: true })}>
              Open book
            </button>
          ) : (
            <button onClick={() => void chaptersQuery.refetch()}>Try again</button>
          )}
        </div>
      </section>
    )
  return (
    <ChapterReader
      key={JSON.stringify([owner, id, chapter.id])}
      id={id}
      owner={owner}
      ebook={book.data}
      language={language}
      setLanguage={setLanguage}
      chapters={chapters}
      currentChapter={chapter}
      explicit={Boolean(chapterId)}
      resumeProgress={resume.data ?? null}
    />
  )
}

function ChapterReader({
  id,
  owner,
  ebook,
  chapters,
  language,
  setLanguage,
  currentChapter,
  explicit,
  resumeProgress,
}: {
  id: string
  owner?: string
  ebook?: EbookMetadata | null
  chapters: EbookChapter[]
  language: TutorLanguage
  setLanguage: (language: TutorLanguage) => void
  currentChapter: EbookChapter
  explicit: boolean
  resumeProgress: EbookReadingProgress | null
}) {
  const navigate = useNavigate()
  const addToast = useStore(state => state.addToast)

  const [notesShown, setNotesShown] = useState(false)
  const [cardsShown, setCardsShown] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [params, setParams] = useSearchParams()
  const passage = params.get('passage')
  const explanationId = useRef(0)
  const [insight, setInsight] = useState<string | null>(null)
  const study = useMemo(() => chapterStudy(currentChapter), [currentChapter])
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

  // Keep unfinished note edits and flashcard progress when closing a panel.
  useEffect(() => {
    if (isNotesOpen) setNotesShown(true)
    if (isFlashcardsOpen) setCardsShown(true)
  }, [isNotesOpen, isFlashcardsOpen])
  const {
    highlights,
    chapterHighlights,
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

  const latestPlace = useRef<ReadingPlace>({ block: 0, fraction: 0 })
  const {
    mutate: savePlace,
    isError: saveFailed,
    isSuccess: saved,
  } = useMutation({
    scope: { id: JSON.stringify(['ebook-reading', owner, id]) },
    mutationFn: async ({
      place,
      progressPercent,
    }: {
      place: ReadingPlace
      progressPercent: number
    }) => {
      if (owner && useStore.getState().auth.user?.id === owner) {
        await ebookService.saveProgress(id, currentChapter.id, progressPercent, {
          blockIndex: place.block,
          blockFraction: place.fraction,
        })
      }
    },
  })
  const percent = Math.round((currentChapterIdx / chapters.length) * 100)
  const persistPlace = useCallback(
    (place: ReadingPlace) => {
      latestPlace.current = place
      savePlace({ place, progressPercent: percent })
    },
    [percent, savePlace]
  )
  const remotePlace =
    resumeProgress?.lastChapterId === currentChapter.id
      ? {
          block: resumeProgress.lastBlock,
          fraction: resumeProgress.lastBlockFraction,
          updatedAt: resumeProgress.lastReadAt,
        }
      : null
  const { header, bar, jump } = useReadingPlace(owner, id, currentChapter.id, {
    remotePlace,
    onSave: persistPlace,
    persistOnMount: explicit && Boolean(owner),
  })
  useEffect(() => {
    if (passage === null) return
    if (/^\\d{1,7}$/.test(passage)) jump(Number(passage))
    const next = new URLSearchParams(params)
    next.delete('passage')
    setParams(next, { replace: true })
  }, [passage, jump, params, setParams])
  const handleSelectChapter = (newChapterId: string) => {
    void navigate(`/ebook/${encodeURIComponent(id)}/${encodeURIComponent(newChapterId)}`, {
      replace: true,
    })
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

  return (
    <div className="min-h-[100dvh] bg-slate-100 dark:bg-slate-950 text-gray-900 dark:text-white flex flex-col">
      <SEO title={`${currentChapter.title} | ${ebook?.title || 'Interactive Ebook'}`} />

      {/* Top Floating App Bar */}
      <header
        ref={header}
        className="sticky top-0 z-30 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-gray-200 dark:border-slate-800 px-2 sm:px-4 py-2 flex flex-col gap-1 lg:flex-row lg:gap-4 lg:items-center justify-between"
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <button
            onClick={() => navigate('/library?tab=ebooks')}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors"
            title="Back to Library"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0 flex-1">
            <p
              className="text-xs font-medium text-slate-600 dark:text-slate-300 truncate"
              title={ebook?.title}
            >
              {ebook?.title || 'Interactive Reader'}
            </p>
            <h1
              className="text-sm font-bold leading-snug text-gray-900 dark:text-white line-clamp-2 [overflow-wrap:anywhere]"
              title={currentChapter.title}
            >
              {currentChapter.title}
            </h1>
          </div>
        </div>

        {/* Toolbar Controls */}
        <div
          role="group"
          aria-label="Reading tools"
          className="grid w-full grid-cols-6 items-center rounded-2xl bg-slate-100/80 p-1 dark:bg-slate-800/80 sm:flex sm:justify-evenly lg:w-auto lg:gap-1 [&>button]:flex [&>button]:items-center [&>button]:justify-center [&>button]:min-h-11 [&>button]:min-w-11 [&>button]:px-1 sm:[&>button]:px-3 [&_svg]:h-[18px] [&_svg]:w-[18px]"
        >
          <button
            onClick={() => setIsTOCOpen(true)}
            className="p-2.5 rounded-xl text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-slate-800 flex items-center gap-1.5 text-xs font-bold transition-colors"
            aria-label="Table of Contents"
            title="Table of Contents"
          >
            <BookOpen className="w-4 h-4 text-indigo-500" />
            <span className="hidden sm:inline">Contents</span>
          </button>

          <button
            aria-pressed={isBookmarked}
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
            aria-label="Bookmark this chapter"
            title="Bookmark this chapter"
          >
            <Bookmark className={`w-4 h-4 ${isBookmarked ? 'fill-amber-500' : ''}`} />
          </button>

          <button
            onClick={() => setIsNotesOpen(true)}
            className="p-2.5 rounded-xl text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-slate-800 flex items-center gap-1 text-xs font-bold relative transition-colors"
            aria-label="View Highlights & Notes"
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
            aria-label="AI Study Tools & Summarizer"
            title="AI Study Tools & Summarizer"
          >
            <Sparkles className="w-4 h-4" />
            <span className="hidden sm:inline">AI Suite</span>
          </button>

          <button
            aria-pressed={isTTSActive}
            onClick={() => {
              if (isTTSActive) {
                tts.stop()
                tts.setAmbientNoise('off')
              }
              setIsTTSActive(!isTTSActive)
            }}
            className={`p-2.5 rounded-xl text-xs font-bold transition-colors ${
              isTTSActive
                ? 'bg-indigo-600 text-white'
                : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-slate-800'
            }`}
            aria-label="Audio Narration (TTS)"
            title="Audio Narration (TTS)"
          >
            <Volume2 className="w-4 h-4" />
          </button>

          <button
            onClick={() => setIsSettingsOpen(true)}
            className="p-2.5 rounded-xl text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors"
            aria-label="Reader Settings"
            title="Reader Settings"
          >
            <Sliders className="w-4 h-4" />
          </button>
        </div>
        <progress
          ref={bar}
          max={1}
          aria-label="Chapter position"
          className="absolute -bottom-px left-0 h-[3px] w-full appearance-none border-0 bg-transparent accent-indigo-500 [&::-webkit-progress-bar]:bg-transparent [&::-webkit-progress-value]:bg-indigo-500 [&::-moz-progress-bar]:bg-indigo-500"
        />
      </header>

      {/* Main Reading Container */}
      <article className="flex-1 max-w-4xl w-full mx-auto px-2 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-1 px-2 py-1 text-xs font-medium text-slate-600 dark:text-slate-300">
          <div className="flex flex-col sm:flex-row sm:items-center sm:gap-3">
            <span>
              Chapter {currentChapterIdx + 1} of {chapters.length} ·{' '}
              {currentChapter.estimatedReadTimeMins} min
            </span>
            {saved && !saveFailed && (
              <span role="status" className="text-xs text-teal-800 dark:text-teal-300">
                Place saved
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="ml-auto inline-flex min-h-11 items-center gap-1.5 px-2 font-semibold text-indigo-700 dark:text-indigo-300"
          >
            <Search size={15} /> Search book
          </button>
          {saveFailed ? (
            <button
              className="text-amber-700 dark:text-amber-300 underline"
              onClick={() => savePlace({ place: latestPlace.current, progressPercent: percent })}
            >
              Not synced · Retry
            </button>
          ) : null}
        </div>
        <EbookViewer
          contentMarkdown={currentChapter.contentMarkdown}
          settings={settings}
          highlights={chapterHighlights}
          onTextSelected={setSelectedTextPopover}
        />

        {/* Chapter Navigation Footer */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-6 border-t border-gray-200 dark:border-slate-800 pb-36">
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
      </article>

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
        onExplainAI={async () => {
          if (selectedTextPopover) {
            const selected = selectedTextPopover.text
            const request = ++explanationId.current
            setInsight('Explaining this passage…')
            void ebookService
              .explainParagraphAI(selected, currentChapter.contentMarkdown, language)
              .then(result => {
                if (request === explanationId.current) {
                  setInsight(result.explanation + (result.analogy ? `\n\n${result.analogy}` : ''))
                }
              })
              .catch((error: unknown) => {
                if (request === explanationId.current)
                  setInsight(
                    error instanceof TutorLimit
                      ? error.message
                      : 'An AI explanation is unavailable. Try again later or use the chapter glossary.'
                  )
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
            if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
              addToast({ message: 'This browser does not support narration.', type: 'info' })
              setSelectedTextPopover(null)
              return
            }
            tts.stop()
            const utterance = new SpeechSynthesisUtterance(selectedTextPopover.text)
            window.speechSynthesis.speak(utterance)
            setSelectedTextPopover(null)
          }
        }}
        onClose={() => setSelectedTextPopover(null)}
      />

      {insight && (
        <Modal
          isOpen
          title="AI explanation"
          onClose={() => {
            explanationId.current++
            setInsight(null)
          }}
        >
          <p role="status" className="whitespace-pre-line [overflow-wrap:anywhere]">
            {insight}
          </p>
        </Modal>
      )}
      {searchOpen && (
        <BookSearch
          chapters={chapters}
          onClose={() => setSearchOpen(false)}
          onJump={(target, block) => {
            setSearchOpen(false)
            if (target === currentChapter.id) jump(block)
            else
              void navigate(
                `/ebook/${encodeURIComponent(id)}/${encodeURIComponent(target)}?passage=${block}`,
                { replace: true }
              )
          }}
        />
      )}
      <Suspense
        fallback={
          <p
            className="fixed bottom-6 left-1/2 -translate-x-1/2 rounded-xl bg-slate-900 px-4 py-2 text-sm text-white"
            role="status"
          >
            Opening tools…
          </p>
        }
      >
        {isSettingsOpen && (
          <EbookSettingsModal
            isOpen={isSettingsOpen}
            onClose={() => setIsSettingsOpen(false)}
            settings={settings}
            onUpdateSetting={updateSetting}
          />
        )}

        {isTOCOpen && (
          <EbookTOCDrawer
            isOpen={isTOCOpen}
            onClose={() => setIsTOCOpen(false)}
            chapters={chapters}
            activeChapterId={currentChapter.id}
            onSelectChapter={handleSelectChapter}
            bookmarks={bookmarks}
            onSelectBookmark={handleSelectChapter}
          />
        )}

        {(notesShown || isNotesOpen) && (
          <EbookNotesDrawer
            isOpen={isNotesOpen}
            onClose={() => setIsNotesOpen(false)}
            ebookTitle={ebook?.title || 'Ebook'}
            highlights={highlights}
            onRemoveHighlight={removeHighlight}
            onUpdateNote={updateHighlightNote}
            onExportGuide={handleExportGuide}
          />
        )}
      </Suspense>
      <EbookAIStudyTools
        isOpen={isAIToolsOpen}
        onClose={() => setIsAIToolsOpen(false)}
        chapter={currentChapter}
        study={study}
        language={language}
        onLanguageChange={setLanguage}
        onJump={block => {
          setIsAIToolsOpen(false)
          jump(block)
        }}
        onOpenFlashcards={() => setIsFlashcardsOpen(true)}
      />

      <Suspense fallback={<p role="status">Loading…</p>}>
        {(cardsShown || isFlashcardsOpen) && (
          <EbookFlashcardDeck
            isOpen={isFlashcardsOpen}
            onClose={() => setIsFlashcardsOpen(false)}
            flashcards={study.cards}
          />
        )}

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
              tts.setAmbientNoise('off')
              setIsTTSActive(false)
            }}
            onJump={tts.jump}
            onChangeRate={tts.setRate}
            onChangeAmbient={tts.setAmbientNoise}
          />
        )}
      </Suspense>
    </div>
  )
}
