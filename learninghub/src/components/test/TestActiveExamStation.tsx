import { memo, useState, useMemo, useCallback, useEffect, useRef } from 'react'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import { WifiOff, LayoutGrid, ChevronDown, ChevronUp } from 'lucide-react'
import { SEO } from '../SEO'
import { TestExamHeader } from './TestExamHeader'
import { TestSectionTabBar } from './TestSectionTabBar'
import { TestQuestionPalette } from './TestQuestionPalette'
import { QuestionCard } from './QuestionCard'
import { TestNavigationControls } from './TestNavigationControls'
import { ProctoringWarningBanner } from './ProctoringWarningBanner'
import { SocraticReviewModal } from './SocraticReviewModal'
import { TestSubmitModal } from './TestSubmitModal'
import { ExamScientificCalculatorModal } from './ExamScientificCalculatorModal'
import { ExamScratchpadModal } from './ExamScratchpadModal'
import { ExamQuestionPaperModal } from './ExamQuestionPaperModal'
import { ExamInstructionsModal } from './ExamInstructionsModal'
import { KeyboardShortcutsModal } from './KeyboardShortcutsModal'
import { CognitivePacingSentinelModal } from './CognitivePacingSentinelModal'
import { useStore } from '../../stores/useStore'
import type { UnifiedTestState } from '../../stores/slices/testSlice'
import type { ProctoringViolation } from '../../hooks/useProctoring'
import type { TestSection } from '../../services/testsAService'

export interface TestActiveExamStationProps {
  test: UnifiedTestState
  isOnline: boolean
  isSubmitting: boolean
  isSubmitModalOpen: boolean
  setIsSubmitModalOpen: (open: boolean) => void
  tabSwitchCount: number
  isProctorWarningVisible: boolean
  proctorLastViolation: ProctoringViolation | null
  proctorViolationCount: number
  dismissProctorWarning: () => void
  activeSection: TestSection | null
  isCurrentSectionLocked: boolean
  practiceChecked: Record<string, boolean>
  onCheckPracticeAnswer: (questionId: string) => void
  adaptiveStepLoading: boolean
  socraticModalQuestion: {
    questionText: string
    selectedOptionText: string
    correctOptionText: string
  } | null
  setSocraticModalQuestion: (
    val: {
      questionText: string
      selectedOptionText: string
      correctOptionText: string
    } | null
  ) => void
  onNavigateToQuestion: (index: number) => void
  onSelectSection: (sectionId: string, firstIndex?: number) => void
  onLockSection: (sectionId: string) => void
  onAnswerQuestion: (questionId: string, optionId: string | string[]) => void
  onConfidenceChange: (questionId: string, level: string) => void
  onFlagQuestion: (questionId: string) => void
  onUnflagQuestion: (questionId: string) => void
  onAdaptiveStep: () => void
  onSubmit: () => void
  onToast: (toast: { message: string; type: 'info' | 'warning' | 'error' | 'success' }) => void
  remoteProctorWarning?: string | null
  dismissRemoteProctorWarning?: () => void
  isWsConnected?: boolean
  onClearAnswer?: (questionId: string) => void
  examLanguage?: 'en' | 'hi'
  onLanguageChange?: (lang: 'en' | 'hi') => void
  webcamStream?: MediaStream | null
  isWebcamActive?: boolean
}

