import { mergeDraft, reconcileDraft } from '../../utils/attemptDraft'
import { StateCreator } from 'zustand'
import { trackEvent } from '../../services/analyticsGA4Service'
import { testsAService } from '../../services/testsAService'
import type { TestQuestion, TestResult, TestSection } from '../../services/testsAService'
import type { AppState, TestMode, TestInfo, TestAttemptState, UnifiedTestState } from '../types'
export type { TestMode, TestInfo, TestAttemptState, UnifiedTestState, TestSection }

function answersLocked(test: UnifiedTestState) {
  return (
    test.isSubmitting ||
    (test.isActive &&
      (test.timeRemaining <= 0 || (test.deadlineMs !== undefined && test.deadlineMs <= Date.now())))
  )
}

const initialState: UnifiedTestState = {
  lifecycleStatus: 'idle',
  mode: 'tests-a',
  isActive: false,
  isLoading: false,
  error: null,
  currentQuestionIndex: 0,
  questions: [],
  answers: {},
  pendingAnswers: {},
  confidences: {},
  flaggedQuestions: [],
  timeRemaining: 0,
  testInfo: null,
  attempt: null,
  results: null,
  isSubmitting: false,
  lastAutosavedAt: null,
  autosaveStatus: 'idle',
  sections: [],
  activeSectionId: null,
  lockedSectionIds: [],
  sectionTimeRemaining: {},
  assessmentMode: 'ai',
  adaptiveTheta: 0.0,
  adaptiveSem: 1.0,
  isOfflineMode: false,
  pendingSyncCount: 0,
  isContestMode: false,
  proctorViolations: 0,
  practiceFeedback: {},
  visitedQuestionIds: [],
  examLanguage: 'en',
  // Legacy compatibility
  currentAttempt: null,
  quizInfo: null,
}

export interface TestSlice {
  test: UnifiedTestState

  // Core actions
  startTest: (
    mode: TestMode,
    testId: string,
    testTitle: string,
    totalQuestions: number,
    timeLimit: number
  ) => void
  answerQuestion: (questionId: string, answerValue: string | string[]) => void
  setConfidence: (questionId: string, confidence: string) => void
  flagQuestion: (questionId: string) => void
  unflagQuestion: (questionId: string) => void
  navigateToQuestion: (index: number) => void
  setActiveSection: (sectionId: string | null) => void
  updateTestTimer: (timeRemaining: number) => void
  setTestQuestions: (
    questions: TestQuestion[],
    testInfo: TestInfo,
    attemptId: string,
    initialAnswers?: Record<string, string | string[]>,
    timeRemaining?: number,
    sections?: TestSection[],
    draftRevision?: number
  ) => void
  submitTest: (
    violations?: Array<{ type: string; timestamp: number; details?: string }>
  ) => Promise<{ success: boolean; score: number }>
  resetTestState: () => void
  abandonTest: () => void
  setTestResults: (results: TestResult) => void
  setLastAutosavedAt: (timestamp: number | string) => void
  setAutosaveStatus: (
    status: 'saved' | 'saving' | 'retrying' | 'offline' | 'recovered' | 'idle' | 'error'
  ) => void
  updateSubjectiveGrade: (payload: {
    questionId: string
    marksObtained: number
    isCorrect: boolean
    aiFeedback?: string
    rubric?:
      | Array<{
          name?: string
          criterion?: string
          score?: number
          maxScore?: number
          comment?: string
          feedback?: string
        }>
      | Record<string, unknown>
      | unknown[]
    strengths?: string[]
    improvements?: string[]
    newTotalScore?: number
    percentage: number
    passed: boolean
  }) => void

  // Assessment Mode actions
  setAssessmentMode: (
    mode: 'ai' | 'non_ai' | 'offline' | 'adaptive' | 'contest' | 'practice'
  ) => void
  setAdaptiveMetrics: (theta: number, sem: number) => void
  stepAdaptiveQuestion: (nextQuestion: TestQuestion) => void
  recordProctorViolation: () => void
  setPracticeFeedback: (
    questionId: string,
    feedback: { isCorrect: boolean; explanation: string; points: number }
  ) => void
  setPendingSyncCount: (count: number) => void
  lockSection: (sectionId: string) => void
  updateSectionTimer: (sectionId: string, timeRemaining: number) => void
  clearQuestionAnswer: (questionId: string) => void
  setExamLanguage: (lang: 'en' | 'hi') => void
  markQuestionVisited: (questionId: string) => void

