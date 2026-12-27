import { useGradeRecovery } from '../hooks/useGradeRecovery'
import { acceptSnapshot, applyPatch, reconcileDraft, sameAnswer } from '../utils/attemptDraft'
import { DraftReview } from '../components/test/DraftReview'
import { StudyLoading } from '../components/StudyLoading'
import StudyFocus from '../components/StudyFocus'
import { useLearningContextStore } from '../stores/useLearningContextStore'
import { lazy, Suspense, useState, useEffect, useCallback, useMemo, useRef, memo } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useQuery, useInfiniteQuery } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import { AlertTriangle, Star } from 'lucide-react'
import { testsAService, TestA, TestQuestion, normalizeTest } from '../services/testsAService'
import {
  offlineAssessmentManager,
  CachedOfflineBundle,
} from '../services/offline/OfflineAssessmentManager'
import { useStore } from '../stores/useStore'
import { useAttemptAutosave } from '../hooks/useAttemptAutosave'
import { useWebSocket } from '../hooks/useWebSocket'
import { SEO } from '../components/SEO'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Skeleton } from '../components/ui/Skeleton'
import { EmptyState } from '../components/ui/EmptyState'
import { OfflineStationBanner } from '../components/test/OfflineStationBanner'
import { TestFilterBar } from '../components/test/TestFilterBar'
import { TestCatalogCardGrid } from '../components/test/TestCatalogCardGrid'
import { TestHeroHeader } from '../components/test/TestHeroHeader'
import { TestQuickActionsGrid } from '../components/test/TestQuickActionsGrid'
import { useProctoring } from '../hooks/useProctoring'
import { useAttemptClock } from '../hooks/useAttemptClock'
import { captureError } from '../utils/monitoring'

const AITestGeneratorModal = lazy(() =>
  import('../components/AITestGeneratorModal').then(mod => ({ default: mod.AITestGeneratorModal }))
)
const ManualTestCreationModal = lazy(() =>
  import('../components/ManualTestCreationModal').then(mod => ({
    default: mod.ManualTestCreationModal,
  }))
)
const ResultsView = lazy(() =>
  import('../components/test/ResultsView').then(mod => ({ default: mod.ResultsView }))
)
const QuestionBankImportModal = lazy(() =>
  import('../components/test/QuestionBankImportModal').then(mod => ({
    default: mod.QuestionBankImportModal,
  }))
)
const loadStation = () =>
  import('../components/test/TestActiveExamStation').then(mod => ({
    default: mod.TestActiveExamStation,
  }))
const TestActiveExamStation = lazy(loadStation)
const TestBlitzModal = lazy(() =>
  import('../components/test/TestBlitzModal').then(mod => ({ default: mod.TestBlitzModal }))
)
const TestFlashcardsModal = lazy(() =>
  import('../components/test/TestFlashcardsModal').then(mod => ({
    default: mod.TestFlashcardsModal,
  }))
)
const TargetExamPyqHub = lazy(() =>
  import('../components/test/TargetExamPyqHub').then(mod => ({ default: mod.TargetExamPyqHub }))
)
const CatAdaptiveModal = lazy(() =>
  import('../components/test/CatAdaptiveModal').then(mod => ({ default: mod.CatAdaptiveModal }))
)

