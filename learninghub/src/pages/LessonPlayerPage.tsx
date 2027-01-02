import {
  useState,
  useEffect,
  useCallback,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { m, AnimatePresence } from 'framer-motion'
import {
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Circle,
  Menu,
  X,
  FileText,
  Code2,
  MessageSquare,
  Bookmark,
  Award,
  Sparkles,
  Zap,
  ExternalLink,
  Clock,
  Play,
} from 'lucide-react'
import {
  courseService,
  getFallbackCourse,
  type CourseDetails,
  type CourseLesson,
} from '../services/courseService'
import { useStore } from '../stores/useStore'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { SEO } from '../components/SEO'
import { VideoPlayer } from '../components/video/VideoPlayer'
import { runSandboxedJs } from '../utils/sandboxRunner'

type LessonTab = 'overview' | 'code' | 'notes' | 'qa'
const LESSON_TABS: Array<{ id: LessonTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'code', label: 'Code Sandbox' },
  { id: 'notes', label: 'Notes' },
  { id: 'qa', label: 'Q&A' },
]

export default function LessonPlayerPage() {
  const { courseId, lessonId } = useParams<{ courseId: string; lessonId?: string }>()
  const navigate = useNavigate()
  const addToast = useStore(s => s.addToast)

  const [course, setCourse] = useState<CourseDetails | null>(null)
  const [currentLesson, setCurrentLesson] = useState<CourseLesson | null>(null)
  const [completedLessonIds, setCompletedLessonIds] = useState<Set<string>>(new Set())
  const [isMobile, setIsMobile] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 1024
  )
  const [sidebarOpen, setSidebarOpen] = useState(
    () => typeof window !== 'undefined' && window.innerWidth >= 1024
  )
  const [theaterMode, setTheaterMode] = useState(false)
  const [activeTab, setActiveTab] = useState<LessonTab>('overview')
  const [notes, setNotes] = useState('')
  const [notesStatus, setNotesStatus] = useState<'idle' | 'saving' | 'saved' | 'local'>('idle')
  const [seekRequest, setSeekRequest] = useState<{ time: number; id: number } | null>(null)
  const [autoplayNext, setAutoplayNext] = useState(() => {
    try {
      return localStorage.getItem('lh-autoplay-next') === 'true'
    } catch {
      return false
    }
  })
  const [showUpNext, setShowUpNext] = useState(false)
  const [upNextCountdown, setUpNextCountdown] = useState(5)
  const notesLoadedKeyRef = useRef<string | null>(null)
  const userEditedNotesRef = useRef(false)
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])
  const [sandboxCode, setSandboxCode] = useState(
    '// Write your scratch code here\nconsole.warn("Hello from Lesson Player!");\n'
  )
  const [sandboxOutput, setSandboxOutput] = useState<string | null>(null)
  const [sandboxRunning, setSandboxRunning] = useState(false)

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1023px)')
    const sync = () => setIsMobile(mq.matches)
    sync()
    mq.addEventListener?.('change', sync)
    return () => mq.removeEventListener?.('change', sync)
  }, [])

  // Load Course & Lesson Data
  useEffect(() => {
    if (!courseId) return
    let isMounted = true

    const fallbackCourse: CourseDetails = getFallbackCourse(courseId)

    courseService
      .getCourse(courseId)
      .then(res => {
        if (!isMounted) return
        const raw = res?.data ?? (res as unknown as CourseDetails)
        if (raw?.practice) {
          void navigate(
            raw.practice.lessonId
              ? `/library?lesson=${encodeURIComponent(raw.practice.lessonId)}`
              : `/course/${encodeURIComponent(courseId)}`,
            { replace: true }
          )
          return
        }
        if (raw && (raw.id || raw.title)) {
          const normalized: CourseDetails = {
            id: raw.id ?? courseId,
            title: raw.title ?? fallbackCourse.title,
            description: raw.description || fallbackCourse.description,
            short_description: raw.short_description || fallbackCourse.short_description,
            thumbnail: raw.thumbnail ?? null,
            trailer_video: raw.trailer_video ?? null,
            instructor: raw.instructor ?? fallbackCourse.instructor,
            price: typeof raw.price === 'number' ? raw.price : 0,
            original_price: raw.original_price ?? null,
            rating: typeof raw.rating === 'number' ? raw.rating : 0,
            review_count: typeof raw.review_count === 'number' ? raw.review_count : 0,
            student_count:
              typeof (raw as any).student_count === 'number'
                ? (raw as any).student_count
                : typeof (raw as any).studentsCount === 'number'
                  ? (raw as any).studentsCount
                  : 0,
            duration: raw.duration || fallbackCourse.duration,
            level: (raw.level ?? 'intermediate') as any,
            language: raw.language ?? 'English',
            last_updated: raw.last_updated ?? '2026',
            certificate: raw.certificate ?? true,
            sections:
              Array.isArray(raw.sections) && raw.sections.length > 0
                ? raw.sections
                : fallbackCourse.sections,
            learning_outcomes:
              Array.isArray(raw.learning_outcomes) && raw.learning_outcomes.length > 0
                ? raw.learning_outcomes
                : fallbackCourse.learning_outcomes,
            prerequisites:
              Array.isArray(raw.prerequisites) && raw.prerequisites.length > 0
                ? raw.prerequisites
                : fallbackCourse.prerequisites,
            tags: Array.isArray(raw.tags) && raw.tags.length > 0 ? raw.tags : fallbackCourse.tags,
            is_enrolled: Boolean(raw.is_enrolled),
            progress_percent: raw.progress_percent ?? 0,
          }
          setCourse(normalized)
          const allLessons = (normalized.sections ?? []).flatMap(s => s.lessons ?? [])
          const target = lessonId
            ? (allLessons.find(l => l.id === lessonId) ?? allLessons[0])
            : allLessons[0]
          setCurrentLesson(target ?? null)

          const completed = new Set(allLessons.filter(l => l.completed).map(l => l.id))
          setCompletedLessonIds(completed)
        } else {
          void navigate('/library?view=Courses', { replace: true })
        }
      })
      .catch(() => {
        if (isMounted) void navigate('/library', { replace: true })
      })

    return () => {
      isMounted = false
    }
  }, [courseId, lessonId, navigate])

  // Load Saved Notes (local cache immediately, then server state if available)
  useEffect(() => {
    if (!courseId || !currentLesson?.id) return
    let active = true
    const key = `notes_${courseId}_${currentLesson.id}`
    const savedNotes = localStorage.getItem(key)
    userEditedNotesRef.current = false
    notesLoadedKeyRef.current = null
    setNotes(savedNotes ?? '')
    setNotesStatus('idle')
    setShowUpNext(false)
    setUpNextCountdown(5)

    const markLoaded = () => {
      if (active) notesLoadedKeyRef.current = key
    }

    const statePromise = courseService.getLessonState?.(courseId, currentLesson.id)
    if (statePromise && typeof statePromise.then === 'function') {
      statePromise
        .then(res => {
          if (!active) return
          const serverNotes = res?.data?.notes
          if (
            typeof serverNotes === 'string' &&
            serverNotes.length > 0 &&
            savedNotes === null &&
            !userEditedNotesRef.current
          ) {
            setNotes(serverNotes)
            try {
              localStorage.setItem(key, serverNotes)
            } catch {
              // Ignore quota errors
            }
          }
          if (res?.data?.completed) {
            setCompletedLessonIds(prev => new Set(prev).add(currentLesson.id))
          }
          markLoaded()
        })
        .catch(() => {
          // Server state unavailable offline; local notes remain active
          markLoaded()
        })
    } else {
      markLoaded()
    }

    return () => {
      active = false
    }
  }, [courseId, currentLesson?.id])

  // Auto-save lecture notes with debounce (including cleared notes after initial load)
  useEffect(() => {
    if (!courseId || !currentLesson?.id) return
    const key = `notes_${courseId}_${currentLesson.id}`
    if (!userEditedNotesRef.current || notesLoadedKeyRef.current !== key) return
    let active = true
    const timer = window.setTimeout(() => {
      try {
        if (notes.length === 0) {
          localStorage.removeItem(key)
        } else {
          localStorage.setItem(key, notes)
        }
      } catch {
        // Ignore quota errors
      }
      if (courseService.saveLessonNotes) {
        setNotesStatus('saving')
        courseService
          .saveLessonNotes(courseId, currentLesson.id, notes)
          .then(() => {
            if (active) setNotesStatus('saved')
          })
          .catch(() => {
            if (active) setNotesStatus('local')
          })
      }
    }, 400)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [notes, courseId, currentLesson?.id])

  const allLessons = (course?.sections ?? []).flatMap(s => s.lessons ?? [])
  const currentIndex = allLessons.findIndex(l => l.id === currentLesson?.id)
  const prevLesson = currentIndex > 0 ? allLessons[currentIndex - 1] : null
  const nextLesson =
    currentIndex >= 0 && currentIndex < allLessons.length - 1 ? allLessons[currentIndex + 1] : null

  // Persist autoplay-next preference
  useEffect(() => {
    try {
      localStorage.setItem('lh-autoplay-next', String(autoplayNext))
    } catch {
      // Ignore storage errors
    }
  }, [autoplayNext])

  // Countdown for Up Next overlay when autoplayNext is enabled (respects prefers-reduced-motion)
  useEffect(() => {
    if (!showUpNext || !autoplayNext || !nextLesson) return
    const prefersReduced =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
    if (prefersReduced) return

    const timer = window.setInterval(() => {
      setUpNextCountdown(prev => {
        if (prev <= 1) {
          window.clearInterval(timer)
          setShowUpNext(false)
          setCurrentLesson(nextLesson)
          void navigate(`/lesson-player/${courseId}/${nextLesson.id}`)
          return 5
        }
        return prev - 1
      })
    }, 1000)
    return () => window.clearInterval(timer)
  }, [showUpNext, autoplayNext, nextLesson, courseId, navigate])

  const toggleComplete = (lId: string) => {
    const wasDone = completedLessonIds.has(lId)
    const willBeDone = !wasDone
    setCompletedLessonIds(prev => {
      const next = new Set(prev)
      if (willBeDone) next.add(lId)
      else next.delete(lId)
      return next
    })

    if (!courseId) {
      addToast({
        message: willBeDone ? 'Lesson marked complete locally' : 'Marked lesson as uncompleted',
        type: 'info',
      })
      return
    }

    const completePromise = courseService?.completeLesson?.(lId, willBeDone, courseId)
    if (completePromise && typeof completePromise.then === 'function') {
      completePromise
        .then(() => {
          addToast({
            message: willBeDone ? 'Lesson completed! +25 XP' : 'Marked lesson as uncompleted',
            type: willBeDone ? 'success' : 'info',
          })
        })
        .catch(() => {
          // Keep local reading completion without fabricating backend XP credit
          addToast({
            message: willBeDone
              ? 'Lesson saved locally — sync with account when online.'
              : 'Updated locally — account sync unavailable.',
            type: 'info',
          })
        })
    } else {
      addToast({
        message: willBeDone ? 'Lesson completed! +25 XP' : 'Marked lesson as uncompleted',
        type: willBeDone ? 'success' : 'info',
      })
    }
  }

  const handlePinNote = useCallback(
    (_seconds: number, formatted: string) => {
      userEditedNotesRef.current = true
      setActiveTab('notes')
      setNotes(prev => `${prev ? `${prev.trimEnd()}\n` : ''}[${formatted}] `)
      addToast({ message: `Pinned timestamp ${formatted} to your notes`, type: 'info' })
    },
    [addToast]
  )

  const handleRunSandboxCode = async () => {
    setSandboxRunning(true)
    setSandboxOutput('Running in isolated sandbox…')
    try {
      const result = await runSandboxedJs(sandboxCode, 2000)
      if (result.error) {
        setSandboxOutput(
          [...result.logs, `Execution Error: ${result.error}`].filter(Boolean).join('\n')
        )
      } else {
        setSandboxOutput(result.logs.join('\n') || 'Program executed successfully (no output).')
      }
    } finally {
      setSandboxRunning(false)
    }
  }

  const handleTabKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const idx = LESSON_TABS.findIndex(t => t.id === activeTab)
    let nextIdx: number | null = null
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % LESSON_TABS.length
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + LESSON_TABS.length) % LESSON_TABS.length
    else if (e.key === 'Home') nextIdx = 0
    else if (e.key === 'End') nextIdx = LESSON_TABS.length - 1
    if (nextIdx !== null) {
      e.preventDefault()
      const nextTab = LESSON_TABS[nextIdx]!
      setActiveTab(nextTab.id)
      tabRefs.current[nextIdx]?.focus()
    }
  }

  // Extract clickable [MM:SS] / [HH:MM:SS] timestamps from notes without backtracking regexes
  const pinnedTimestamps = notes
    .split('[')
    .slice(1)
    .flatMap(chunk => {
      const endIdx = chunk.indexOf(']')
      if (endIdx < 4 || endIdx > 8) return []
      const label = chunk.slice(0, endIdx)
      const parts = label.split(':')
      if (parts.length !== 2 && parts.length !== 3) return []
      if (!parts.every(p => p.length >= 1 && p.length <= 2 && /^[0-9]+$/.test(p))) return []
      const nums = parts.map(Number)
      const seconds =
        nums.length === 3 ? nums[0]! * 3600 + nums[1]! * 60 + nums[2]! : nums[0]! * 60 + nums[1]!
      return [{ label, seconds }]
    })

  const progressPercent =
    allLessons.length > 0 ? Math.round((completedLessonIds.size / allLessons.length) * 100) : 0

  return (
    <div className="min-h-[100dvh] bg-slate-950 text-slate-200 flex flex-col">
      <SEO
        title={`${currentLesson?.title ?? 'Lesson'} | ${course?.title ?? 'Player'}`}
        noindex={true}
        canonical={`https://learninghub-385.pages.dev/course/${courseId}`}
      />

      {/* Top Bar */}
      <header className="min-h-[56px] safe-area-pt border-b border-slate-800/80 bg-slate-950/95 backdrop-blur flex items-center justify-between px-3 sm:px-4 shrink-0 z-20 gap-2">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={() => navigate(`/course/${courseId}`)}
            className="min-h-[44px] min-w-[44px] p-2 hover:bg-slate-800 rounded-xl text-slate-300 hover:text-white transition-colors shrink-0 flex items-center justify-center"
            aria-label="Back to course overview"
          >
            <ChevronLeft className="w-5 h-5" aria-hidden="true" />
          </button>
          <div className="truncate">
            <h1 className="text-xs sm:text-sm font-bold text-slate-100 truncate">
              {course?.title ?? 'Course'}
            </h1>
            <p className="text-[11px] text-slate-400 truncate">
              {currentLesson?.title ?? 'Lesson Player'}
            </p>
          </div>
        </div>

        {/* Progress Bar & Actions */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="hidden sm:flex items-center gap-3">
            <div className="w-32 bg-slate-800 rounded-full h-2 overflow-hidden">
              <div
                className="bg-gradient-to-r from-indigo-500 to-emerald-500 h-full rounded-full transition-all duration-500"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
            <span className="text-xs font-mono font-bold tabular-nums text-slate-200">
              {progressPercent}%
            </span>
          </div>

          <button
            type="button"
            onClick={() => setSidebarOpen(prev => !prev)}
            className="min-h-[44px] min-w-[44px] p-2 hover:bg-slate-800 rounded-xl text-slate-300 hover:text-white transition-colors flex items-center justify-center"
            aria-label="Toggle Curriculum"
            aria-expanded={sidebarOpen}
          >
            {sidebarOpen ? (
              <X className="w-5 h-5" aria-hidden="true" />
            ) : (
              <Menu className="w-5 h-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {/* Main Layout Area */}
      <div className="flex-1 flex min-h-0 relative">
        {/* Left: Video / Content Stage & Tab Views */}
        <div className="flex-1 flex flex-col min-w-0 overflow-y-auto custom-scrollbar">
          {/* Cinema Video Player Theater */}
          <div
            className={
              theaterMode
                ? 'w-full bg-black border-b border-slate-800'
                : 'w-full bg-black border-b border-slate-800 flex justify-center'
            }
          >
            <VideoPlayer
              src={currentLesson?.video_url}
              poster={course?.thumbnail}
              title={currentLesson?.title ?? 'Lesson'}
              description={currentLesson?.description ?? undefined}
              durationLabel={currentLesson?.duration}
              storageKey={
                courseId && currentLesson?.id ? `lh-vid-${courseId}-${currentLesson.id}` : undefined
              }
              persistMeta={{
                title: currentLesson?.title,
                route:
                  courseId && currentLesson?.id
                    ? `/lesson-player/${courseId}/${currentLesson.id}`
                    : undefined,
              }}
              seekRequest={seekRequest}
              theaterMode={theaterMode}
              onToggleTheater={() => {
                setTheaterMode(prev => {
                  const next = !prev
                  if (next && !isMobile) setSidebarOpen(false)
                  return next
                })
              }}
              onPinNote={currentLesson?.video_url ? handlePinNote : undefined}
              onEnded={() => {
                if (nextLesson) {
                  setUpNextCountdown(5)
                  setShowUpNext(true)
                }
              }}
              className={theaterMode ? 'max-h-[78dvh]' : 'max-w-5xl max-h-[560px]'}
            />
          </div>

          {showUpNext && nextLesson && (
            <div
              role="region"
              aria-label="Up next lesson"
              className="border-b border-indigo-500/30 bg-indigo-950/80 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-300">
                  {autoplayNext ? `Up next in ${upNextCountdown}s` : 'Up next'}
                </p>
                <p className="truncate text-sm font-semibold text-white">{nextLesson.title}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 px-2.5 text-xs text-slate-200">
                  <input
                    type="checkbox"
                    checked={autoplayNext}
                    onChange={e => setAutoplayNext(e.target.checked)}
                    className="accent-indigo-500"
                  />
                  Autoplay
                </label>
                <Button variant="outline" size="sm" onClick={() => setShowUpNext(false)}>
                  Cancel
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    setShowUpNext(false)
                    setCurrentLesson(nextLesson)
                    void navigate(`/lesson-player/${courseId}/${nextLesson.id}`)
                  }}
                  leftIcon={<Play className="w-3.5 h-3.5" aria-hidden="true" />}
                >
                  Play next
                </Button>
              </div>
            </div>
          )}

          {/* Navigation Controls Bar */}
          <div className="p-3 sm:p-4 bg-slate-900/50 border-b border-slate-800/80 flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={!prevLesson}
                onClick={() => {
                  if (prevLesson) {
                    setCurrentLesson(prevLesson)
                    void navigate(`/lesson-player/${courseId}/${prevLesson.id}`)
                  }
                }}
                leftIcon={<ChevronLeft className="w-4 h-4" aria-hidden="true" />}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={!nextLesson}
                onClick={() => {
                  if (nextLesson) {
                    setCurrentLesson(nextLesson)
                    void navigate(`/lesson-player/${courseId}/${nextLesson.id}`)
                  }
                }}
                rightIcon={<ChevronRight className="w-4 h-4" aria-hidden="true" />}
              >
                Next
              </Button>
            </div>

            <Button
              size="sm"
              onClick={() => currentLesson && toggleComplete(currentLesson.id)}
              className={
                currentLesson && completedLessonIds.has(currentLesson.id)
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  : 'bg-indigo-600 hover:bg-indigo-500 text-white'
              }
              leftIcon={<CheckCircle2 className="w-4 h-4" aria-hidden="true" />}
            >
              {currentLesson && completedLessonIds.has(currentLesson.id)
                ? 'Completed'
                : 'Mark as Complete'}
            </Button>
          </div>

          {/* Lesson Interactive Tabs */}
          <div className="p-4 sm:p-6 space-y-6 max-w-4xl w-full safe-area-pb">
            <div
              role="tablist"
              aria-label="Lesson panels"
              onKeyDown={handleTabKeyDown}
              className="flex items-center gap-2 border-b border-slate-800 pb-3 overflow-x-auto no-scrollbar"
            >
              {LESSON_TABS.map((tab, tabIdx) => {
                const isSelected = activeTab === tab.id
                const Icon =
                  tab.id === 'overview'
                    ? FileText
                    : tab.id === 'code'
                      ? Code2
                      : tab.id === 'notes'
                        ? Bookmark
                        : MessageSquare
                return (
                  <button
                    key={tab.id}
                    ref={el => {
                      tabRefs.current[tabIdx] = el
                    }}
                    type="button"
                    role="tab"
                    id={`lesson-tab-${tab.id}`}
                    aria-selected={isSelected}
                    aria-controls={`lesson-panel-${tab.id}`}
                    tabIndex={isSelected ? 0 : -1}
                    onClick={() => setActiveTab(tab.id)}
                    className={`shrink-0 min-h-[44px] flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                      isSelected
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    {tab.label}
                  </button>
                )
              })}
            </div>

            {/* Tab Content */}
            {activeTab === 'overview' && (
              <div
                role="tabpanel"
                id="lesson-panel-overview"
                aria-labelledby="lesson-tab-overview"
                className="space-y-4"
              >
                <h2 className="text-lg font-bold text-slate-100">{currentLesson?.title}</h2>
                <p className="text-sm text-slate-300 leading-relaxed">
                  {currentLesson?.description ??
                    'Follow the lesson content, test snippets in the isolated Code Sandbox, and pin timestamped notes as you learn.'}
                </p>
                {course?.learning_outcomes && course.learning_outcomes.length > 0 && (
                  <Card className="p-5 rounded-2xl bg-slate-900/70 border-slate-800 space-y-3">
                    <h3 className="text-xs font-black uppercase tracking-wider text-indigo-300 flex items-center gap-2">
                      <Sparkles className="w-4 h-4" aria-hidden="true" />
                      Key Takeaways
                    </h3>
                    <ul className="list-disc list-inside text-sm text-slate-300 space-y-1.5">
                      {course.learning_outcomes.slice(0, 4).map(item => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </Card>
                )}
              </div>
            )}

            {activeTab === 'code' && (
              <div
                role="tabpanel"
                id="lesson-panel-code"
                aria-labelledby="lesson-tab-code"
                className="space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-mono text-slate-300 block">
                      JavaScript Scratchpad
                    </span>
                    <span className="text-[11px] text-slate-400">
                      Runs in an isolated sandboxed iframe (2s timeout, no account access).
                    </span>
                  </div>
                  <Button
                    size="sm"
                    disabled={sandboxRunning}
                    onClick={() => void handleRunSandboxCode()}
                    leftIcon={<Zap className="w-3.5 h-3.5" aria-hidden="true" />}
                  >
                    {sandboxRunning ? 'Running…' : 'Run Code'}
                  </Button>
                </div>
                <textarea
                  value={sandboxCode}
                  onChange={e => setSandboxCode(e.target.value)}
                  aria-label="JavaScript scratchpad code editor"
                  className="w-full h-48 bg-slate-900 border border-slate-700 rounded-2xl p-4 font-mono text-xs text-slate-100 focus:ring-2 focus:ring-indigo-500 outline-none custom-scrollbar resize-y"
                  spellCheck={false}
                />
                {sandboxOutput && (
                  <div className="p-4 bg-slate-950 border border-slate-800 rounded-2xl">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">
                      Output
                    </span>
                    <pre className="text-xs font-mono text-emerald-400 whitespace-pre-wrap break-words">
                      {sandboxOutput}
                    </pre>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'notes' && (
              <div
                role="tabpanel"
                id="lesson-panel-notes"
                aria-labelledby="lesson-tab-notes"
                className="space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-300">Your Lecture Notes</span>
                  <span className="text-[11px] text-emerald-400 font-medium" role="status">
                    {notesStatus === 'saving'
                      ? 'Syncing…'
                      : notesStatus === 'saved'
                        ? 'Synced to account'
                        : 'Saved locally'}
                  </span>
                </div>
                {pinnedTimestamps.length > 0 && currentLesson?.video_url && (
                  <div className="flex flex-wrap items-center gap-2">
                    {pinnedTimestamps.map((ts, i) => (
                      <button
                        key={`${ts.label}-${i}`}
                        type="button"
                        onClick={() => setSeekRequest({ time: ts.seconds, id: Date.now() + i })}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-indigo-500/30 bg-indigo-500/15 px-2.5 py-1 font-mono text-xs text-indigo-200 hover:bg-indigo-500/25"
                      >
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        {ts.label}
                      </button>
                    ))}
                  </div>
                )}
                <textarea
                  value={notes}
                  onChange={e => {
                    userEditedNotesRef.current = true
                    setNotes(e.target.value)
                  }}
                  placeholder="Type your notes for this lesson..."
                  className="w-full h-64 bg-slate-900 border border-slate-700 rounded-2xl p-4 text-sm text-slate-100 focus:ring-2 focus:ring-indigo-500 outline-none custom-scrollbar resize-y"
                />
              </div>
            )}

            {activeTab === 'qa' && (
              <div
                role="tabpanel"
                id="lesson-panel-qa"
                aria-labelledby="lesson-tab-qa"
                className="space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-sm font-bold text-slate-100">Community Discussion</h3>
                  <Link
                    to="/discussions"
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
                  >
                    Ask in Discussions
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
                <Card className="p-5 rounded-2xl bg-slate-900/70 border-slate-800 space-y-2">
                  <p className="text-sm text-slate-300 leading-relaxed">
                    Per-lesson threads live in the main Discussions hub so questions stay searchable
                    across cohorts.
                  </p>
                </Card>
              </div>
            )}
          </div>
        </div>

        {/* Right: Collapsible Curriculum Drawer */}
        <AnimatePresence>
          {sidebarOpen && (
            <>
              {isMobile && (
                <m.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setSidebarOpen(false)}
                  className="fixed inset-0 bg-black/70 backdrop-blur-sm z-40 lg:hidden"
                  aria-hidden="true"
                />
              )}
              <m.aside
                initial={{ x: isMobile ? 320 : 0, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: isMobile ? 320 : 0, opacity: 0 }}
                transition={{ duration: 0.2 }}
                aria-label="Course curriculum"
                className={`${
                  isMobile
                    ? 'fixed inset-y-0 right-0 z-50 w-[min(340px,88vw)] shadow-2xl border-l border-slate-800 safe-area-pt safe-area-pb'
                    : 'w-[340px] h-full border-l border-slate-800/80 shrink-0 overflow-hidden z-10'
                } bg-slate-950 flex flex-col`}
              >
                <div className="p-4 border-b border-slate-800/80 flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">
                      Curriculum
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      {completedLessonIds.size} of {allLessons.length} completed
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {progressPercent === 100 && (
                      <span className="p-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 text-xs flex items-center gap-1 font-bold">
                        <Award className="w-3.5 h-3.5" aria-hidden="true" />
                        Done
                      </span>
                    )}
                    {isMobile && (
                      <button
                        type="button"
                        onClick={() => setSidebarOpen(false)}
                        className="min-h-[44px] min-w-[44px] p-2 hover:bg-slate-800 rounded-xl text-slate-300 hover:text-white flex items-center justify-center"
                        aria-label="Close curriculum drawer"
                      >
                        <X className="w-5 h-5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Sections & Lesson List */}
                <div className="flex-1 overflow-y-auto custom-scrollbar divide-y divide-slate-800/60">
                  {course?.sections.map((section, sIdx) => (
                    <div key={section.id} className="p-3 space-y-1">
                      <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-2 py-1">
                        Module {sIdx + 1}: {section.title}
                      </p>
                      <div className="space-y-1">
                        {section.lessons.map(lesson => {
                          const isCurrent = lesson.id === currentLesson?.id
                          const isDone = completedLessonIds.has(lesson.id)

                          return (
                            <div
                              key={lesson.id}
                              className={`px-2 py-1 rounded-xl flex items-center justify-between text-xs transition-colors ${
                                isCurrent
                                  ? 'bg-indigo-600/20 text-indigo-200 border border-indigo-500/35'
                                  : 'hover:bg-slate-900 text-slate-300 hover:text-white border border-transparent'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={e => {
                                  e.stopPropagation()
                                  toggleComplete(lesson.id)
                                }}
                                className="min-h-[44px] min-w-[44px] shrink-0 text-slate-400 hover:text-emerald-400 flex items-center justify-center"
                                aria-label={
                                  isDone
                                    ? `Mark ${lesson.title} incomplete`
                                    : `Mark ${lesson.title} complete`
                                }
                              >
                                {isDone ? (
                                  <CheckCircle2
                                    className="w-4 h-4 text-emerald-400"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <Circle className="w-4 h-4 text-slate-500" aria-hidden="true" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setCurrentLesson(lesson)
                                  void navigate(`/lesson-player/${courseId}/${lesson.id}`)
                                  if (isMobile) setSidebarOpen(false)
                                }}
                                aria-current={isCurrent ? 'page' : undefined}
                                className="flex-1 min-h-[44px] flex items-center justify-between gap-2 text-left min-w-0 pr-2"
                              >
                                <span
                                  className={`truncate font-medium ${isCurrent ? 'font-bold text-white' : ''}`}
                                >
                                  {lesson.title}
                                </span>
                                <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                                  {lesson.duration}
                                </span>
                              </button>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </m.aside>
            </>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
