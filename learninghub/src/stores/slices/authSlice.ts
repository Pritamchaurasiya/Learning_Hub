import { StateCreator } from 'zustand'
import { fetchApi, clearTokens } from '../../utils/api'
import { defaultProgress, defaultAchievements } from './progressSlice'
import { trackEvent } from '../../services/analyticsGA4Service'
import { useLearningContextStore } from '../useLearningContextStore'
import { clearWsAuthToken } from '../../services/examStationWebSocketService'
import type { UserPreferencePayload } from '../../types/learningContext'
import type { AppState, AuthSlice } from '../types'

const initialAuthState = { isAuthenticated: false, user: null, isHydrated: false }

function extractUserFromResponse(response: unknown): Record<string, unknown> | undefined {
  if (!response || typeof response !== 'object') return undefined
  const obj = response as Record<string, unknown>
  if (obj?.data && typeof obj.data === 'object') {
    const data = obj.data as Record<string, unknown>
    if (data?.user && typeof data.user === 'object') return data.user as Record<string, unknown>
    if (data?.id) return data
  }
  if (obj?.user && typeof obj.user === 'object') return obj.user as Record<string, unknown>
  if (obj?.id) return obj
  return undefined
}

// Notes have no server endpoint. Keep them local, separated by owner.
function switchProgress(state: AppState, next?: string) {
  const current = state.auth.user?.id
  const storageKey = (id?: string) => `lh-notes:${id ? `account:${id}` : 'guest'}`
  let notes = defaultProgress.notes
  try {
    localStorage.setItem(storageKey(current), JSON.stringify(state.progress.notes ?? {}))
    const saved = JSON.parse(localStorage.getItem(storageKey(next)) ?? '{}')
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) notes = saved
  } catch {
    // Restricted storage should not prevent sign-out.
  }
  return {
    progress: { ...defaultProgress, notes },
    achievements: defaultAchievements,
    recentSearches: [],
    notifications: [],
  }
}

export const createAuthSlice: StateCreator<AppState, [], [], AuthSlice> = (set, get) => ({
  auth: initialAuthState,
  setAuth: (_token, _refreshToken, user) => {
    window.dispatchEvent(new Event('auth:changed'))
    if (get().auth.user?.id !== user.id) {
      if (get().auth.user?.id) useLearningContextStore.getState().clearContext()
      get().resetTestState()
      set(switchProgress(get(), user.id))
    }
    // Tokens are managed by httpOnly cookies (backend).
    // No localStorage or in-memory token storage needed.
    set(state => ({
      auth: { isAuthenticated: true, user, isHydrated: state.auth.isHydrated },
      progress: {
        ...state.progress,
        xp: user?.xp ?? state.progress.xp ?? 0,
        level: user?.level ?? state.progress.level ?? 1,
        streak: user?.streak ?? state.progress.streak ?? 0,
        lastActive: user?.lastActive ?? state.progress.lastActive ?? new Date().toISOString(),
      },
    }))
    if (user?.examPreference) {
      useLearningContextStore.getState().reconcileWithUser(user.examPreference)
    }
    trackEvent('user_authenticated', { user_id: user?.id })
  },
  updateUser: userData => {
    set(state => ({
      auth: {
        ...state.auth,
        user: state.auth.user ? { ...state.auth.user, ...userData } : null,
      },
    }))
  },
  logout: async (localOnly = false) => {
    const activeUser = get().auth.user?.id
    if (get().auth.isAuthenticated && localOnly !== true) {
      try {
        await fetchApi('/auth/logout', { method: 'POST' })
      } catch (error) {
        console.warn('[Auth] Logout request failed:', error)
      }
    }
    if (get().auth.user?.id !== activeUser) return
    window.dispatchEvent(new Event('auth:changed'))
    // clearTokens expires cookies and clears any legacy localStorage
    await clearTokens()
    // Clear in-memory WebSocket auth token
    clearWsAuthToken()
    useLearningContextStore.getState().clearContext()
    get().resetTestState()
    set({
      auth: { isAuthenticated: false, user: null, isHydrated: true },
      ...switchProgress(get()),
    })
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('data:progress-updated'))
    }
    trackEvent('user_logged_out')
  },
  setHydrated: async () => {
    set(state => ({
      auth: { ...state.auth, isHydrated: true },
    }))
  },
  fetchMe: async () => {
    const session = get().auth
    try {
      const response = await fetchApi('/auth/me')
      if (get().auth !== session) return
      const userData = extractUserFromResponse(response)

      if (!userData?.id) {
        void get().logout(true)
        return
      }

      if (session.user?.id !== userData.id) {
        if (session.user?.id) {
          window.dispatchEvent(new Event('auth:changed'))
          useLearningContextStore.getState().clearContext()
        }
        get().resetTestState()
        set(switchProgress(get(), String(userData.id)))
      }
      const examPref =
        (userData as Record<string, unknown>).examPreference ||
        (userData as Record<string, unknown>).exam_preference
      if (examPref) {
        useLearningContextStore
          .getState()
          .reconcileWithUser(examPref as unknown as UserPreferencePayload)
      }

      set(state => ({
        auth: {
          ...state.auth,
          isAuthenticated: true,
          user: userData as unknown as AppState['auth']['user'],
        },
        progress: {
          ...state.progress,
          xp: (userData.xp as number) ?? state.progress.xp ?? 0,
          level: (userData.level as number) ?? state.progress.level ?? 1,
          streak: (userData.streak as number) ?? state.progress.streak ?? 0,
          lastActive:
            (userData.lastActive as string) ??
            (userData.last_login_at as string) ??
            state.progress.lastActive ??
            new Date().toISOString(),
          completedCourses:
            (userData.completedCourses as string[]) ??
            (userData.completed_courses as string[]) ??
            state.progress.completedCourses ??
            [],
        },
      }))
    } catch (err) {
      if (
        get().auth === session &&
        err instanceof Error &&
        (err.message === 'Unauthorized' || err.message.includes('Session expired'))
      ) {
        void get().logout(true)
      }
    }
  },
})