export const TestActiveExamStation = memo(function TestActiveExamStation({
  test,
  isOnline,
  isSubmitting,
  isSubmitModalOpen,
  setIsSubmitModalOpen,
  tabSwitchCount,
  isProctorWarningVisible,
  proctorLastViolation,
  proctorViolationCount,
  dismissProctorWarning,
  activeSection,
  isCurrentSectionLocked,
  practiceChecked,
  onCheckPracticeAnswer,
  adaptiveStepLoading,
  socraticModalQuestion,
  setSocraticModalQuestion,
  onNavigateToQuestion,
  onSelectSection,
  onLockSection,
  onAnswerQuestion,
  onConfidenceChange,
  onFlagQuestion,
  onUnflagQuestion,
  onAdaptiveStep,
  onSubmit,
  onToast,
  remoteProctorWarning,
  dismissRemoteProctorWarning,
  isWsConnected = false,
  onClearAnswer,
  examLanguage: propExamLanguage,
  onLanguageChange: propOnLanguageChange,
  webcamStream,
  isWebcamActive = false,
}: TestActiveExamStationProps) {
  const [isMobilePaletteOpen, setIsMobilePaletteOpen] = useState(false)
  const [isWebcamMinimized, setIsWebcamMinimized] = useState(false)

  // CBT Exam Station Tool Modals
  const [isCalculatorOpen, setIsCalculatorOpen] = useState(false)
  const [isScratchpadOpen, setIsScratchpadOpen] = useState(false)
  const [isQuestionPaperOpen, setIsQuestionPaperOpen] = useState(false)
  const [isInstructionsOpen, setIsInstructionsOpen] = useState(false)
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false)

  // Listen for '?' keyboard shortcut to toggle examination shortcuts dialog
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target as HTMLElement)?.isContentEditable
      ) {
        return
      }
      if (e.key === '?' || (e.key === '/' && e.shiftKey)) {
        e.preventDefault()
        setIsShortcutsOpen(prev => !prev)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  const [fontSize, setFontSize] = useState<'sm' | 'md' | 'lg'>('md')

  // Cognitive Fatigue & Pacing Sentinel States
  const [isPacingSentinelOpen, setIsPacingSentinelOpen] = useState(false)
  const [pacingSentinelReason, setPacingSentinelReason] = useState<
    'rush_detected' | 'endurance_milestone'
  >('rush_detected')
  const [isPacingMuted, setIsPacingMuted] = useState(false)
  const [consecutiveRushCount, setConsecutiveRushCount] = useState(0)
  const [recentDurations, setRecentDurations] = useState<number[]>([])
  const questionStartTimeRef = useRef<number>(Date.now())
  const enduranceMilestoneTriggeredRef = useRef(false)

  // Track question enter time
  useEffect(() => {
    questionStartTimeRef.current = Date.now()
  }, [test.currentQuestionIndex])

  // Monitor endurance milestones (30+ mins continuous testing)
  useEffect(() => {
    if (isPacingMuted || enduranceMilestoneTriggeredRef.current) return
    const totalLimit = (test.testInfo?.timeLimit || 30) * 60
    const elapsed = totalLimit - test.timeRemaining
    if (elapsed >= 1800 && totalLimit >= 1800) {
      enduranceMilestoneTriggeredRef.current = true
      setPacingSentinelReason('endurance_milestone')
      setIsPacingSentinelOpen(true)
    }
  }, [test.timeRemaining, test.testInfo?.timeLimit, isPacingMuted])

  const trackQuestionTiming = useCallback(() => {
    const duration = Math.max(1, Math.round((Date.now() - questionStartTimeRef.current) / 1000))
    questionStartTimeRef.current = Date.now()
    setRecentDurations(prev => [...prev.slice(-9), duration])

    if (isPacingMuted) return

    if (duration < 15) {
      setConsecutiveRushCount(prev => {
        const next = prev + 1
        if (next >= 3) {
          setPacingSentinelReason('rush_detected')
          setIsPacingSentinelOpen(true)
          return 0
        }
        return next
      })
    } else {
      setConsecutiveRushCount(0)
    }
  }, [isPacingMuted])

  // Fallback to store actions if not passed directly in props
  const storeClearAnswer = useStore(state => state.clearQuestionAnswer)
  const storeSetLanguage = useStore(state => state.setExamLanguage)

  const handleClearAnswer = useCallback(
    (qId: string) => {
      if (onClearAnswer) {
        onClearAnswer(qId)
      } else if (storeClearAnswer) {
        storeClearAnswer(qId)
      }
    },
    [onClearAnswer, storeClearAnswer]
  )

  const currentLanguage = propExamLanguage || test.examLanguage || 'en'
  const handleLanguageChange = useCallback(
    (lang: 'en' | 'hi') => {
      if (propOnLanguageChange) {
        propOnLanguageChange(lang)
      } else if (storeSetLanguage) {
        storeSetLanguage(lang)
      }
    },
    [propOnLanguageChange, storeSetLanguage]
  )

  const currentQuestion = test.questions[test.currentQuestionIndex]
  const progress = test.testInfo?.adaptive
  const reduced = useReducedMotion()
  const station = useRef<HTMLDivElement>(null)
  const cursor = progress ? currentQuestion?.id : undefined
  useEffect(() => {
    if (cursor && station.current) {
      station.current.focus({ preventScroll: true })
      if (station.current.getBoundingClientRect().top < 0)
        station.current.scrollIntoView({ block: 'start', behavior: 'instant' })
    }
  }, [cursor])
  const selectedAnswer = currentQuestion ? (test.answers[currentQuestion.id] ?? null) : null
  const isFlagged = currentQuestion ? test.flaggedQuestions.includes(currentQuestion.id) : false

  // Section quota calculation (e.g. JEE Main Section B: attempt 5 of 10)
  const quotaInfo = useMemo(() => {
    if (!activeSection?.maxQuestionsToAttempt) return undefined
    const secQIds = new Set(
      test.questions.filter(q => (q.section_id || q.sectionId) === activeSection.id).map(q => q.id)
    )
    if (activeSection.maxQuestionsToAttempt >= secQIds.size) return undefined
    const currentAttempted = Object.keys(test.answers).filter(id => secQIds.has(id)).length
    return {
      maxAllowed: activeSection.maxQuestionsToAttempt,
      currentAttempted,
    }
  }, [activeSection, test.questions, test.answers])

  // CBT Navigation Handlers
  const handleSaveAndNext = useCallback(() => {
    trackQuestionTiming()
    if (test.currentQuestionIndex < test.questions.length - 1) {
      onNavigateToQuestion(test.currentQuestionIndex + 1)
    }
  }, [trackQuestionTiming, test.currentQuestionIndex, test.questions.length, onNavigateToQuestion])

  const handleSaveAndMarkForReview = useCallback(() => {
    trackQuestionTiming()
    if (currentQuestion && !isFlagged) {
      onFlagQuestion(currentQuestion.id)
    }
    if (test.currentQuestionIndex < test.questions.length - 1) {
      onNavigateToQuestion(test.currentQuestionIndex + 1)
    }
  }, [
    trackQuestionTiming,
    currentQuestion,
    isFlagged,
    onFlagQuestion,
    test.currentQuestionIndex,
    test.questions.length,
    onNavigateToQuestion,
  ])

  const handleMarkForReviewAndNext = useCallback(() => {
    trackQuestionTiming()
    if (currentQuestion && !isFlagged) {
      onFlagQuestion(currentQuestion.id)
    }
    if (test.currentQuestionIndex < test.questions.length - 1) {
      onNavigateToQuestion(test.currentQuestionIndex + 1)
    }
  }, [
    trackQuestionTiming,
    currentQuestion,
    isFlagged,
    onFlagQuestion,
    test.currentQuestionIndex,
    test.questions.length,
    onNavigateToQuestion,
  ])

  const handleClearCurrentResponse = useCallback(() => {
    if (currentQuestion) {
      handleClearAnswer(currentQuestion.id)
      onToast({
        message: 'Selected response cleared.',
        type: 'info',
      })
    }
  }, [currentQuestion, handleClearAnswer, onToast])

  // Global Keyboard Shortcuts for CBT Examination
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable ||
          target.closest('.cm-editor'))
      ) {
        return
      }

      if (e.key === 'Escape') {
        if (isShortcutsOpen) setIsShortcutsOpen(false)
        if (isCalculatorOpen) setIsCalculatorOpen(false)
        if (isScratchpadOpen) setIsScratchpadOpen(false)
        if (isQuestionPaperOpen) setIsQuestionPaperOpen(false)
        if (isInstructionsOpen) setIsInstructionsOpen(false)
        if (isSubmitModalOpen) setIsSubmitModalOpen(false)
        return
      }

      if (
        isSubmitModalOpen ||
        isCalculatorOpen ||
        isScratchpadOpen ||
        isQuestionPaperOpen ||
        isInstructionsOpen ||
        isShortcutsOpen
      ) {
        return
      }

      if (adaptiveStepLoading) return
      const key = e.key

      if (key === '?') {
        e.preventDefault()
        setIsShortcutsOpen(prev => !prev)
        return
      }

      if (key === 'ArrowRight' || ((e.altKey || !e.ctrlKey) && (key === 'n' || key === 'N'))) {
        e.preventDefault()
        handleSaveAndNext()
        return
      }

      if (key === 'ArrowLeft' || ((e.altKey || !e.ctrlKey) && (key === 'p' || key === 'P'))) {
        e.preventDefault()
        if (test.currentQuestionIndex > 0) {
          onNavigateToQuestion(test.currentQuestionIndex - 1)
        }
        return
      }

      if ((e.altKey || !e.ctrlKey) && (key === 'm' || key === 'M' || key === 'f' || key === 'F')) {
        e.preventDefault()
        handleMarkForReviewAndNext()
        return
      }

      if (e.altKey && (key === 'c' || key === 'C')) {
        e.preventDefault()
        handleClearCurrentResponse()
        return
      }

      if (currentQuestion && currentQuestion.options && currentQuestion.options.length > 0) {
        const isCoding =
          currentQuestion.question_type === 'coding' ||
          currentQuestion.type === 'coding' ||
          Boolean(currentQuestion.code_template)
        const isSubjective =
          currentQuestion.question_type === 'subjective' || currentQuestion.type === 'subjective'
        const isNumerical =
          currentQuestion.question_type === 'numerical' || currentQuestion.type === 'numerical'

        if (!isCoding && !isSubjective && !isNumerical && !isCurrentSectionLocked) {
          let optionIndex = -1
          if (['1', '2', '3', '4', '5', '6'].includes(key)) {
            optionIndex = parseInt(key, 10) - 1
          } else if (
            ['a', 'b', 'c', 'd', 'e', 'f'].includes(key.toLowerCase()) &&
            !e.ctrlKey &&
            !e.altKey
          ) {
            optionIndex = key.toLowerCase().charCodeAt(0) - 97
          }

          if (optionIndex >= 0 && optionIndex < currentQuestion.options.length) {
            e.preventDefault()
            const opt = currentQuestion.options[optionIndex]
            if (opt) {
              const isMultiSelect =
                currentQuestion.question_type === 'multiple_select' ||
                currentQuestion.type === 'MSQ'
              if (isMultiSelect) {
                const current = Array.isArray(selectedAnswer)
                  ? [...selectedAnswer]
                  : selectedAnswer
                    ? [selectedAnswer]
                    : []
                const next = current.includes(opt.id)
                  ? current.filter(id => id !== opt.id)
                  : [...current, opt.id]
                onAnswerQuestion(currentQuestion.id, next)
              } else {
                onAnswerQuestion(currentQuestion.id, opt.id)
              }
            }
          }
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [
    setIsSubmitModalOpen,
    adaptiveStepLoading,
    test.currentQuestionIndex,
    test.questions.length,
    currentQuestion,
    selectedAnswer,
    isCurrentSectionLocked,
    isShortcutsOpen,
    isCalculatorOpen,
    isScratchpadOpen,
    isQuestionPaperOpen,
    isInstructionsOpen,
    isSubmitModalOpen,
    handleSaveAndNext,
    handleMarkForReviewAndNext,
    handleClearCurrentResponse,
    onNavigateToQuestion,
    onAnswerQuestion,
  ])

  return (
    <div
      className={`min-h-screen bg-gray-50 dark:bg-gray-900 pb-16 ${
        fontSize === 'lg' ? 'text-base' : fontSize === 'sm' ? 'text-xs' : 'text-sm'
      }`}
    >
      <SEO title={`Tests A+ - ${test.testInfo?.testTitle ?? 'Test'}`} />

      {isWsConnected && (
        <span className="sr-only" data-testid="live-ws-indicator">
          WebSocket Connected
        </span>
      )}

      {!isOnline && (
        <div className="bg-amber-500 text-slate-950 font-bold px-4 py-2 text-xs flex items-center justify-center gap-2 shadow-md">
          <WifiOff className="w-4 h-4" />
          <span>
            Working Offline: Your answers are safely buffered locally. Reconnect before submitting.
          </span>
        </div>
      )}

      {remoteProctorWarning && (
        <div
          className="bg-rose-600 text-white font-medium px-4 py-3 flex items-center justify-between gap-3 shadow-lg"
          role="alert"
        >
          <div className="flex items-center gap-2.5">
            <span className="text-xl">⚠️</span>
            <div>
              <span className="font-bold uppercase tracking-wider text-xs block opacity-90">
                Live Proctor Intervention
              </span>
              <span className="text-sm">{remoteProctorWarning}</span>
            </div>
          </div>
          {dismissRemoteProctorWarning && (
            <button
              onClick={dismissRemoteProctorWarning}
              className="text-xs bg-white/20 hover:bg-white/30 text-white px-3 py-1.5 rounded-md font-semibold transition"
            >
              Acknowledge
            </button>
          )}
        </div>
      )}

      {(isProctorWarningVisible || proctorViolationCount > 0) && (
        <ProctoringWarningBanner
          isWarningVisible={isProctorWarningVisible}
          lastViolation={proctorLastViolation}
          onDismiss={dismissProctorWarning}
          violationCount={proctorViolationCount}
        />
      )}

      {/* Official Candidate Session Watermark */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 flex items-center justify-center opacity-[0.025] dark:opacity-[0.035] select-none rotate-[-15deg] text-2xl sm:text-4xl md:text-5xl font-black uppercase tracking-widest text-gray-900 dark:text-white"
      >
        {test.testInfo?.testTitle || 'Official CBT Assessment'} • CANDIDATE SESSION{' '}
        {test.attempt?.attemptId ? test.attempt.attemptId.slice(-6).toUpperCase() : 'VERIFIED'}
      </div>

      <TestExamHeader
        title={test.testInfo?.testTitle}
        assessmentMode={test.assessmentMode}
        adaptiveTheta={test.adaptiveTheta}
        adaptiveSem={test.adaptiveSem}
        timeRemaining={test.timeRemaining}
        tabSwitchCount={tabSwitchCount}
        autosaveStatus={test.autosaveStatus}
        lastAutosavedAt={test.lastAutosavedAt}
        isOnline={isOnline && !test.isOfflineMode}
        isSubmitting={isSubmitting || adaptiveStepLoading}
        answeredCount={progress?.confirmed ?? Object.keys(test.answers).length}
        currentQuestionIndex={progress?.confirmed ?? test.currentQuestionIndex}
        totalQuestions={progress?.cap ?? test.questions.length}
        onSubmitClick={() => setIsSubmitModalOpen(true)}
        examLanguage={currentLanguage}
        onLanguageChange={handleLanguageChange}
        onOpenQuestionPaper={() => setIsQuestionPaperOpen(true)}
        onOpenInstructions={() => setIsInstructionsOpen(true)}
        onOpenCalculator={() => setIsCalculatorOpen(true)}
        onOpenScratchpad={() => setIsScratchpadOpen(true)}
        onOpenShortcuts={() => setIsShortcutsOpen(true)}
        fontSize={fontSize}
        onChangeFontSize={setFontSize}
      />

      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-3 sm:py-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Main Question Workspace (8 cols on lg+) */}
          <div className="lg:col-span-8 min-w-0 space-y-3 sm:space-y-6">
            {!progress &&
              (test.assessmentMode !== 'practice' ||
                test.sections?.length > 1 ||
                activeSection?.isTimed ||
                activeSection?.is_timed ||
                isCurrentSectionLocked) && (
                <TestSectionTabBar
                  sections={test.sections || []}
                  questions={test.questions}
                  answers={test.answers}
                  activeSectionId={activeSection?.id || test.activeSectionId || undefined}
                  lockedSectionIds={test.lockedSectionIds}
                  isCurrentSectionLocked={isCurrentSectionLocked}
                  onSelectSection={(sectionId, firstIndex) => {
                    onSelectSection(sectionId, firstIndex)
                  }}
                  onLockSection={sectionId => {
                    onLockSection(sectionId)
                    onToast({
                      message: `🔒 Section "${activeSection?.title || 'Section'}" locked. Advanced to next section.`,
                      type: 'info',
                    })
                  }}
                  onWarning={message => {
                    onToast({
                      message,
                      type: 'warning',
                    })
                  }}
                />
              )}

            {/* Mobile/Tablet Collapsible Palette Bar (hidden on lg+ desktop) */}
            {progress ? (
              <div className="lg:hidden rounded-2xl border border-indigo-200/70 dark:border-indigo-900 bg-indigo-50/80 dark:bg-indigo-950/40 p-3 text-sm text-indigo-900 dark:text-indigo-100 flex flex-wrap justify-between gap-2">
                <strong>{progress.confirmed} confirmed</strong>
                <span>{progress.minimum} needed for a score</span>
              </div>
            ) : (
              <div className="block lg:hidden bg-white dark:bg-gray-800 rounded-xl p-3 border border-gray-200 dark:border-gray-700 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                      {
                        Object.values(test.answers).filter(
                          v => v !== undefined && v !== '' && (!Array.isArray(v) || v.length > 0)
                        ).length
                      }{' '}
                      Answered
                    </span>
                    {test.flaggedQuestions.length > 0 && (
                      <>
                        <span className="text-gray-300 dark:text-gray-600">•</span>
                        <span className="text-purple-600 dark:text-purple-400 font-medium">
                          {test.flaggedQuestions.length} Marked
                        </span>
                      </>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsMobilePaletteOpen(prev => !prev)}
                    className="inline-flex shrink-0 items-center gap-1.5 px-2 min-h-11 rounded-lg text-xs font-semibold bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors border border-blue-200 dark:border-blue-800 cursor-pointer"
                    aria-expanded={isMobilePaletteOpen}
                    aria-label="Toggle Question Grid"
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    <span>{isMobilePaletteOpen ? 'Hide Grid' : 'Question Grid'}</span>
                    {isMobilePaletteOpen ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                {isMobilePaletteOpen && (
                  <div className="mt-3 pt-3 border-t border-gray-100 dark:border-gray-700 max-h-72 overflow-y-auto">
                    <TestQuestionPalette
                      questions={test.questions}
                      currentIndex={test.currentQuestionIndex}
                      answers={test.answers}
                      flaggedQuestions={test.flaggedQuestions}
                      visitedQuestions={test.visitedQuestionIds}
                      onSelectQuestion={idx => {
                        onNavigateToQuestion(idx)
                        setIsMobilePaletteOpen(false)
                      }}
                      sections={test.sections}
                      activeSectionId={activeSection?.id || test.activeSectionId || undefined}
                    />
                  </div>
                )}
              </div>
            )}

            {currentQuestion && (
              <AnimatePresence mode={progress ? 'sync' : 'wait'}>
                <motion.div
                  key={currentQuestion.id}
                  ref={station}
                  tabIndex={-1}
                  role="group"
                  aria-label={progress ? `Adaptive question ${progress.confirmed + 1}` : undefined}
                  className="scroll-mt-44 rounded-2xl focus:outline-none"
                  initial={
                    reduced ? false : { opacity: 0, y: progress ? 6 : 0, x: progress ? 0 : 20 }
                  }
                  animate={{ opacity: 1, x: 0, y: 0 }}
                  exit={progress || reduced ? undefined : { opacity: 0, x: -20 }}
                  transition={{ duration: reduced ? 0 : 0.18, ease: 'easeOut' }}
                >
                  <QuestionCard
                    testId={test.testInfo?.testId || test.attempt?.testId}
                    question={currentQuestion}
                    currentIndex={progress?.confirmed ?? test.currentQuestionIndex}
                    totalQuestions={progress?.cap ?? test.questions.length}
                    selectedAnswer={selectedAnswer}
                    confidence={test.confidences[currentQuestion.id]}
                    isFlagged={isFlagged}
                    sectionTitle={test.sections?.length > 1 ? activeSection?.title : undefined}
                    isSectionLocked={isCurrentSectionLocked}
                    examLanguage={currentLanguage}
                    onAnswer={optionId =>
                      !adaptiveStepLoading && onAnswerQuestion(currentQuestion.id, optionId)
                    }
                    onConfidenceChange={level => onConfidenceChange(currentQuestion.id, level)}
                    onFlag={() => onFlagQuestion(currentQuestion.id)}
                    onUnflag={() => onUnflagQuestion(currentQuestion.id)}
                    onFlagAndAdvance={handleMarkForReviewAndNext}
                    onClearAnswer={() => handleClearAnswer(currentQuestion.id)}
                    quotaInfo={quotaInfo}
                    assessmentMode={test.assessmentMode}
                    practiceChecked={Boolean(practiceChecked[currentQuestion.id])}
                    onCheckPracticeAnswer={() => onCheckPracticeAnswer(currentQuestion.id)}
                    onDiagnoseMisconception={() => {
                      const selVal = Array.isArray(selectedAnswer)
                        ? selectedAnswer[0]
                        : selectedAnswer
                      // eslint-disable-next-line @typescript-eslint/no-explicit-any
                      const selOpt = currentQuestion.options?.find((o: any) => o.id === selVal)

                      const corrOpt =
                        currentQuestion.options?.find((o: any) => o.is_correct || o.isCorrect) ||
                        // eslint-disable-next-line @typescript-eslint/no-explicit-any
                        currentQuestion.options?.find((o: any) => o.id !== selVal)
                      setSocraticModalQuestion({
                        questionText: currentQuestion.text,
                        selectedOptionText: selOpt?.text || 'Your selected choice',
                        correctOptionText: corrOpt?.text || 'Conceptual ground truth',
                      })
                    }}
                  />
                </motion.div>
              </AnimatePresence>
            )}

            <TestNavigationControls
              assessmentMode={test.assessmentMode}
              currentIndex={progress?.confirmed ?? test.currentQuestionIndex}
              totalQuestions={progress?.cap ?? test.questions.length}
              hasSelectedAnswer={Boolean(selectedAnswer?.length) && isOnline}
              adaptiveStepLoading={adaptiveStepLoading}
              onPreviousQuestion={() => onNavigateToQuestion(test.currentQuestionIndex - 1)}
              onNextQuestion={() => onNavigateToQuestion(test.currentQuestionIndex + 1)}
              onAdaptiveStep={onAdaptiveStep}
              onSaveAndNext={
                test.currentQuestionIndex === test.questions.length - 1
                  ? () => setIsSubmitModalOpen(true)
                  : handleSaveAndNext
              }
              onSaveAndMarkForReview={handleSaveAndMarkForReview}
              onMarkForReviewAndNext={handleMarkForReviewAndNext}
              onClearResponse={handleClearCurrentResponse}
              isCurrentAnswered={Boolean(selectedAnswer)}
              isCurrentFlagged={isFlagged}
            />
          </div>

          {/* Sticky Palette Sidebar on Widescreen (4 cols on lg+) */}
          {progress ? (
            <aside
              aria-label="Adaptive progress"
              className="hidden lg:block lg:col-span-4 sticky top-44 rounded-3xl border border-indigo-100 bg-white/80 p-6 shadow-sm backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/80"
            >
              <h2 className="text-sm font-semibold text-indigo-700 dark:text-indigo-300">
                Adaptive test
              </h2>
              <p className="mt-4 text-2xl font-bold tracking-tight tabular-nums text-slate-950 dark:text-slate-50">
                {progress.confirmed} confirmed
              </p>
              <div className="my-4 flex gap-1" aria-hidden="true">
                {Array.from({ length: progress.cap }, (_, i) => (
                  <span
                    key={i}
                    className={`h-3 flex-1 rounded-sm motion-safe:transition-colors duration-200 ${i < progress.confirmed ? 'bg-indigo-600' : i === progress.confirmed ? 'bg-indigo-300' : 'bg-slate-200 dark:bg-slate-700'}`}
                  />
                ))}
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                {progress.confirmed < progress.minimum
                  ? `Confirm ${progress.minimum - progress.confirmed} more to receive a score.`
                  : 'You have enough confirmed answers for a score.'}
              </p>
              <p className="mt-4 border-t border-slate-200 dark:border-slate-700 pt-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Each answer guides the next question. The test can finish early when the estimate is
                precise enough.
              </p>
            </aside>
          ) : (
            <aside
              aria-label="Question Navigation & Exam Palette"
              className="hidden lg:block lg:col-span-4 sticky top-20 space-y-6"
            >
              <div className="bg-white dark:bg-gray-800 rounded-2xl p-5 border border-gray-200 dark:border-gray-700 shadow-sm">
                <div className="flex items-center justify-between mb-3 pb-2 border-b border-gray-100 dark:border-gray-700">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                    Question Palette ({test.questions.length})
                  </h3>
                  <span className="text-xs font-mono font-bold text-blue-600 dark:text-blue-400">
                    Q {test.currentQuestionIndex + 1} / {test.questions.length}
                  </span>
                </div>
                <TestQuestionPalette
                  questions={test.questions}
                  currentIndex={test.currentQuestionIndex}
                  answers={test.answers}
                  flaggedQuestions={test.flaggedQuestions}
                  visitedQuestions={test.visitedQuestionIds}
                  onSelectQuestion={onNavigateToQuestion}
                  sections={test.sections}
                  activeSectionId={activeSection?.id || test.activeSectionId || undefined}
                />
              </div>
            </aside>
          )}
        </div>
      </div>

      {/* Socratic Diagnostics Modal */}
      {socraticModalQuestion && (
        <SocraticReviewModal
          isOpen={Boolean(socraticModalQuestion)}
          onClose={() => setSocraticModalQuestion(null)}
          questionText={socraticModalQuestion.questionText}
          selectedOptionText={socraticModalQuestion.selectedOptionText}
          correctOptionText={socraticModalQuestion.correctOptionText}
        />
      )}

      {/* Submit Confirmation Modal */}
      <TestSubmitModal
        adaptive={progress}
        isOpen={isSubmitModalOpen}
        onClose={() => setIsSubmitModalOpen(false)}
        onSubmit={onSubmit}
        isSubmitting={isSubmitting}
        isOnline={isOnline}
        attemptedCount={Object.values(test.answers).filter(v => v !== undefined && v !== '').length}
        unansweredCount={Math.max(
          0,
          test.questions.length -
            Object.values(test.answers).filter(v => v !== undefined && v !== '').length
        )}
        flaggedCount={test.flaggedQuestions.length}
        timeRemaining={test.timeRemaining}
      />

      {/* CBT Virtual Scientific Calculator Modal */}
      <ExamScientificCalculatorModal
        isOpen={isCalculatorOpen}
        onClose={() => setIsCalculatorOpen(false)}
      />

      {/* CBT Digital Scratchpad Modal */}
      <ExamScratchpadModal isOpen={isScratchpadOpen} onClose={() => setIsScratchpadOpen(false)} />

      {/* Full Question Paper Preview Modal */}
      <ExamQuestionPaperModal
        isOpen={isQuestionPaperOpen}
        onClose={() => setIsQuestionPaperOpen(false)}
        questions={test.questions}
        sections={test.sections}
        answers={test.answers}
        flaggedQuestions={test.flaggedQuestions}
        onJumpToQuestion={idx => {
          setIsQuestionPaperOpen(false)
          onNavigateToQuestion(idx)
        }}
        examLanguage={currentLanguage}
      />

      {/* Official Instructions Modal */}
      <ExamInstructionsModal
        isOpen={isInstructionsOpen}
        onClose={() => setIsInstructionsOpen(false)}
        examName={test.testInfo?.testTitle || 'Target Competitive Exam'}
        examLanguage={currentLanguage}
      />

      {/* CBT Keyboard Shortcuts Help Modal */}
      <KeyboardShortcutsModal isOpen={isShortcutsOpen} onClose={() => setIsShortcutsOpen(false)} />

      {/* In-Exam Cognitive Fatigue & Mindful Pacing Sentinel Modal */}
      <CognitivePacingSentinelModal
        isOpen={isPacingSentinelOpen}
        onClose={() => setIsPacingSentinelOpen(false)}
        onMuteForSession={() => {
          setIsPacingMuted(true)
          setIsPacingSentinelOpen(false)
        }}
        triggerReason={pacingSentinelReason}
        averageTimePerQuestionSeconds={
          recentDurations.length > 0
            ? recentDurations.reduce((a, b) => a + b, 0) / recentDurations.length
            : 45
        }
        benchmarkTimeSeconds={Math.round(
          ((test.testInfo?.timeLimit || 30) * 60) / Math.max(1, test.questions.length)
        )}
        consecutiveRushCount={consecutiveRushCount || 3}
        totalTimeElapsedSeconds={Math.max(
          0,
          (test.testInfo?.timeLimit || 30) * 60 - test.timeRemaining
        )}
      />

      {/* Live Proctor Camera Feed */}
      {webcamStream && (
        <aside
          aria-label="Live Proctoring Camera Feed"
          className={`fixed z-40 transition-all duration-300 shadow-2xl backdrop-blur-md bg-slate-900/95 border border-slate-700/80 rounded-2xl flex flex-col items-center ${
            isWebcamMinimized
              ? 'bottom-20 right-4 p-2'
              : 'bottom-20 sm:bottom-4 right-4 p-2 max-w-[140px] sm:max-w-[160px]'
          }`}
        >
          <div className="flex items-center justify-between w-full mb-1 px-1">
            <div className="flex items-center gap-1.5 text-[10px] text-emerald-400 font-bold tracking-tight">
              <span
                className={`w-2 h-2 rounded-full ${
                  isWebcamActive ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                }`}
                aria-hidden="true"
              />
              <span className="hidden sm:inline">Proctor</span>
            </div>
            <button
              type="button"
              onClick={() => setIsWebcamMinimized(prev => !prev)}
              aria-label={
                isWebcamMinimized ? 'Expand proctor camera feed' : 'Minimize proctor camera feed'
              }
              className="text-slate-400 hover:text-white p-0.5 rounded text-[10px] transition ml-2"
            >
              {isWebcamMinimized ? '▲ Expand' : '▼ Minimize'}
            </button>
          </div>

          {!isWebcamMinimized && (
            <>
              <video
                ref={videoRef => {
                  if (videoRef && videoRef.srcObject !== webcamStream) {
                    videoRef.srcObject = webcamStream
                    videoRef.play().catch(() => {})
                  }
                }}
                autoPlay
                playsInline
                muted
                aria-label="Candidate webcam stream"
                className="w-28 h-20 sm:w-32 sm:h-24 object-cover rounded-xl bg-black border border-slate-800"
              />
              <span className="mt-1 text-[9px] font-mono text-slate-400">
                {isWebcamActive ? 'AI Guard Active' : 'Standby'}
              </span>
            </>
          )}
        </aside>
      )}
    </div>
  )
})