  // Legacy compatibility methods (deprecated)
  quizStartAttempt: (
    quizId: string,
    quizTitle: string,
    totalQuestions: number,
    timeLimit: number
  ) => void
  quizAnswerQuestion: (questionId: string, answerValue: string) => void
  quizFlagQuestion: (questionId: string) => void
  quizUnflagQuestion: (questionId: string) => void
  quizNavigateToQuestion: (index: number) => void
  updateQuizTimer: (timeRemaining: number) => void
  setQuizQuestions: AppState['setQuizQuestions']
  submitQuiz: () => Promise<{ success: boolean; score: number }>
  resetQuizState: () => void
  clearQuiz: () => void
  abandonQuiz: () => void
}

export const createTestSlice: StateCreator<AppState & TestSlice, [], [], TestSlice> = (
  set,
  get
) => ({
  test: initialState,
  get testsA() {
    const t = get()?.test ?? initialState
    return { ...t, attemptId: t.attempt?.attemptId ?? null }
  },

  startTestAttempt: (
    testId: string,
    testTitle: string,
    totalQuestions: number,
    timeLimit: number
  ) => {
    get().startTest('tests-a', testId, testTitle, totalQuestions, timeLimit)
  },

  // ─── Core Actions ──────────────────────────────────────────────────────────

  startTest: (mode, testId, testTitle, totalQuestions, timeLimit) => {
    const attemptId = `attempt-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`
    const attemptState: TestAttemptState = {
      attemptId,
      testId,
      testTitle,
      status: 'in_progress',
      startedAt: new Date().toISOString(),
      totalQuestions,
      answeredQuestions: 0,
    }

    set(() => ({
      test: {
        ...initialState,
        lifecycleStatus: 'loading',
        mode,
        isActive: true,
        timeRemaining: timeLimit * 60,
        testInfo: { testId, testTitle, totalQuestions, timeLimit },
        attempt: attemptState,
        isLoading: true,
        flaggedQuestions: [],
        currentAttempt: attemptState, // Legacy compat
        quizInfo: { testId, testTitle, totalQuestions, timeLimit }, // Legacy compat
      },
    }))
    trackEvent('test_started', { test_id: testId, total_questions: totalQuestions, mode })
  },

  answerQuestion: (questionId: string, answerValue: string | string[]) => {
    if (Array.isArray(answerValue) ? !answerValue.length : !answerValue.trim()) {
      get().clearQuestionAnswer(questionId)
      return
    }
    set(state => {
      if (answersLocked(state.test)) return state
      const targetQ = state.test.questions.find(q => q.id === questionId)
      const sectionId = targetQ?.section_id || targetQ?.sectionId
      if (sectionId && state.test.lockedSectionIds?.includes(sectionId)) {
        return state
      }

      // Check section quota if maxQuestionsToAttempt is set (e.g. JEE Sec B 5/10)
      const currentSection = state.test.sections?.find(s => s.id === sectionId)
      if (currentSection?.maxQuestionsToAttempt) {
        const isAlreadyAnswered = Object.prototype.hasOwnProperty.call(
          state.test.answers,
          questionId
        )
        if (!isAlreadyAnswered) {
          const sectionQuestionIds = new Set(
            state.test.questions
              .filter(q => (q.section_id || q.sectionId) === sectionId)
              .map(q => q.id)
          )
          const currentSectionAnsweredCount = Object.keys(state.test.answers).filter(id =>
            sectionQuestionIds.has(id)
          ).length
          if (currentSectionAnsweredCount >= currentSection.maxQuestionsToAttempt) {
            return state
          }
        }
      }

      const newAnswers = { ...state.test.answers, [questionId]: answerValue }
      const newVisited = state.test.visitedQuestionIds?.includes(questionId)
        ? state.test.visitedQuestionIds
        : [...(state.test.visitedQuestionIds || []), questionId]
      return {
        test: {
          ...state.test,
          answers: newAnswers,
          visitedQuestionIds: newVisited,
          attempt: state.test.attempt
            ? { ...state.test.attempt, answeredQuestions: Object.keys(newAnswers).length }
            : null,
          pendingAnswers: { ...state.test.pendingAnswers, [questionId]: answerValue },
          autosaveStatus: state.test.isOfflineMode ? 'offline' : 'saving',
          currentAttempt: state.test.currentAttempt
            ? { ...state.test.currentAttempt, answeredQuestions: Object.keys(newAnswers).length }
            : null,
        },
      }
    })
  },

  setConfidence: (questionId: string, confidence: string) => {
    set(state => {
      if (answersLocked(state.test)) return state
      const targetQ = state.test.questions.find(q => q.id === questionId)
      const sectionId = targetQ?.section_id || targetQ?.sectionId
      if (sectionId && state.test.lockedSectionIds?.includes(sectionId)) {
        return state
      }
      return {
        test: {
          ...state.test,
          confidences: { ...state.test.confidences, [questionId]: confidence },
        },
      }
    })
  },

  flagQuestion: (questionId: string) => {
    set(state => {
      const targetQ = state.test.questions.find(q => q.id === questionId)
      const sectionId = targetQ?.section_id || targetQ?.sectionId
      if (sectionId && state.test.lockedSectionIds?.includes(sectionId)) {
        return state
      }
      return {
        test: {
          ...state.test,
          flaggedQuestions: state.test.flaggedQuestions.includes(questionId)
            ? state.test.flaggedQuestions
            : [...state.test.flaggedQuestions, questionId],
        },
      }
    })
  },

  unflagQuestion: (questionId: string) => {
    set(state => {
      const targetQ = state.test.questions.find(q => q.id === questionId)
      const sectionId = targetQ?.section_id || targetQ?.sectionId
      if (sectionId && state.test.lockedSectionIds?.includes(sectionId)) {
        return state
      }
      return {
        test: {
          ...state.test,
          flaggedQuestions: state.test.flaggedQuestions.filter(id => id !== questionId),
        },
      }
    })
  },

  navigateToQuestion: (index: number) => {
    set(state => {
      if (!Number.isInteger(index) || !state.test.questions.length) return state
      const validIndex = Math.max(0, Math.min(index, state.test.questions.length - 1))
      const { [validIndex]: targetQ } = state.test.questions
      const sectionId = targetQ?.section_id || targetQ?.sectionId || state.test.activeSectionId
      const visited =
        targetQ && !state.test.visitedQuestionIds?.includes(targetQ.id)
          ? [...(state.test.visitedQuestionIds || []), targetQ.id]
          : state.test.visitedQuestionIds || []
      return {
        test: {
          ...state.test,
          currentQuestionIndex: validIndex,
          activeSectionId: sectionId,
          visitedQuestionIds: visited,
        },
      }
    })
  },

  setActiveSection: (sectionId: string | null) => {
    set(state => {
      let nextIndex = state.test.currentQuestionIndex
      if (sectionId !== null && state.test.questions.length > 0) {
        const foundIndex = state.test.questions.findIndex(
          q => (q.section_id || q.sectionId) === sectionId
        )
        if (foundIndex !== -1) {
          nextIndex = foundIndex
        }
      }
      return {
        test: {
          ...state.test,
          activeSectionId: sectionId,
          currentQuestionIndex: nextIndex,
        },
      }
    })
  },

  updateTestTimer: (timeRemaining: number) => {
    set(state => ({
      test: {
        ...state.test,
        timeRemaining: Math.max(0, timeRemaining),
        deadlineMs: Date.now() + Math.max(0, timeRemaining) * 1000,
      },
    }))
  },

  setTestQuestions: (
    questions,
    testInfo,
    attemptId,
    initialAnswers = {},
    timeRemaining,
    sections,
    draftRevision
  ) => {
    const resolvedSections = sections ?? testInfo.sections ?? []
    const firstSectionId = resolvedSections.length > 0 ? resolvedSections[0].id : null
    const initialLocked = resolvedSections.filter(s => s.is_locked || s.isLocked).map(s => s.id)
    const initialSectionTimers: Record<string, number> = {}
    resolvedSections.forEach(s => {
      const duration = s.duration_minutes || s.durationMinutes
      if ((s.is_timed || s.isTimed) && duration) {
        initialSectionTimers[s.id] = duration * 60
      }
    })

    set(state => {
      const current = state.test
      const sameAttempt = current.attempt?.attemptId === attemptId
      const seconds =
        timeRemaining ?? (sameAttempt ? current.timeRemaining : testInfo.timeLimit * 60)
      const now = Date.now()
      const deadlineMs =
        sameAttempt &&
        current.deadlineMs !== undefined &&
        (current.isOfflineMode || timeRemaining === undefined)
          ? current.deadlineMs
          : now + seconds * 1000
      const ids = new Set(questions.map(q => q.id))
      const queued = sameAttempt
        ? Object.fromEntries(
            Object.entries(current.pendingAnswers ?? {}).filter(([id]) => ids.has(id))
          )
        : {}
      const saved = Object.fromEntries(
        Object.entries(initialAnswers).filter(
          ([id, value]) => ids.has(id) && (Array.isArray(value) ? value.length : value?.trim())
        )
      )
      const draft = mergeDraft(
        saved,
        queued,
        sameAttempt && current.draftRevision !== undefined ? current.savedAnswers : undefined,
        sameAttempt ? current.conflicts : []
      )
      const { answers, pendingAnswers } = draft
      const currentQuestionIndex = sameAttempt
        ? Math.max(0, Math.min(current.currentQuestionIndex, questions.length - 1))
        : 0
      const attempt: TestAttemptState = {
        attemptId,
        testId: testInfo.testId,
        testTitle: testInfo.testTitle,
        status: 'in_progress',
        totalQuestions: questions.length,
        startedAt:
          sameAttempt && current.attempt ? current.attempt.startedAt : new Date().toISOString(),
        answeredQuestions: Object.keys(answers).length,
      }
      return {
        test: {
          ...current,
          isActive: true,
          results: null,
          isSubmitting: false,
          questions,
          sections: resolvedSections,
          currentQuestionIndex,
          activeSectionId: sameAttempt ? current.activeSectionId || firstSectionId : firstSectionId,
          lockedSectionIds: sameAttempt
            ? [...new Set([...initialLocked, ...(current.lockedSectionIds ?? [])])]
            : initialLocked,
          sectionTimeRemaining: sameAttempt
            ? { ...initialSectionTimers, ...current.sectionTimeRemaining }
            : initialSectionTimers,
          ...draft,
          draftRevision,
          autosaveStatus: draft.conflicts.length
            ? 'error'
            : Object.keys(pendingAnswers).length
              ? 'saving'
              : 'idle',
          lastAutosavedAt: sameAttempt ? current.lastAutosavedAt : null,
          confidences: sameAttempt ? current.confidences : {},
          flaggedQuestions: sameAttempt ? current.flaggedQuestions : [],
          visitedQuestionIds:
            sameAttempt && current.visitedQuestionIds?.length
              ? current.visitedQuestionIds
              : questions.length
                ? [questions[0].id]
                : [],
          examLanguage: current.examLanguage || 'en',
          testInfo,
          attempt,
          currentAttempt: attempt,
          deadlineMs,
          timeRemaining: Math.max(0, Math.min(seconds, Math.ceil((deadlineMs - now) / 1000))),
          isLoading: false,
          error: null,
        },
      }
    })
  },

  submitTest: async (violations?: Array<{ type: string; timestamp: number; details?: string }>) => {
    const { test } = get()
    const { testInfo, answers, confidences, attempt, timeRemaining } = test

    if (!testInfo || !attempt) {
      return { success: false, score: 0 }
    }

    if (
      test.isSubmitting ||
      test.lifecycleStatus === 'submitting' ||
      (test.conflicts?.length ?? 0) > 0
    ) {
      return { success: false, score: 0 }
    }

    set(state => ({
      test: {
        ...state.test,
        isSubmitting: true,
        lifecycleStatus: 'submitting',
      },
    }))

    try {
      const timeTaken = Math.max(0, testInfo.timeLimit * 60 - timeRemaining)

      const response = await testsAService.submitTest(
        testInfo.testId,
        { ...answers, ...test.pendingAnswers },
        timeTaken,
        attempt.attemptId,
        confidences,
        violations,
        test.draftRevision
      )

      if (get().test.attempt?.attemptId !== attempt.attemptId) return { success: false, score: 0 }
      const resultData = response.data
      if (response.status === 'success' && typeof resultData?.score === 'number') {
        // Clean up localStorage backup on successful submission
        if (typeof window !== 'undefined') {
          try {
            localStorage.removeItem(`lh_test_answers_${attempt.attemptId}`)
          } catch {
            // non-critical
          }
        }

        set(state => ({
          test: {
            ...state.test,
            lifecycleStatus: 'completed',
            isActive: false,
            results: resultData,
            pendingAnswers: {},
            error: null,
            isLoading: false,
            isSubmitting: false,
            attempt: state.test.attempt ? { ...state.test.attempt, status: 'completed' } : null,
            currentAttempt: state.test.currentAttempt
              ? { ...state.test.currentAttempt, status: 'completed' }
              : null,
          },
        }))

        // Re-hydrate user XP and global state optimistically to stay in sync with Gamification backend
        void get().fetchMe()

        trackEvent('test_completed', {
          test_id: testInfo.testId,
          score: resultData.score,
          correct_answers: resultData.correct_count,
          total_questions: test.questions.length,
          mode: test.mode,
        })

        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('data:test-updated'))
        }

        return { success: true, score: Number(resultData.score ?? 0) }
      }

      set(state => ({
        test: {
          ...state.test,
          lifecycleStatus: 'error',
          isLoading: false,
          isSubmitting: false,
          error: 'Submission failed',
        },
      }))
      return { success: false, score: 0 }
    } catch (error) {
      const latest = get().test
      if (latest.attempt?.attemptId !== attempt.attemptId) return { success: false, score: 0 }
      const refreshed = reconcileDraft(latest, error)
      const errMsg = refreshed
        ? 'Saved answers changed. Review them before submitting again.'
        : error instanceof Error
          ? error.message
          : 'Failed to submit test'
      set(state => ({
        test: {
          ...(refreshed ?? state.test),
          isLoading: false,
          isSubmitting: false,
          error: errMsg,
        },
      }))
      return { success: false, score: 0 }
    }
  },

  resetTestState: () => {
    // Clean up any localStorage backup
    const state = get()
    if (state.test.attempt?.attemptId && typeof window !== 'undefined') {
      try {
        localStorage.removeItem(`lh_test_answers_${state.test.attempt.attemptId}`)
      } catch {
        // non-critical
      }
    }
    set({ test: initialState })
  },

  abandonTest: () => {
    const state = get()
    if (state.test.attempt?.attemptId && typeof window !== 'undefined') {
      try {
        localStorage.removeItem(`lh_test_answers_${state.test.attempt.attemptId}`)
      } catch {
        // non-critical
      }
    }
    trackEvent('test_abandoned', {
      test_id: state.test.testInfo?.testId,
      answered_questions: Object.keys(state.test.answers).length,
      mode: state.test.mode,
    })
    set({
      test: {
        ...initialState,
        lifecycleStatus: 'abandoned',
        isActive: false,
      },
    })
  },

  setTestResults: (results: TestResult) => {
    set(state => ({
      test: {
        ...state.test,
        results,
        isActive: false,
        isLoading: false,
        isSubmitting: false,
      },
    }))
  },

  setLastAutosavedAt: timestamp => {
    set(state => ({
      test: {
        ...state.test,
        lastAutosavedAt:
          typeof timestamp === 'number' ? new Date(timestamp).toISOString() : timestamp,
      },
    }))
  },

  setAutosaveStatus: status => {
    set(state => ({
      test: {
        ...state.test,
        autosaveStatus: status,
      },
    }))
  },

  setAssessmentMode: mode => {
    set(state => ({
      test: {
        ...state.test,
        assessmentMode: mode,
        isContestMode: mode === 'contest',
        isOfflineMode: mode === 'offline',
      },
    }))
  },

  setAdaptiveMetrics: (theta, sem) => {
    set(state => ({
      test: {
        ...state.test,
        adaptiveTheta: theta,
        adaptiveSem: sem,
      },
    }))
  },

  stepAdaptiveQuestion: nextQuestion => {
    set(state => {
      const { questions } = state.test
      // Start already includes the bank. Select the existing item instead of duplicating it.
      const index = questions.findIndex(question => question.id === nextQuestion.id)
      return {
        test: {
          ...state.test,
          questions: index >= 0 ? questions : [...questions, nextQuestion],
          currentQuestionIndex: index >= 0 ? index : questions.length,
        },
      }
    })
  },

  recordProctorViolation: () => {
    set(state => ({
      test: {
        ...state.test,
        proctorViolations: state.test.proctorViolations + 1,
      },
    }))
  },

  setPracticeFeedback: (questionId, feedback) => {
    set(state => ({
      test: {
        ...state.test,
        practiceFeedback: {
          ...state.test.practiceFeedback,
          [questionId]: feedback,
        },
      },
    }))
  },

  setPendingSyncCount: count => {
    set(state => ({
      test: {
        ...state.test,
        pendingSyncCount: count,
      },
    }))
  },

  clearQuestionAnswer: (questionId: string) => {
    set(state => {
      const targetQ = state.test.questions.find(q => q.id === questionId)
      const sectionId = targetQ?.section_id || targetQ?.sectionId
      if (sectionId && state.test.lockedSectionIds?.includes(sectionId)) {
        return state
      }
      if (answersLocked(state.test)) return state
      const { [questionId]: _answer, ...newAnswers } = state.test.answers
      const { [questionId]: _confidence, ...confidences } = state.test.confidences
      return {
        test: {
          ...state.test,
          answers: newAnswers,
          attempt: state.test.attempt
            ? { ...state.test.attempt, answeredQuestions: Object.keys(newAnswers).length }
            : null,
          confidences,
          pendingAnswers: { ...state.test.pendingAnswers, [questionId]: [] },
          autosaveStatus: state.test.isOfflineMode ? 'offline' : 'saving',
          currentAttempt: state.test.currentAttempt
            ? { ...state.test.currentAttempt, answeredQuestions: Object.keys(newAnswers).length }
            : null,
        },
      }
    })
  },

  setExamLanguage: (lang: 'en' | 'hi') => {
    set(state => ({
      test: {
        ...state.test,
        examLanguage: lang,
      },
    }))
  },

  markQuestionVisited: (questionId: string) => {
    set(state => {
      if (state.test.visitedQuestionIds?.includes(questionId)) return state
      return {
        test: {
          ...state.test,
          visitedQuestionIds: [...(state.test.visitedQuestionIds || []), questionId],
        },
      }
    })
  },

  lockSection: sectionId => {
    set(state => {
      const locked = state.test.lockedSectionIds || []
      if (locked.includes(sectionId)) return state
      const nextLocked = [...locked, sectionId]

      let nextActiveSectionId = state.test.activeSectionId
      let nextQuestionIndex = state.test.currentQuestionIndex

      if (state.test.sections && state.test.sections.length > 0) {
        const nextUnlockedSection = state.test.sections.find(s => !nextLocked.includes(s.id))
        if (nextUnlockedSection) {
          nextActiveSectionId = nextUnlockedSection.id
          const firstUnlockedQIndex = state.test.questions.findIndex(
            q => (q.section_id || q.sectionId) === nextUnlockedSection.id
          )
          if (firstUnlockedQIndex !== -1) {
            nextQuestionIndex = firstUnlockedQIndex
          }
        }
      }

      return {
        test: {
          ...state.test,
          lockedSectionIds: nextLocked,
          activeSectionId: nextActiveSectionId,
          currentQuestionIndex: nextQuestionIndex,
        },
      }
    })
  },

  updateSectionTimer: (sectionId, timeRemaining) => {
    set(state => ({
      test: {
        ...state.test,
        sectionTimeRemaining: {
          ...(state.test.sectionTimeRemaining || {}),
          [sectionId]: Math.max(0, timeRemaining),
        },
      },
    }))
  },

  updateSubjectiveGrade: payload => {
    set(state => {
      if (!state.test.results?.question_results) {
        return state
      }

      const feedbackText = payload.aiFeedback || (payload as any).feedback || ''
      const serializedFeedback = payload.rubric
        ? JSON.stringify({
            feedback: feedbackText,
            rubric: payload.rubric,
            strengths: payload.strengths,
            improvements: payload.improvements,
          })
        : feedbackText

      const newQuestionResults = state.test.results.question_results.map(qr => {
        if (qr.question_id === payload.questionId) {
          return {
            ...qr,
            marks_obtained: payload.marksObtained,
            is_correct: payload.isCorrect,
            ai_feedback: serializedFeedback || qr.ai_feedback,
            explanation: feedbackText || qr.explanation,
          }
        }
        return qr
      })

      return {
        test: {
          ...state.test,
          results: {
            ...state.test.results,
            score: payload.newTotalScore ?? state.test.results.score,
            percentage: payload.percentage,
            passed: payload.passed,
            question_results: newQuestionResults,
          },
        },
      }
    })
  },

  // ─── Legacy Compatibility Methods (Deprecated) ────────────────────────────

  quizStartAttempt: (quizId, quizTitle, totalQuestions, timeLimit) => {
    console.warn('[DEPRECATED] quizStartAttempt is deprecated, use startTest instead')
    get().startTest('legacy', quizId, quizTitle, totalQuestions, timeLimit)
  },

  quizAnswerQuestion: (questionId: string, answerValue: string) => {
    console.warn('[DEPRECATED] quizAnswerQuestion is deprecated, use answerQuestion instead')
    get().answerQuestion(questionId, answerValue)
  },

  quizFlagQuestion: (questionId: string) => {
    console.warn('[DEPRECATED] quizFlagQuestion is deprecated, use flagQuestion instead')
    get().flagQuestion(questionId)
  },

  quizUnflagQuestion: (questionId: string) => {
    console.warn('[DEPRECATED] quizUnflagQuestion is deprecated, use unflagQuestion instead')
    get().unflagQuestion(questionId)
  },

  quizNavigateToQuestion: (index: number) => {
    console.warn(
      '[DEPRECATED] quizNavigateToQuestion is deprecated, use navigateToQuestion instead'
    )
    get().navigateToQuestion(index)
  },

  updateQuizTimer: (timeRemaining: number) => {
    console.warn('[DEPRECATED] updateQuizTimer is deprecated, use updateTestTimer instead')
    get().updateTestTimer(timeRemaining)
  },

  setQuizQuestions: (questions, quizInfo) => {
    console.warn('[DEPRECATED] setQuizQuestions is deprecated, use setTestQuestions instead')
    // Create a mock attempt for legacy compatibility
    const attemptId = `attempt-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`
    const info: TestInfo =
      'testId' in quizInfo
        ? quizInfo
        : {
            testId: quizInfo.id,
            testTitle: quizInfo.title,
            totalQuestions: quizInfo.total_questions,
            timeLimit: quizInfo.time_limit,
          }
    const items = questions.map((q, index): TestQuestion => {
      if ('question_type' in q) return q
      return {
        id: q.id,
        text: q.text,
        explanation: q.explanation,
        question_type: 'mcq',
        difficulty: 0.5,
        bloom_level: 'understand',
        marks: 1,
        order: index,
        options: q.options.map((text, order) => ({ id: String(order), text, order })),
      }
    })
    get().setTestQuestions(items, info, attemptId, {}, info.timeLimit * 60)
  },

  submitQuiz: async () => {
    console.warn('[DEPRECATED] submitQuiz is deprecated, use submitTest instead')
    const result = await get().submitTest()
    return { success: result.success, score: result.score }
  },

  resetQuizState: () => {
    console.warn('[DEPRECATED] resetQuizState is deprecated, use resetTestState instead')
    get().resetTestState()
  },

  clearQuiz: () => {
    console.warn('[DEPRECATED] clearQuiz is deprecated, use resetTestState instead')
    get().resetTestState()
  },

  abandonQuiz: () => {
    console.warn('[DEPRECATED] abandonQuiz is deprecated, use abandonTest instead')
    get().abandonTest()
  },
})

export default createTestSlice
