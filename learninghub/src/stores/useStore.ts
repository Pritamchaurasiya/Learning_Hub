import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import { createAuthSlice } from './slices/authSlice'
import { createUISlice } from './slices/uiSlice'
import { createProgressSlice } from './slices/progressSlice'
import { createTestsASlice } from './slices/testsASlice'
import { createTestSlice } from './slices/testSlice'
import type { AppState } from './types'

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
        const wasOfflineDemo = id === 'demo-admin-local-id' || id === 'demo-student-local-id'
        return {
          ...current,
          ...saved,
          test: {
            ...current.test,
            ...saved?.test,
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
                pendingAnswers: state.test.pendingAnswers,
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

export type { AppState }