const TestsAPage = memo(() => {
  const { testId } = useParams<{ testId: string }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const attemptQueryId = searchParams.get('attempt')
  const resumeId = searchParams.get('resume')
  const navigate = useNavigate()
  const test = useStore(state => state.test)
  const startTest = useStore(state => state.startTest)
  const answerQuestion = useStore(state => state.answerQuestion)
  const setConfidence = useStore(state => state.setConfidence)
  const flagQuestion = useStore(state => state.flagQuestion)
  const unflagQuestion = useStore(state => state.unflagQuestion)
  const navigateToQuestion = useStore(state => state.navigateToQuestion)
  const setActiveSection = useStore(state => state.setActiveSection)
  const setTestQuestions = useStore(state => state.setTestQuestions)
  const setTestResults = useStore(state => state.setTestResults)
  const submitTest = useStore(state => state.submitTest)
  const resetTestState = useStore(state => state.resetTestState)
  const updateSubjectiveGrade = useStore(state => state.updateSubjectiveGrade)
  const setAssessmentMode = useStore(state => state.setAssessmentMode)
  const setAdaptiveMetrics = useStore(state => state.setAdaptiveMetrics)
  const stepAdaptiveQuestion = useStore(state => state.stepAdaptiveQuestion)
  const recordProctorViolation = useStore(state => state.recordProctorViolation)
  const setPendingSyncCount = useStore(state => state.setPendingSyncCount)
  const lockSection = useStore(state => state.lockSection)
  const clearQuestionAnswer = useStore(state => state.clearQuestionAnswer)
  const setExamLanguage = useStore(state => state.setExamLanguage)

  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  )

  const userId = useStore(state => state.auth?.user?.id)
  const [retryLoad, setRetryLoad] = useState(0)
  const [tests, setTests] = useState<TestA[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState({ mode: '', difficulty: '', aiMode: '', exam: '' })
  const [maxMinutes, setMaxMinutes] = useState(0)
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get('search') || '')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isSubmitModalOpen, setIsSubmitModalOpen] = useState(false)
  const [hasAccess, setHasAccess] = useState(true)
  const [tabSwitchCount, setTabSwitchCount] = useState(0)

  const {
    violations: proctorViolations,
    violationCount: proctorViolationCount,
    isWarningVisible: isProctorWarningVisible,
    lastViolation: proctorLastViolation,
    remoteProctorWarning,
    dismissRemoteProctorWarning,
    isWsConnected: isProctorWsConnected,
    webcamStream,
    isWebcamActive,
    dismissWarning: dismissProctorWarning,
    resetViolations: resetProctorViolations,
  } = useProctoring({
    isActive: Boolean(test.isActive && test.questions.length > 0 && !test.results),
    // The optional Conductor socket is only relevant to remotely proctored contests.
    attemptId: test.assessmentMode === 'contest' ? test.attempt?.attemptId : undefined,
    enableWebcam: test.assessmentMode === 'contest',
    strictMode: true,
    requireFullscreen: false,
    onProctorWarning: msg => {
      addToast({
        message: `⚠️ Proctor Notice: ${msg}`,
        type: 'warning',
        duration: 6000,
      })
    },
    onProctorTimeExtension: seconds => {
      addToast({
        message: `⏱️ Extra Time Granted: ${Math.round(seconds / 60)} minutes added by proctor.`,
        type: 'info',
        duration: 5000,
      })
    },
    onViolation: v => {
      recordProctorViolation()
      if (v.type === 'TAB_SWITCH') {
        setTabSwitchCount(prev => {
          const next = prev + 1
          if (test.assessmentMode === 'contest' && test.testInfo?.testId) {
            void testsAService.logProctorEvent(test.testInfo.testId, 'TAB_SWITCH', {
              switchCount: next,
            })
          }
          addToast({
            message: `⚠️ Proctoring Notice: Window/tab switch detected (${next}). Logged to integrity audit trail.`,
            type: 'warning',
            duration: 4000,
          })
          return next
        })
      }
    },
  })
  void remoteProctorWarning
  void dismissRemoteProctorWarning
  void isProctorWsConnected

  // 6-Mode Platform States
  const [offlineBundles, setOfflineBundles] = useState<CachedOfflineBundle[]>([])
  const [downloadingTestIds, setDownloadingTestIds] = useState<Set<string>>(new Set())
  const [localPendingSyncCount, setLocalPendingSyncCount] = useState(0)
  const [isSyncingQueue, setIsSyncingQueue] = useState(false)
  const [selectedModePill, setSelectedModePill] = useState('all')
  const [practiceChecked, setPracticeChecked] = useState<Record<string, boolean>>({})
  const [adaptiveStepLoading, setAdaptiveStepLoading] = useState(false)
  const stepInFlight = useRef<string>()
  const adaptiveItemStart = useRef(0)
  const adaptiveItemId =
    test.assessmentMode === 'adaptive' ? test.questions[test.currentQuestionIndex]?.id : undefined
  useEffect(() => {
    if (adaptiveItemId) adaptiveItemStart.current = performance.now()
  }, [adaptiveItemId, test.attempt?.attemptId])
  const leavingTest = useRef<string>()
  const [socraticModalQuestion, setSocraticModalQuestion] = useState<{
    questionText: string
    selectedOptionText: string
    correctOptionText: string
  } | null>(null)

  const submitAttempted = useRef(false)
  const autoSubmittedId = useRef<string>()
  const startRequest = useRef<{ id: string; request: ReturnType<typeof testsAService.startTest> }>()
  const startOnce = useCallback((testKey: string, resumeId?: string) => {
    const id = JSON.stringify([testKey, resumeId])
    if (startRequest.current?.id === id) return startRequest.current.request
    const request = testsAService.startTest(testKey, resumeId).finally(() => {
      if (startRequest.current?.request === request) startRequest.current = undefined
    })
    startRequest.current = { id, request }
    return request
  }, [])
  const addToast = useStore(state => state.addToast)

  const activeSection = useMemo(() => {
    if (!test.sections || test.sections.length === 0) return null
    const currentQ = test.questions[test.currentQuestionIndex]
    const qSectionId = currentQ?.section_id || currentQ?.sectionId
    if (qSectionId) {
      return test.sections.find(s => s.id === qSectionId) || null
    }
    if (test.activeSectionId) {
      return test.sections.find(s => s.id === test.activeSectionId) || test.sections[0]
    }
    return test.sections[0]
  }, [test.sections, test.questions, test.currentQuestionIndex, test.activeSectionId])

  const isCurrentSectionLocked = useMemo(() => {
    if (!activeSection) return false
    return test.lockedSectionIds?.includes(activeSection.id) ?? false
  }, [activeSection, test.lockedSectionIds])

  // Load offline bundles & register sync queue listener
  useEffect(() => {
    let isMounted = true
    const initOffline = async () => {
      try {
        const bundles = await offlineAssessmentManager.listOfflineBundles(userId)
        const count = await offlineAssessmentManager.getPendingSyncCount(userId)
        if (isMounted) {
          setOfflineBundles(bundles)
          setLocalPendingSyncCount(count)
          setPendingSyncCount(count)
        }
      } catch (err) {
        console.warn('[TestsAPage] Failed to load offline bundles:', err)
      }
    }
    if (!userId) {
      setOfflineBundles([])
      return
    }
    void initOffline()
    if (navigator.onLine && offlineAssessmentManager.isSupported()) {
      void offlineAssessmentManager.syncPendingQueue(userId)
    }

    const unsub = offlineAssessmentManager.onPendingCountChange(count => {
      if (isMounted) {
        setLocalPendingSyncCount(count)
        setPendingSyncCount(count)
      }
    }, userId)
    return () => {
      isMounted = false
      unsub()
    }
  }, [setPendingSyncCount, userId])

  // Keyboard navigation shortcuts during active exam
  useEffect(() => {
    if (
      !test.isActive ||
      test.questions.length === 0 ||
      test.isSubmitting ||
      test.testInfo?.adaptive
    )
      return

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const isInput = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA'

      // Next / Previous navigation with Arrow keys
      if (!isInput) {
        if (e.key === 'ArrowRight' || e.key === 'j') {
          e.preventDefault()
          if (test.currentQuestionIndex < test.questions.length - 1) {
            navigateToQuestion(test.currentQuestionIndex + 1)
          }
        } else if (e.key === 'ArrowLeft' || e.key === 'k') {
          e.preventDefault()
          if (test.currentQuestionIndex > 0) {
            navigateToQuestion(test.currentQuestionIndex - 1)
          }
        } else if (e.key === 'f' || e.key === 'F') {
          e.preventDefault()
          const currentQ = test.questions[test.currentQuestionIndex]
          if (currentQ) {
            if (test.flaggedQuestions.includes(currentQ.id)) {
              unflagQuestion(currentQ.id)
            } else {
              flagQuestion(currentQ.id)
            }
          }
        } else if (['1', '2', '3', '4'].includes(e.key)) {
          const optionIdx = parseInt(e.key, 10) - 1
          const currentQ = test.questions[test.currentQuestionIndex]
          // eslint-disable-next-line security/detect-object-injection
          const opt = currentQ?.options?.[optionIdx]
          if (currentQ && opt) {
            e.preventDefault()
            const optId = (opt as unknown as { id?: string }).id ?? opt.text
            if (optId) {
              answerQuestion(currentQ.id, optId)
            }
          }
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [
    test.isActive,
    test.testInfo?.adaptive,
    test.questions,
    test.currentQuestionIndex,
    test.flaggedQuestions,
    test.isSubmitting,
    navigateToQuestion,
    flagQuestion,
    unflagQuestion,
    answerQuestion,
  ])

  const { on, isConnected } = useWebSocket()
  useGradeRecovery(test.results)

  // Listen for real-time grading updates from the backend
  useEffect(() => {
    if (!isConnected) return

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const unsubscribe = on('subjective_grade_completed', (data: any) => {
      // Only process if it matches the current active result
      if (test.results && test.results.attempt_id === data.testResultId) {
        updateSubjectiveGrade(data)
        addToast({
          message: 'AI grading completed for subjective answer!',
          type: 'success',
        })
      }
    })
    return unsubscribe
  }, [on, isConnected, test.results, updateSubjectiveGrade, addToast])

  const [isAIModalOpen, setIsAIModalOpen] = useState(false)
  const [isManualModalOpen, setIsManualModalOpen] = useState(false)
  const [isImportModalOpen, setIsImportModalOpen] = useState(false)
  const [isBlitzModalOpen, setIsBlitzModalOpen] = useState(false)
  const [isFlashcardsModalOpen, setIsFlashcardsModalOpen] = useState(false)
  const [isCatModalOpen, setIsCatModalOpen] = useState(false)
  const [aiModalInitialTopic, setAiModalInitialTopic] = useState<string | undefined>(undefined)
  const [aiModalInitialMode, setAiModalInitialMode] = useState<
    'adaptive' | 'weak_area' | undefined
  >(undefined)

  // Handle cross-feature deep linking (?search=..., ?generate=true, ?topic=..., ?mode=...)
  useEffect(() => {
    const searchParam = searchParams.get('search')
    if (searchParam) {
      setSearchQuery(searchParam)
    }

    const topicParam = searchParams.get('topic')
    const generateParam = searchParams.get('generate') === 'true'
    const modeParam = searchParams.get('mode') as 'adaptive' | 'weak_area' | undefined

    if (topicParam || generateParam) {
      if (topicParam) {
        setAiModalInitialTopic(topicParam)
      }
      if (modeParam) {
        setAiModalInitialMode(modeParam)
      }
      setIsAIModalOpen(true)
    }
  }, [searchParams])

  // Load attempt results directly when ?attempt=... is present in URL
  useEffect(() => {
    if (!attemptQueryId || test.results?.attempt_id === attemptQueryId) return
    let isCancelled = false
    const loadAttemptResult = async () => {
      try {
        setLoading(true)
        setError(null)
        const response = await testsAService.getAttemptResult(attemptQueryId)
        if (!isCancelled && response.status === 'success' && response.data) {
          setTestResults(response.data)
        } else if (!isCancelled) {
          setError('Attempt result not found')
        }
      } catch (err) {
        if (!isCancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load attempt result')
        }
      } finally {
        if (!isCancelled) {
          setLoading(false)
        }
      }
    }
    void loadAttemptResult()
    return () => {
      isCancelled = true
    }
  }, [attemptQueryId, setTestResults, test.results?.attempt_id, retryLoad])

  const isCatalogMode = !testId && !test.isActive && !attemptQueryId && !test.results
  const activeExam = useLearningContextStore(s => s.activeExam)
  const { data: recent } = useQuery({
    queryKey: ['tests-recent', userId, activeExam?.id, localPendingSyncCount],
    queryFn: () => testsAService.getAttempts(10, activeExam?.id),
    enabled: isCatalogMode && isOnline && Boolean(userId),
    refetchInterval: query =>
      query.state.data?.data.some(a => a.grading_status === 'pending') ? 15000 : false,
    retry: false,
    staleTime: 0,
  })

  // Small catalogs are filtered immediately in memory. For multi-page
  // catalogs, search the database too so matches beyond page one are visible.
  const [largeCatalog, setLargeCatalog] = useState(false)
  const [serverSearch, setServerSearch] = useState('')
  const normalizedSearch = searchQuery.trim().toLowerCase().replace(/\s+/g, ' ')
  useEffect(() => {
    if (!largeCatalog) return
    const timer = setTimeout(() => setServerSearch(normalizedSearch), 240)
    return () => clearTimeout(timer)
  }, [largeCatalog, normalizedSearch])
  const searchFilters = largeCatalog
    ? {
        ...(serverSearch && { search: serverSearch }),
        ...(maxMinutes && { maxMinutes }),
        ...(filter.mode && { mode: filter.mode }),
        ...(filter.exam && { exam: filter.exam }),
        ...(filter.difficulty && { difficulty: filter.difficulty }),
        ...(filter.aiMode && { ai_mode: filter.aiMode }),
      }
    : {}
  const serverFilters = { ...searchFilters, ...(activeExam ? { examId: activeExam.id } : {}) }
  const {
    data: catalogResponse,
    isLoading: isCatalogLoading,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
    isFetchNextPageError,
    error: catalogQueryError,
    refetch: refetchCatalog,
  } = useInfiniteQuery({
    queryKey: ['tests-catalog-pages', userId, serverFilters],
    initialPageParam: 1,
    queryFn: context =>
      testsAService.getTests({
        ...serverFilters,
        page: context.pageParam,
        limit: 24,
        ...(largeCatalog && Object.keys(searchFilters).length ? { signal: context.signal } : {}),
      }),
    getNextPageParam: (last, pages) => (last.hasNext ? pages.length + 1 : undefined),
    enabled: isCatalogMode && isOnline && selectedModePill !== 'pyq',
    staleTime: 60000,
    retry: false,
  })
  const [knownExams, setKnownExams] = useState<string[]>([])
  const previousExam = useRef(activeExam?.id)
  useEffect(() => {
    if (previousExam.current === activeExam?.id) return
    previousExam.current = activeExam?.id
    setFilter({ mode: '', difficulty: '', aiMode: '', exam: '' })
    setMaxMinutes(0)
    setSelectedModePill('all')
    setKnownExams([])
    setSearchQuery('')
    setServerSearch('')
    setLargeCatalog(false)
  }, [activeExam?.id])
  const catalogItems = useMemo(() => {
    if (!catalogResponse) return null
    const unique = new Map<string, TestA>()
    for (const page of catalogResponse.pages)
      for (const item of page.data) unique.set(item.id, item)
    return Array.from(unique.values())
  }, [catalogResponse])

  useEffect(() => {
    if (isCatalogMode) {
      if (!isOnline) {
        setTests(
          offlineBundles.map(bundle =>
            normalizeTest({
              id: bundle.testId,
              title: bundle.title,
              description: bundle.description ?? '',
              mode: bundle.mode,
              question_count: bundle.questions.length,
              time_limit_minutes: bundle.timeLimitMinutes,
              total_marks: bundle.totalMarks,
              passing_score: bundle.passingScore,
              negative_marks: bundle.negativeMarks,
              created_at: bundle.issuedAt,
            })
          )
        )
        setLoading(false)
        setError(null)
        return
      }
      if (catalogItems) {
        if (catalogResponse?.pages[0]?.hasNext) setLargeCatalog(true)
        setKnownExams(previous =>
          Array.from(
            new Set([...previous, ...catalogItems.map(item => item.exam_name).filter(Boolean)])
          )
        )
        setTests(catalogItems)
        setHasAccess(true)
        setError(null)
      } else if (catalogQueryError) {
        setError((catalogQueryError as Error).message || 'Failed to load tests')
      }
      setLoading(!largeCatalog && isCatalogLoading && tests.length === 0)
    }
  }, [
    isCatalogMode,
    catalogResponse,
    catalogItems,
    largeCatalog,
    catalogQueryError,
    isCatalogLoading,
    tests.length,
    offlineBundles,
    isOnline,
  ])

  useEffect(() => {
    // Zustand resets synchronously, before the router commits the result URL.
    // Never reopen a completed test during that transition.
    if (testId !== leavingTest.current) leavingTest.current = undefined
    if (
      testId &&
      testId !== leavingTest.current &&
      !test.isActive &&
      !attemptQueryId &&
      (!test.results || test.results.test_id !== testId)
    ) {
      let cancelled = false
      // Direct navigation to /tests-a/:testId (e.g. bookmarks or retake links)
      const loadAndStartDirectTest = async () => {
        try {
          setLoading(true)
          setHasAccess(true)
          if (resumeId !== null && (!resumeId.trim() || resumeId.length > 128))
            throw new Error('Invalid attempt link. Open Test History to continue.')
          const startRes = await startOnce(testId, resumeId ?? undefined)

          if (cancelled) return
          if (startRes.status === 'success' && startRes.data) {
            const data = startRes.data
            // Older API releases did not include the title in the start response.
            const testDetailsRes = data.test_title
              ? null
              : await testsAService.getTest(testId).catch(() => null)
            if (cancelled) return
            const testTitle = data.test_title ?? testDetailsRes?.data?.title ?? 'Assessment'
            const timeLimit = data.time_limit ?? testDetailsRes?.data?.time_limit_minutes ?? 30
            const sections = data.sections ?? testDetailsRes?.data?.sections
            const mode = data.mode?.toLowerCase() ?? testDetailsRes?.data?.mode
            setAssessmentMode(
              mode === 'contest' || mode === 'practice' || mode === 'adaptive' ? mode : 'non_ai'
            )

            setTestQuestions(
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              (data.questions ?? []).map((q: any) => ({
                id: q.id,
                text: q.text ?? '',
                text_hi: q.text_hi ?? q.hindi_text ?? null,
                hindi_text: q.hindi_text ?? q.text_hi ?? null,
                explanation_hi: q.explanation_hi ?? null,
                question_type: q.question_type ?? q.type ?? 'mcq',
                type: q.type ?? q.question_type ?? 'mcq',
                difficulty: q.difficulty ?? 0.5,
                bloom_level: q.bloom_level ?? 'understand',
                options: q.options ?? [],
                order: q.order ?? 0,
                marks: q.points ?? q.marks ?? 1,
                section_id: q.section_id ?? q.sectionId ?? null,
                sectionId: q.sectionId ?? q.section_id ?? null,
              })),
              {
                testId,
                testTitle,
                totalQuestions: data.adaptive?.cap ?? data.questions?.length ?? 0,
                adaptive: data.adaptive,
                timeLimit,
                sections,
              },
              data.attempt_id ?? data.attemptId ?? '',
              data.answers ?? {},
              data.time_remaining_seconds,
              sections,
              data.draft_revision
            )
          } else {
            setError('Failed to start test session.')
          }
        } catch (err) {
          if (cancelled) return
          if (resumeId && (err as { code?: string })?.code === 'ATTEMPT_CLOSED') {
            void navigate(`/tests-a?attempt=${encodeURIComponent(resumeId)}`, { replace: true })
            return
          }
          setError(err instanceof Error ? err.message : 'Failed to start test')
        } finally {
          if (!cancelled) setLoading(false)
        }
      }
      void loadAndStartDirectTest()
      return () => {
        cancelled = true
      }
    } else {
      setHasAccess(true)
      if (test.results || (test.isActive && test.questions.length > 0)) {
        setLoading(false)
      }
    }
  }, [
    testId,
    test.isActive,
    test.results,
    attemptQueryId,
    resumeId,
    navigate,
    test.questions.length,
    setTestQuestions,
    startOnce,
    setAssessmentMode,
    retryLoad,
  ])

  // Recover missing questions for active tests (e.g. after page reload)
  useEffect(() => {
    const recoverTestQuestions = async () => {
      if (
        test.isActive &&
        !test.isLoading &&
        !attemptQueryId &&
        test.testInfo?.testId &&
        test.questions.length === 0
      ) {
        setLoading(true)
        setError(null)
        try {
          if (test.isOfflineMode) throw new Error('Recover downloaded questions')
          if (!test.attempt?.attemptId)
            throw new Error('Missing attempt. Open Test History to continue.')
          const response = await startOnce(test.testInfo.testId, test.attempt.attemptId)
          if (useStore.getState().test.attempt?.attemptId !== test.attempt?.attemptId) return
          if (response.status === 'success' && response.data.questions) {
            setTestQuestions(
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              response.data.questions.map((q: any) => ({
                id: q.id,
                text: q.text ?? '',
                question_type: q.question_type ?? q.type?.toLowerCase() ?? 'mcq',
                difficulty: q.difficulty ?? 0.5,
                bloom_level: q.bloom_level ?? 'understand',
                options: q.options ?? [],
                order: q.order ?? 0,
                marks: q.points ?? 1,
                section_id: q.section_id ?? q.sectionId ?? null,
                sectionId: q.sectionId ?? q.section_id ?? null,
              })),
              {
                testId: test.testInfo.testId,
                testTitle: test.testInfo.testTitle,
                totalQuestions: response.data.adaptive?.cap ?? test.testInfo.totalQuestions,
                adaptive: response.data.adaptive,
                timeLimit: response.data.time_limit ?? test.testInfo.timeLimit,
                sections: response.data.sections,
              },
              response.data.attempt_id ?? test.attempt?.attemptId ?? '',
              response.data.answers ?? {},
              response.data.time_remaining_seconds,
              response.data.sections,
              response.data.draft_revision
            )
          } else {
            setError('Failed to recover test attempt.')
          }
        } catch (err) {
          if (useStore.getState().test.attempt?.attemptId !== test.attempt?.attemptId) return
          if ((err as { code?: string })?.code === 'ATTEMPT_CLOSED' && test.attempt?.attemptId) {
            // The store clears before the route changes. Do not start an
            // unscoped attempt while a closed tab is opening its scorecard.
            leavingTest.current = test.testInfo?.testId
            void navigate(`/tests-a?attempt=${encodeURIComponent(test.attempt.attemptId)}`, {
              replace: true,
            })
            resetTestState()
            return
          }
          if (!navigator.onLine || test.isOfflineMode) {
            try {
              const bundle = await offlineAssessmentManager.getTestBundle(
                test.testInfo.testId,
                userId
              )
              if (bundle && bundle.questions.length > 0) {
                setTestQuestions(
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  bundle.questions.map((q: any) => ({
                    id: q.id,
                    text: q.text ?? '',
                    question_type: q.question_type ?? q.type?.toLowerCase() ?? 'mcq',
                    difficulty: q.difficulty ?? 0.5,
                    bloom_level: q.bloomLevel ?? 'understand',
                    options: q.options ?? [],
                    order: q.order ?? 0,
                    marks: q.points ?? 1,
                  })),
                  {
                    testId: test.testInfo.testId,
                    testTitle: test.testInfo.testTitle,
                    totalQuestions: bundle.questions.length,
                    timeLimit: bundle.timeLimitMinutes,
                    sections: test.sections,
                  },
                  test.attempt?.attemptId || `offline_${Date.now()}`,
                  (test.answers || {}) as Record<string, string>,
                  test.timeRemaining,
                  test.sections
                )
                setLoading(false)
                return
              }
            } catch {
              // fallback below
            }
          }
          setError(err instanceof Error ? err.message : 'Failed to recover test')
        } finally {
          setLoading(false)
        }
      }
    }

    void recoverTestQuestions()
  }, [
    test.isActive,
    test.isLoading,
    test.answers,
    test.isOfflineMode,
    test.sections,
    test.timeRemaining,
    userId,
    retryLoad,
    isOnline,
    attemptQueryId,
    startOnce,
    navigate,
    test.testInfo?.testId,
    test.testInfo?.testTitle,
    test.testInfo?.totalQuestions,
    test.testInfo?.timeLimit,
    test.attempt?.attemptId,
    test.questions.length,
    setTestQuestions,
    resetTestState,
  ])

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true)
      addToast({ message: '🌐 Network restored. Syncing test state...', type: 'success' })
      if (userId) void offlineAssessmentManager.syncPendingQueue(userId)
    }
    const handleOffline = () => {
      setIsOnline(false)
      addToast({
        message: 'Offline. Keep this tab open and reconnect to save your progress.',
        type: 'warning',
        duration: 5000,
      })
    }

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [addToast, userId])

  const handleDownloadOffline = useCallback(
    async (testItem: TestA) => {
      setDownloadingTestIds(prev => new Set(prev).add(testItem.id))
      try {
        const [res] = await Promise.all([
          testsAService.getOfflineBundle(testItem.id),
          loadStation(),
        ])
        if (res.status === 'success' && res.data) {
          if (!userId || res.data.userId !== userId)
            throw new Error('Sign in again before downloading.')
          await offlineAssessmentManager.saveTestBundle(res.data)
          const list = await offlineAssessmentManager.listOfflineBundles(userId)
          setOfflineBundles(list)
          addToast({
            message: `📦 "${testItem.title}" downloaded for one offline attempt within seven days.`,
            type: 'success',
          })
        }
      } catch (err) {
        addToast({
          message: err instanceof Error ? err.message : 'Failed to download offline bundle',
          type: 'error',
        })
      } finally {
        setDownloadingTestIds(prev => {
          const next = new Set(prev)
          next.delete(testItem.id)
          return next
        })
      }
    },
    [addToast, userId]
  )

  const handleManualSync = useCallback(async () => {
    if (!isOnline) {
      addToast({
        message: '⚠️ Cannot sync while offline. Please connect to the internet.',
        type: 'warning',
      })
      return
    }
    setIsSyncingQueue(true)
    try {
      await offlineAssessmentManager.syncPendingQueue(userId)
      const count = await offlineAssessmentManager.getPendingSyncCount(userId)
      setLocalPendingSyncCount(count)
      setPendingSyncCount(count)
      addToast(
        count
          ? {
              message: 'Some submissions are still pending. Check your connection and try again.',
              type: 'warning',
            }
          : {
              message: 'All offline submissions synced. Open Test History to see your scores.',
              type: 'success',
            }
      )
    } catch {
      addToast({ message: 'Failed to sync queue. Will retry automatically.', type: 'error' })
    } finally {
      setIsSyncingQueue(false)
    }
  }, [isOnline, addToast, setPendingSyncCount, userId])

  const handleAdaptiveStep = useCallback(async () => {
    if (adaptiveStepLoading || test.conflicts?.length || !test.attempt || !test.testInfo) return
    const currentQ = test.questions[test.currentQuestionIndex]
    const attemptId = test.attempt?.attemptId
    if (
      !attemptId ||
      stepInFlight.current === attemptId ||
      test.isSubmitting ||
      (test.testInfo.timeLimit > 0 && test.timeRemaining <= 0)
    )
      return
    const selected = test.answers[currentQ?.id]
    if (!currentQ || !selected?.length) {
      addToast({
        message: 'Please select an answer before proceeding to the next adaptive question.',
        type: 'warning',
      })
      return
    }

    stepInFlight.current = attemptId
    setAdaptiveStepLoading(true)
    try {
      const res = await testsAService.submitAdaptiveStep(test.testInfo?.testId || '', {
        attempt_id: attemptId,
        question_id: currentQ.id,
        selected_option_id: selected,
        confidence: test.confidences[currentQ.id],
        draft_revision: test.draftRevision,
        time_spent_seconds: Math.max(
          0,
          Math.round((performance.now() - adaptiveItemStart.current) / 1000)
        ),
      })

      const latest = useStore.getState().test
      if (!latest.isActive || latest.isSubmitting || latest.attempt?.attemptId !== attemptId) return
      if (
        res.status !== 'success' ||
        !res.data ||
        (!res.data.isCompleted && !res.data.nextQuestion)
      ) {
        throw new Error('Could not confirm this answer. Please try again.')
      }
      const { isCompleted, nextQuestion, currentTheta, sem, draft } = res.data
      const synced = acceptSnapshot(latest, draft)
      if (synced) useStore.setState({ test: synced })
      setAdaptiveMetrics(currentTheta, sem)
      if (isCompleted) {
        // The step is already committed. A retry should read the result, never send the step twice.
        leavingTest.current = test.testInfo?.testId
        setLoading(true)
        void navigate(`/tests-a?attempt=${encodeURIComponent(attemptId)}`, { replace: true })
        resetTestState()
        window.dispatchEvent(new CustomEvent('data:test-updated'))
      } else if (nextQuestion) {
        stepAdaptiveQuestion({
          id: nextQuestion.id,
          text: nextQuestion.text,
          question_type: nextQuestion.question_type || nextQuestion.type?.toLowerCase() || 'mcq',
          difficulty: nextQuestion.difficulty ?? 0.5,
          bloom_level: nextQuestion.bloom_level || nextQuestion.bloomLevel || 'analyze',
          options: nextQuestion.options || [],
          order: res.data.questionsAnswered + 1,
          marks: nextQuestion.points || 1,
          code_template: nextQuestion.code_template,
          starter_code: nextQuestion.starter_code || nextQuestion.code_template,
          language: nextQuestion.language,
          test_cases: nextQuestion.test_cases,
        })
      }
    } catch (err) {
      const latest = useStore.getState().test
      if (latest.attempt?.attemptId !== attemptId || !latest.isActive) return
      const refreshed = reconcileDraft(latest, err)
      if (refreshed && latest.testInfo?.adaptive) {
        // Rehydrate the server cursor. A different tab may have confirmed this item.
        useStore.setState({ test: { ...latest, questions: [], conflicts: [], pendingAnswers: {} } })
        addToast({
          message: 'The attempt changed in another tab. Reloading the current question.',
          type: 'warning',
        })
        return
      }
      if (refreshed) useStore.setState({ test: refreshed })
      if (!refreshed?.conflicts?.length)
        addToast({
          message: refreshed
            ? 'Answers updated. Review this answer and continue.'
            : err instanceof Error
              ? err.message
              : 'Could not check the answer. Try again.',
          type: 'error',
        })
    } finally {
      if (stepInFlight.current === attemptId) {
        stepInFlight.current = undefined
        setAdaptiveStepLoading(false)
      }
    }
  }, [
    test.questions,
    test.currentQuestionIndex,
    test.answers,
    test.confidences,
    test.testInfo,
    test.attempt,
    test.timeRemaining,
    test.isSubmitting,
    test.draftRevision,
    test.conflicts,
    adaptiveStepLoading,
    addToast,
    setAdaptiveMetrics,
    resetTestState,
    navigate,
    stepAdaptiveQuestion,
  ])

  const handleStartTest = useCallback(
    async (testItem: TestA) => {
      if (!hasAccess) {
        addToast({
          message:
            'This is a premium feature. Please upgrade your subscription to unlock Tests A+.',
          type: 'error',
        })
        void navigate('/pricing')
        return
      }

      try {
        setError(null)
        resetProctorViolations()
        const isAdaptive = testItem.mode === 'adaptive' || testItem.difficulty === 'adaptive'
        const isContest = testItem.mode === 'contest'
        const isPractice = testItem.mode === 'practice'
        const isOfflineAvailable = offlineBundles.some(
          b => b.testId === testItem.id && Date.parse(b.expiresAt) > Date.now()
        )
        if (!isOnline && isAdaptive) throw new Error('Reconnect to start an adaptive test.')
        if (!isOnline && !isOfflineAvailable)
          throw new Error('Reconnect and download this test for offline practice.')

        startTest(
          'tests-a',
          testItem.id,
          testItem.title,
          testItem.question_count,
          testItem.time_limit_minutes
        )

        if (isAdaptive) {
          setAssessmentMode('adaptive')
          setAdaptiveMetrics(0.0, 1.0)
        } else if (isContest) {
          setAssessmentMode('contest')
          try {
            await testsAService.getTimeSync()
          } catch {
            // non-critical
          }
        } else if (isPractice) {
          setAssessmentMode('practice')
        } else if (!isOnline && isOfflineAvailable) {
          setAssessmentMode('offline')
        }

        // If offline and bundle exists, load bundle directly from IndexedDB without network!
        if (!isOnline && isOfflineAvailable) {
          setAssessmentMode('offline')
          const bundle = await offlineAssessmentManager.getTestBundle(testItem.id, userId)
          if (bundle && bundle.questions) {
            setTestQuestions(
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              bundle.questions.map((q: any) => ({
                id: q.id,
                text: q.text ?? '',
                question_type: q.question_type ?? q.type?.toLowerCase() ?? 'mcq',
                difficulty: q.difficulty ?? 0.5,
                bloom_level: q.bloomLevel ?? 'understand',
                options: q.options ?? [],
                order: q.order ?? 0,
                marks: q.points ?? 1,
              })),
              {
                testId: testItem.id,
                testTitle: testItem.title,
                totalQuestions: bundle.questions.length,
                timeLimit: bundle.timeLimitMinutes ?? testItem.time_limit_minutes,
              },
              `offline_attempt_${Date.now()}`
            )
            void navigate(`/tests-a/${testItem.id}`)
            return
          }
        }

        const response = await startOnce(testItem.id)
        if (response.status === 'success') {
          const data = response.data
          const lockedSections = new Set(data.locked_section_ids ?? [])
          const restoredSections = (data.sections ?? testItem.sections ?? []).map(section => ({
            ...section,
            is_locked: Boolean(
              section.is_locked || section.isLocked || lockedSections.has(section.id)
            ),
          }))
          setTestQuestions(
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (data.questions ?? []).map((q: any) => ({
              id: q.id,
              text: q.text ?? '',
              question_type: q.question_type ?? q.type?.toLowerCase() ?? 'mcq',
              difficulty: q.difficulty ?? 0.5,
              bloom_level: q.bloom_level ?? 'understand',
              options: q.options ?? [],
              order: q.order ?? 0,
              marks: q.points ?? 1,
              section_id: q.section_id ?? q.sectionId ?? null,
              sectionId: q.sectionId ?? q.section_id ?? null,
            })),
            {
              testId: testItem.id,
              testTitle: testItem.title,
              totalQuestions: data.adaptive?.cap ?? data.questions?.length ?? 0,
              adaptive: data.adaptive,
              timeLimit: data.time_limit ?? testItem.time_limit_minutes,
              sections: restoredSections,
            },
            data.attempt_id ?? data.attemptId ?? '',
            data.answers ?? {},
            data.time_remaining_seconds,
            restoredSections,
            data.draft_revision
          )
          void navigate(`/tests-a/${testItem.id}`)
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to start test')
        resetTestState()
      }
    },
    [
      hasAccess,
      startOnce,
      startTest,
      setAssessmentMode,
      setAdaptiveMetrics,
      offlineBundles,
      userId,
      isOnline,
      setTestQuestions,
      navigate,
      addToast,
      resetTestState,
      resetProctorViolations,
    ]
  )

  const handleTestGenerated = useCallback(
    (testData: {
      questions: TestQuestion[]
      testId: string
      testTitle: string
      totalQuestions: number
      timeLimit: number
      attemptId: string
      draftRevision?: number
      savedAnswers?: Record<string, string | string[]>
      remaining?: number
    }) => {
      startTest(
        'tests-a',
        testData.testId,
        testData.testTitle,
        testData.totalQuestions,
        testData.timeLimit
      )
      setTestQuestions(
        testData.questions,
        {
          testId: testData.testId,
          testTitle: testData.testTitle,
          totalQuestions: testData.totalQuestions,
          timeLimit: testData.timeLimit,
        },
        testData.attemptId,
        testData.savedAnswers,
        testData.remaining,
        undefined,
        testData.draftRevision
      )
      setIsAIModalOpen(false)
      void navigate(`/tests-a/${testData.testId}`)
    },
    [startTest, setTestQuestions, navigate]
  )

  const handleSubmit = useCallback(
    async (isAutoSubmit = false) => {
      if (isSubmitting || submitAttempted.current || test.conflicts?.length) return
      submitAttempted.current = true
      setIsSubmitting(true)
      setError(null)
      if (isAutoSubmit) setIsSubmitModalOpen(false)
      try {
        if (!isOnline && !test.isOfflineMode) {
          throw new Error('Reconnect and retry submission. Your answers are still on this device.')
        }
        if (test.isOfflineMode) {
          const bundle = offlineBundles.find(b => b.testId === test.testInfo?.testId)
          if (!bundle?.signature || !test.attempt)
            throw new Error('Offline test unavailable. Reconnect and retry.')
          const attemptId = test.attempt.attemptId
          const totalElapsedSeconds = Math.max(
            0,
            (test.testInfo?.timeLimit ?? 30) * 60 - test.timeRemaining
          )

          await offlineAssessmentManager.queueOfflineSubmission({
            userId,
            testId: test.testInfo?.testId || '',
            bundleId: bundle.bundleId,
            attemptId,
            answers: test.answers,
            confidences: test.confidences,
            timesSpent: {},
            clientStartedAt: test.attempt?.startedAt || new Date().toISOString(),
            clientCompletedAt: new Date().toISOString(),
            totalElapsedSeconds,
            bundleSignature: bundle.signature,
          })

          setOfflineBundles(list => list.filter(b => b.signature !== bundle.signature))
          const count = await offlineAssessmentManager.getPendingSyncCount(userId)
          setLocalPendingSyncCount(count)
          setPendingSyncCount(count)

          // Only the server can grade. Never equate an offline answer count with marks.
          leavingTest.current = test.testInfo?.testId
          resetTestState()
          submitAttempted.current = false
          void navigate('/tests-a', { replace: true })
          addToast({
            message:
              'Submission queued on this device. Check Test History after syncing for your score.',
            type: 'info',
            duration: 6000,
          })
          return
        }

        const result = await submitTest(proctorViolations)
        if (useStore.getState().test.attempt?.attemptId !== test.attempt?.attemptId) return
        if (!result.success) {
          submitAttempted.current = false
          setIsSubmitModalOpen(false)
          setError(useStore.getState().test.error || 'Failed to submit test. Please try again.')
          captureError(new Error('Test submit returned an unsuccessful result'), {
            tags: { feature: 'tests-a', action: 'submit', autoSubmit: String(isAutoSubmit) },
            extra: { testId: test.testInfo?.testId, attemptId: test.attempt?.attemptId },
          })
        } else if (test.attempt?.attemptId) {
          void navigate(`/tests-a?attempt=${encodeURIComponent(test.attempt.attemptId)}`, {
            replace: true,
          })
        }
      } catch (err) {
        submitAttempted.current = false
        captureError(err, {
          tags: { feature: 'tests-a', action: 'submit', autoSubmit: String(isAutoSubmit) },
          extra: { testId: test.testInfo?.testId, attemptId: test.attempt?.attemptId },
        })
        setError(err instanceof Error ? err.message : 'Failed to submit test')
      } finally {
        setIsSubmitting(false)
      }
    },
    [
      isSubmitting,
      isOnline,
      test.conflicts,
      test.isOfflineMode,
      test.testInfo,
      test.attempt,
      test.timeRemaining,
      test.answers,
      test.confidences,
      resetTestState,
      navigate,
      offlineBundles,
      userId,
      proctorViolations,
      submitTest,
      addToast,
      setPendingSyncCount,
    ]
  )

  useEffect(() => {
    submitAttempted.current = false
    autoSubmittedId.current = undefined
  }, [test.attempt?.attemptId])

  useAttemptClock()
  useAttemptAutosave(test.attempt?.attemptId)

  useEffect(() => {
    const id = test.attempt?.attemptId
    if (
      id &&
      test.timeRemaining === 0 &&
      (test.testInfo?.timeLimit ?? 0) > 0 &&
      !test.conflicts?.length &&
      test.isActive &&
      test.questions.length &&
      !test.isSubmitting &&
      !isSubmitting &&
      (isOnline || test.isOfflineMode) &&
      autoSubmittedId.current !== id
    ) {
      autoSubmittedId.current = id
      void handleSubmit(true)
    }
  }, [
    test.attempt?.attemptId,
    test.questions.length,
    test.timeRemaining,
    test.testInfo?.timeLimit,
    test.conflicts,
    test.isActive,
    test.isSubmitting,
    isSubmitting,
    isOnline,
    test.isOfflineMode,
    handleSubmit,
  ])

  const availableExams = knownExams
  const offlineIds = useMemo(() => new Set(offlineBundles.map(b => b.testId)), [offlineBundles])
  const searchIndex = useMemo(
    () =>
      new Map(
        tests.map(item => [
          item.id,
          [
            item.title,
            item.description,
            item.exam_name,
            item.exam_code,
            item.pyqPaperName,
            item.pyqShift,
          ]
            .join(' ')
            .toLowerCase(),
        ])
      ),
    [tests]
  )
  const terms = useMemo(() => normalizedSearch.split(' ').filter(Boolean), [normalizedSearch])

  const filteredTests = useMemo(
    () =>
      tests.filter(test => {
        if (activeExam && test.exam_code !== activeExam.slug) return false
        if (selectedModePill === 'offline' && !offlineIds.has(test.id)) return false
        if (maxMinutes && !(test.time_limit_minutes > 0 && test.time_limit_minutes <= maxMinutes))
          return false

        return (
          (filter.mode === '' ||
            test.mode === filter.mode ||
            (filter.mode === 'adaptive' && test.difficulty === 'adaptive')) &&
          (filter.difficulty === '' || test.difficulty === filter.difficulty) &&
          (!filter.exam ||
            (test.exam_name || '').toLowerCase() === filter.exam.toLowerCase() ||
            (test.exam_code || '').toLowerCase() === filter.exam.toLowerCase()) &&
          (filter.aiMode === '' ||
            (test.ai_mode || (test.is_ai_generated ? 'ai_required' : 'no_ai')).toLowerCase() ===
              filter.aiMode.toLowerCase()) &&
          terms.every(term => searchIndex.get(test.id)?.includes(term))
        )
      }),
    [tests, terms, searchIndex, filter, selectedModePill, offlineIds, activeExam, maxMinutes]
  )

  // State-preserving retry: re-fetch list WITHOUT window.location.reload()
  // so in-progress answers, timer refs, and offline queue are never lost.
  const handleRetryLoadTests = useCallback(async () => {
    setError(null)
    setLoading(true)
    if (testId || attemptQueryId || test.isActive) {
      setRetryLoad(value => value + 1)
      return
    }
    const result = await refetchCatalog()
    if (result.error) setError(result.error.message)
    setLoading(false)
  }, [refetchCatalog, testId, attemptQueryId, test.isActive])

  if (loading && !(largeCatalog && isCatalogMode)) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900 py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <StudyLoading
            label={
              attemptQueryId
                ? 'Opening your results…'
                : isCatalogMode
                  ? 'Loading practice tests…'
                  : 'Opening your test…'
            }
          />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3, 4, 5, 6].map(i => (
              <Skeleton key={i} className="h-64" />
            ))}
          </div>
        </div>
      </div>
    )
  }

  if (
    error &&
    !test.questions.length &&
    (test.isActive || testId || attemptQueryId || tests.length === 0)
  ) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900 py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <Card className="p-0 overflow-hidden">
            <EmptyState
              icon={AlertTriangle}
              title={attemptQueryId ? 'Could not load your result' : 'Could not load tests'}
              description={
                attemptQueryId
                  ? error
                  : `${error} Your in-progress answers (if any) and offline queue are preserved.`
              }
              actionLabel={attemptQueryId ? 'Retry result' : 'Retry without losing progress'}
              onAction={() => void handleRetryLoadTests()}
              secondaryAction={{ label: 'Back to dashboard', href: '/dashboard' }}
            />
          </Card>
        </div>
      </div>
    )
  }

  if (test.isActive && test.questions.length > 0) {
    if (testId && test.testInfo && testId !== test.testInfo.testId) {
      const activeTest = test.testInfo
      return (
        <main className="mx-auto max-w-xl px-4 py-12">
          <h1 className="text-xl font-bold">You have a test in progress</h1>
          <p className="my-4 break-words">
            Finish {activeTest.testTitle} before opening another test in this tab.
          </p>
          <Button
            onClick={() =>
              void navigate(`/tests-a/${encodeURIComponent(activeTest.testId)}`, { replace: true })
            }
          >
            Continue current test
          </Button>
        </main>
      )
    }
    return (
      <>
        {test.conflicts?.length ? <DraftReview test={test} /> : null}
        {error && !test.conflicts?.length && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 p-4 bg-amber-50 text-amber-950"
          >
            <span>{error}</span>
            <Button onClick={() => void handleSubmit()} disabled={isSubmitting}>
              Retry submission
            </Button>
          </div>
        )}
        {test.timeRemaining === 0 && !isOnline && !test.isOfflineMode && (
          <p role="status" className="p-4 bg-amber-50 text-amber-950">
            Time is up. Answers are locked. Keep this page open to submit when you reconnect.
          </p>
        )}
        <TestActiveExamStation
          test={test}
          isOnline={isOnline}
          isSubmitting={isSubmitting}
          isSubmitModalOpen={isSubmitModalOpen && !test.conflicts?.length}
          setIsSubmitModalOpen={setIsSubmitModalOpen}
          tabSwitchCount={tabSwitchCount}
          isProctorWarningVisible={isProctorWarningVisible}
          proctorLastViolation={proctorLastViolation}
          proctorViolationCount={proctorViolationCount}
          dismissProctorWarning={dismissProctorWarning}
          remoteProctorWarning={remoteProctorWarning}
          dismissRemoteProctorWarning={dismissRemoteProctorWarning}
          isWsConnected={isProctorWsConnected}
          webcamStream={webcamStream}
          isWebcamActive={isWebcamActive}
          activeSection={activeSection}
          isCurrentSectionLocked={isCurrentSectionLocked || test.timeRemaining === 0}
          practiceChecked={practiceChecked}
          onCheckPracticeAnswer={qId => setPracticeChecked(prev => ({ ...prev, [qId]: true }))}
          adaptiveStepLoading={adaptiveStepLoading}
          socraticModalQuestion={socraticModalQuestion}
          setSocraticModalQuestion={setSocraticModalQuestion}
          onNavigateToQuestion={navigateToQuestion}
          onSelectSection={(sectionId, firstIndex) => {
            setActiveSection(sectionId)
            if (firstIndex !== undefined && firstIndex !== -1) {
              navigateToQuestion(firstIndex)
            }
          }}
          onLockSection={async sectionId => {
            const initial = useStore.getState().test
            const attemptId = initial.attempt?.attemptId
            const activeTestId = initial.testInfo?.testId
            if (!attemptId || !activeTestId) {
              addToast({ message: 'Could not verify the active test attempt.', type: 'error' })
              return false
            }
            // Offline bundles use a local attempt ID and reconcile only at final sync.
            if (
              initial.isOfflineMode ||
              attemptId.startsWith('offline_attempt_')
            ) {
              lockSection(sectionId)
              return true
            }
            try {
              const sectionAnswers = Object.fromEntries(
                Object.entries(initial.pendingAnswers ?? {}).filter(([questionId]) => {
                  const question = initial.questions.find(item => item.id === questionId)
                  return (question?.section_id ?? question?.sectionId) === sectionId
                })
              )
              if (Object.keys(sectionAnswers).length > 0) {
                const saved = await testsAService.batchAutosave(
                  activeTestId,
                  sectionAnswers,
                  attemptId,
                  undefined,
                  false,
                  initial.draftRevision
                )
                if (
                  saved.status !== 'success' ||
                  !saved.data.saved ||
                  saved.data.ignored_count > 0 ||
                  saved.data.saved_count !== Object.keys(sectionAnswers).length ||
                  saved.data.attempt_id !== attemptId
                ) {
                  throw new Error('The latest section answers could not be saved. Retry the lock.')
                }
                const latest = useStore.getState().test
                if (latest.attempt?.attemptId !== attemptId) return false
                const remaining = { ...(latest.pendingAnswers ?? {}) }
                for (const [questionId, value] of Object.entries(sectionAnswers)) {
                  if (sameAnswer(remaining[questionId], value)) delete remaining[questionId]
                }
                const hasUnsentSectionEdits = Object.keys(remaining).some(questionId => {
                  const question = latest.questions.find(item => item.id === questionId)
                  return (question?.section_id ?? question?.sectionId) === sectionId
                })
                useStore.setState({
                  test: {
                    ...latest,
                    savedAnswers: applyPatch(latest.savedAnswers ?? {}, sectionAnswers),
                    pendingAnswers: remaining,
                    draftRevision: saved.data.draft_revision ?? latest.draftRevision,
                    autosaveStatus: Object.keys(remaining).length ? 'saving' : 'saved',
                    lastAutosavedAt: new Date().toISOString(),
                  },
                })
                if (hasUnsentSectionEdits) {
                  throw new Error('A newer answer is still saving. Retry locking this section.')
                }
              }

              const latest = useStore.getState().test
              if (latest.attempt?.attemptId !== attemptId) return false
              const response = await testsAService.lockSection(
                activeTestId,
                sectionId,
                attemptId,
                latest.draftRevision ?? 0
              )
              if (response.status !== 'success' || !response.data?.locked) {
                throw new Error('The section could not be locked on the server.')
              }
              if (useStore.getState().test.attempt?.attemptId === attemptId) {
                useStore.setState(state => ({
                  test: {
                    ...state.test,
                    draftRevision: response.data.draft_revision,
                  },
                }))
                lockSection(sectionId)
              }
              return true
            } catch (error) {
              const latest = useStore.getState().test
              const reconciled = reconcileDraft(latest, error)
              if (reconciled) useStore.setState({ test: reconciled })
              addToast({
                message:
                  error instanceof Error
                    ? error.message
                    : 'The section could not be locked. Check your connection and retry.',
                type: 'error',
              })
              return false
            }
          }}
          onAnswerQuestion={answerQuestion}
          onConfidenceChange={setConfidence}
          onFlagQuestion={flagQuestion}
          onUnflagQuestion={unflagQuestion}
          onAdaptiveStep={handleAdaptiveStep}
          onSubmit={() => {
            setIsSubmitModalOpen(false)
            void handleSubmit()
          }}
          onToast={addToast}
          onClearAnswer={clearQuestionAnswer}
          examLanguage={test.examLanguage || 'en'}
          onLanguageChange={setExamLanguage}
        />
      </>
    )
  }

  if (test.results) {
    const firstMissed = (test.results.question_results ?? []).find(
      q => q.is_correct === false && Boolean(q.question_text?.trim())
    )
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900 py-8">
        <SEO title="Tests A+ - Results" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          {firstMissed && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-white p-4 text-slate-900 dark:border-indigo-800 dark:bg-slate-900 dark:text-white">
              <span className="text-sm font-semibold">Review your first missed question</span>
              <button
                type="button"
                className="min-h-11 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700"
                onClick={() =>
                  void navigate('/ai-tutor', {
                    state: {
                      initialPrompt:
                        `Walk me through this question from ${test.results?.test_title || 'my test'} one step at a time. Ask me to try before revealing the answer.\n${firstMissed.question_text}`.slice(
                          0,
                          2000
                        ),
                    },
                  })
                }
              >
                Ask AI Tutor
              </button>
            </div>
          )}
          <ResultsView
            key={test.results.attempt_id || test.results.test_id}
            result={test.results}
            onRemediate={(topics: string[]) => {
              const topicStr = topics.join(', ')
              setAiModalInitialTopic(topicStr)
              setAiModalInitialMode('weak_area')
              resetTestState()
              submitAttempted.current = false
              addToast({
                message: `🎯 Opening adaptive remediation drill for: ${topicStr}`,
                type: 'info',
              })
              void navigate('/tests-a', { replace: true })
              setIsAIModalOpen(true)
            }}
            onRetry={() => {
              resetTestState()
              submitAttempted.current = false
              const id = test.results?.test_id || test.testInfo?.testId
              if (id) void navigate(`/tests-a/${encodeURIComponent(id)}`, { replace: true })
              else void navigate('/tests-a')
            }}
            onBack={() => {
              resetTestState()
              submitAttempted.current = false
              setSearchParams({})
              void navigate('/tests-a')
            }}
          />
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#0a0a1f] py-3 sm:py-8 relative motion-safe:transition-colors duration-200">
      <SEO
        title="Tests A+"
        description="Practice smarter. Test yourself. Improve faster with Tests A+ adaptive CBT simulator and diagnostics."
      />

      {/* Ambient background visual glows matching user's design */}
      <div
        className="hidden lg:block pointer-events-none fixed inset-0 z-0 overflow-hidden"
        aria-hidden="true"
      >
        <div className="absolute -top-40 right-0 w-[45vmax] h-[45vmax] rounded-full bg-purple-600/10 blur-[100px]" />
        <div className="absolute top-1/3 -left-40 w-[40vmax] h-[40vmax] rounded-full bg-blue-600/10 blur-[100px]" />
      </div>

      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {isOnline && <StudyFocus />}
        <TestHeroHeader
          focused={Boolean(activeExam)}
          attempts={recent?.data}
          online={isOnline}
          onOpenImportModal={() => setIsImportModalOpen(true)}
          onOpenManualModal={() => setIsManualModalOpen(true)}
          onOpenAIModal={() => setIsAIModalOpen(true)}
        />

        {/* Offline Assessment Station Bar */}
        <OfflineStationBanner
          isOnline={isOnline}
          offlineBundlesCount={offlineBundles.length}
          localPendingSyncCount={localPendingSyncCount}
          isSyncingQueue={isSyncingQueue}
          onSync={handleManualSync}
        />

        {hasAccess === false && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-8 p-6 bg-gradient-to-r from-primary-500/10 to-purple-500/10 border border-primary-200 dark:border-primary-900/50 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-6"
          >
            <div>
              <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-2 flex items-center gap-2">
                <Star className="w-5 h-5 text-primary-500 fill-current" /> Unlock Tests A+ Elite
              </h3>
              <p className="text-gray-600 dark:text-slate-300">
                You need a premium subscription to start taking mock tests and access deep
                analytics.
              </p>
            </div>
            <Button
              onClick={() => navigate('/pricing')}
              className="shrink-0 shadow-lg shadow-primary-500/20"
            >
              View Plans
            </Button>
          </motion.div>
        )}

        {error && (
          <div
            role="status"
            className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-950/30 dark:text-red-300"
          >
            {error}
          </div>
        )}

        {/* Full Collection Header & Filter */}
        <div className="mb-4">
          <h2 className="text-xl font-bold text-gray-900 dark:text-white">
            {isOnline
              ? activeExam
                ? `${activeExam.name} practice`
                : 'All Practice Tests & Mocks'
              : 'Downloaded tests'}
          </h2>
          <p className="text-xs sm:text-sm text-gray-500 dark:text-slate-300">
            {isOnline
              ? activeExam
                ? 'Choose a test to start practising.'
                : 'Filter by exam, mode or difficulty.'
              : 'Only downloads for your account are shown.'}
          </p>
        </div>

        {isOnline &&
          (!activeExam ||
            largeCatalog ||
            tests.length > 1 ||
            normalizedSearch ||
            maxMinutes > 0 ||
            selectedModePill !== 'all' ||
            Object.values(filter).some(Boolean)) && (
            <TestFilterBar
              maxMinutes={maxMinutes}
              onTimeChange={setMaxMinutes}
              onReset={() => {
                setFilter({ mode: '', difficulty: '', aiMode: '', exam: '' })
                setSelectedModePill('all')
                setMaxMinutes(0)
                setSearchQuery('')
                setServerSearch('')
                if (searchParams.has('search')) setSearchParams({}, { replace: true })
              }}
              resultCount={
                isCatalogLoading ||
                catalogQueryError ||
                (largeCatalog && normalizedSearch !== serverSearch)
                  ? undefined
                  : filteredTests.length
              }
              hasMore={hasNextPage}
              selectedModePill={selectedModePill}
              onSelectModePill={(pillId, updates) => {
                setSelectedModePill(pillId)
                setFilter(prev => ({
                  ...prev,
                  mode: updates.mode,
                  aiMode: updates.aiMode,
                }))
              }}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              filter={filter}
              onFilterChange={updates => {
                if ('mode' in updates || 'aiMode' in updates) {
                  const { mode, aiMode } = { ...filter, ...updates }
                  setSelectedModePill(
                    ['adaptive', 'practice', 'contest', 'pyq'].includes(mode)
                      ? mode
                      : aiMode === 'ai_required'
                        ? 'ai'
                        : aiMode === 'no_ai'
                          ? 'non_ai'
                          : 'all'
                  )
                }
                setFilter(prev => ({ ...prev, ...updates }))
              }}
              offlineCount={offlineBundles.length}
              availableExams={activeExam ? [] : availableExams}
            />
          )}

        {isOnline && selectedModePill === 'pyq' ? (
          <div className="mb-10">
            <TargetExamPyqHub
              onStartPyqPaper={pyqPaper => void handleStartTest(pyqPaper)}
              onDownloadOffline={paper => void handleDownloadOffline(paper)}
              downloadingTestIds={downloadingTestIds}
              offlineBundles={offlineBundles}
            />
          </div>
        ) : (
          <>
            {isOnline &&
            (isCatalogLoading || (largeCatalog && normalizedSearch !== serverSearch)) ? (
              <p role="status" className="py-8 text-center">
                Searching tests…
              </p>
            ) : isOnline && catalogQueryError && !isFetchNextPageError ? (
              <button
                type="button"
                className="w-full py-3 underline"
                onClick={() => void refetchCatalog()}
              >
                Could not load tests. Retry
              </button>
            ) : (
              <TestCatalogCardGrid
                tests={isOnline ? filteredTests : tests}
                offlineBundles={offlineBundles}
                downloadingTestIds={downloadingTestIds}
                onStartTest={test => void handleStartTest(test)}
                onDownloadOffline={isOnline ? test => void handleDownloadOffline(test) : undefined}
              />
            )}
            {isOnline && hasNextPage && normalizedSearch === serverSearch && (
              <div className="mt-5 text-center">
                <Button
                  variant="outline"
                  disabled={isFetchingNextPage}
                  onClick={() => void fetchNextPage()}
                >
                  {isFetchingNextPage
                    ? 'Loading…'
                    : isFetchNextPageError
                      ? 'Retry loading more tests'
                      : 'Load more tests'}
                </Button>
              </div>
            )}
          </>
        )}
        {isOnline && !activeExam && (
          <div className="mt-8">
            <TestQuickActionsGrid
              onLaunchBlitz={() => setIsBlitzModalOpen(true)}
              onOpenFlashcards={() => setIsFlashcardsModalOpen(true)}
              onOpenMistakes={() => navigate('/revision')}
              onOpenAdaptiveDrill={() => {
                setIsCatModalOpen(true)
                // Cat adaptive modal active
              }}
            />
          </div>
        )}
      </div>

      <Suspense
        fallback={
          <p
            role="status"
            className="fixed bottom-24 inset-x-0 mx-auto w-fit rounded-xl bg-indigo-950 text-white px-5 py-3"
          >
            Opening…
          </p>
        }
      >
        {isAIModalOpen && (
          <AITestGeneratorModal
            isOpen={isAIModalOpen}
            onClose={() => {
              setIsAIModalOpen(false)
              setAiModalInitialTopic(undefined)
              setAiModalInitialMode(undefined)
            }}
            onTestGenerated={handleTestGenerated}
            hasAccess={hasAccess}
            initialTopic={aiModalInitialTopic}
            initialMode={aiModalInitialMode}
          />
        )}

        {isManualModalOpen && (
          <ManualTestCreationModal
            isOpen={isManualModalOpen}
            onClose={() => setIsManualModalOpen(false)}
            onTestCreated={newTest => {
              setTests(prev => [newTest, ...prev])
            }}
          />
        )}

        {isImportModalOpen && (
          <QuestionBankImportModal
            isOpen={isImportModalOpen}
            onClose={() => setIsImportModalOpen(false)}
            onImportComplete={() => {
              void handleRetryLoadTests()
            }}
          />
        )}

        {isBlitzModalOpen && (
          <TestBlitzModal isOpen={isBlitzModalOpen} onClose={() => setIsBlitzModalOpen(false)} />
        )}

        {isFlashcardsModalOpen && (
          <TestFlashcardsModal
            isOpen={isFlashcardsModalOpen}
            onClose={() => setIsFlashcardsModalOpen(false)}
          />
        )}

        {isCatModalOpen && (
          <CatAdaptiveModal isOpen={isCatModalOpen} onClose={() => setIsCatModalOpen(false)} />
        )}
      </Suspense>
    </div>
  )
})

export default TestsAPage
