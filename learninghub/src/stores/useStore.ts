import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import { createAuthSlice } from './slices/authSlice'
import { createUISlice } from './slices/uiSlice'
import { createProgressSlice } from './slices/progressSlice'
import { createTestsASlice } from './slices/testsASlice'
import { createTestSlice } from './slices/testSlice'
import type { AppState } from './types'

// localStorage is shared. A second tab can complete a test or save another draft
// between edits here. Keep this tab's recovery pointer and dirty values separately.
const tabKey = 'learninghub-exam-tab'

function readTab(userId?: string) {
  try {
    const value = JSON.parse(sessionStorage.getItem(tabKey) ?? 'null')
    if (userId && value?.userId === userId && value.test?.attempt?.attemptId) return value.test
  } catch {
    // Private browsing may disable session storage.
  }
}

function draftFields(test: AppState['test']) {
  return {
    draftRevision: test.draftRevision,
    conflicts: test.conflicts,
    pendingAnswers: test.pendingAnswers,
    savedAnswers: Object.fromEntries(
      Object.keys(test.pendingAnswers ?? {}).map(id => [id, test.savedAnswers?.[id] ?? []])
    ),
  }
}

export const useStore = create<AppState>()(
  persist(
    (...a) => ({
      ...createAuthSlice(...a),
      ...createUISlice(...a),
      ...createProgressSlice(...a),
      ...createTestsASlice(...a),
      ...createTestSlice(...a),
    }),
    {
      name: 'learninghub-storage',
      storage: createJSONStorage(() => localStorage),
      merge: (persisted, current) => {
        const saved = persisted as Partial<AppState> | undefined
        const id = saved?.auth?.user?.id
        const tab = readTab(id)
        const wasOfflineDemo = id === 'demo-admin-local-id' || id === 'demo-student-local-id'
        return {
          ...current,
          ...saved,
          test: {
            ...current.test,
            ...(tab ?? saved?.test),
            isSubmitting: false,
            isLoading: false,
          },
          auth: wasOfflineDemo ? current.auth : { ...current.auth, ...saved?.auth },
        }
      },
      partialize: state => ({
        theme: state.theme,
        recentSearches: state.recentSearches,
        dailyGoal: state.dailyGoal,
        hasSeenOnboarding: state.hasSeenOnboarding,
        settings: state.settings,
        // Persist Auth State
        auth: {
          isAuthenticated: state.auth.isAuthenticated,
          user: state.auth.user,
        },
        progress: {
          completedCourses: state.progress.completedCourses,
          bookmarks: state.progress.bookmarks,
          notes: state.progress.notes,
          xp: state.progress.xp,
          level: state.progress.level,
          streak: state.progress.streak,
        },
        achievements: state.achievements,
        // Persist unified test state for recovery
        test:
          state.test.isActive && state.test.attempt?.attemptId
            ? {
                mode: state.test.mode,
                assessmentMode: state.test.assessmentMode,
                isContestMode: state.test.isContestMode,
                isOfflineMode: state.test.isOfflineMode,
                isActive: state.test.isActive,
                currentQuestionIndex: state.test.currentQuestionIndex,
                questions: [], // Excluded from localStorage to prevent QuotaExceededError
                answers: state.test.answers,
                ...draftFields(state.test),
                sectionTimeRemaining: state.test.sectionTimeRemaining,
                visitedQuestionIds: state.test.visitedQuestionIds,
                examLanguage: state.test.examLanguage,
                confidences: state.test.confidences,
                flaggedQuestions: state.test.flaggedQuestions,
                lockedSectionIds: state.test.lockedSectionIds,
                activeSectionId: state.test.activeSectionId,
                adaptiveTheta: state.test.adaptiveTheta,
                adaptiveSem: state.test.adaptiveSem,
                timeRemaining: state.test.timeRemaining,
                deadlineMs: state.test.deadlineMs,
                testInfo: state.test.testInfo
                  ? {
                      testId: state.test.testInfo.testId,
                      testTitle: state.test.testInfo.testTitle,
                      totalQuestions: state.test.testInfo.totalQuestions,
                      timeLimit: state.test.testInfo.timeLimit,
                    }
                  : null,
                attempt: state.test.attempt,
                isSubmitting: false,
                lastAutosavedAt: state.test.lastAutosavedAt,
              }
            : {
                mode: 'tests-a',
                assessmentMode: 'ai',
                isContestMode: false,
                isOfflineMode: false,
                isActive: false,
                currentQuestionIndex: 0,
                questions: [],
                answers: {},
                confidences: {},
                flaggedQuestions: [],
                lockedSectionIds: [],
                activeSectionId: null,
                adaptiveTheta: 0,
                adaptiveSem: 1,
                timeRemaining: 0,
                testInfo: null,
                attempt: null,
                isSubmitting: false,
                lastAutosavedAt: null,
              },
      }),
      skipHydration: true,
    }
  )
)

// Skip the one-second countdown. Recovery obtains fresh questions and time from the server.
useStore.subscribe(({ test, auth }, previous) => {
  const prev = previous.test
  if (
    test.pendingAnswers === prev.pendingAnswers &&
    test.attempt?.attemptId === prev.attempt?.attemptId &&
    test.currentQuestionIndex === prev.currentQuestionIndex &&
    test.flaggedQuestions === prev.flaggedQuestions &&
    test.isActive === prev.isActive &&
    auth.user?.id === previous.auth.user?.id
  )
    return
  try {
    if (!auth.user?.id || !test.isActive || !test.attempt?.attemptId || test.isOfflineMode) {
      sessionStorage.removeItem(tabKey)
      return
    }
    const draft = {
      ...draftFields(test),
      isActive: true,
      mode: test.mode,
      assessmentMode: test.assessmentMode,
      testInfo: test.testInfo,
      attempt: test.attempt,
      answers: test.answers,
      timeRemaining: test.timeRemaining,
      deadlineMs: test.deadlineMs,
      currentQuestionIndex: test.currentQuestionIndex,
      flaggedQuestions: test.flaggedQuestions,
      lockedSectionIds: test.lockedSectionIds,
      sectionTimeRemaining: test.sectionTimeRemaining,
      activeSectionId: test.activeSectionId,
      confidences: test.confidences,
      visitedQuestionIds: test.visitedQuestionIds,
      examLanguage: test.examLanguage,
    }
    sessionStorage.setItem(tabKey, JSON.stringify({ userId: auth.user.id, test: draft }))
  } catch {
    // Shared persistence remains available when this tab has no storage quota.
  }
})

export type { AppState }
