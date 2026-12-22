import { describe, it, expect, beforeEach, vi } from 'vitest'
import { useStore } from './useStore'
import { useLearningContextStore } from './useLearningContextStore'
import { fetchApi } from '../utils/api'

// Mock fetchApi and token methods
vi.mock('../utils/api', () => ({
  fetchApi: vi.fn(),
  setAccessToken: vi.fn().mockResolvedValue(undefined),
  setRefreshToken: vi.fn().mockResolvedValue(undefined),
  clearTokens: vi.fn().mockResolvedValue(undefined),
  getAccessToken: vi.fn().mockResolvedValue(null),
  getRefreshToken: vi.fn().mockResolvedValue(null),
}))

describe('useStore', () => {
  beforeEach(async () => {
    const { logout } = useStore.getState()
    await logout()
    vi.clearAllMocks()
    localStorage.clear()
  })

  it('should have correct initial state', () => {
    const state = useStore.getState()
    expect(state.auth.isAuthenticated).toBe(false)
    expect(state.progress.xp).toBe(0)
    expect(state.progress.level).toBe(1)
    expect(state.sidebarOpen).toBe(false)
  })

  it.each(['demo-admin-local-id', 'demo-student-local-id'])(
    'discards obsolete offline demo sessions on hydration for %s',
    async id => {
      localStorage.setItem(
        'learninghub-storage',
        JSON.stringify({
          version: 0,
          state: { auth: { isAuthenticated: true, user: { id } }, recentSearches: ['physics'] },
        })
      )
      await useStore.persist.rehydrate()
      expect(useStore.getState().auth).toMatchObject({ isAuthenticated: false, user: null })
      expect(useStore.getState().recentSearches).toEqual(['physics'])
      useStore.setState({ recentSearches: [] })
    }
  )

  it('should toggle sidebar', () => {
    const { setSidebarOpen } = useStore.getState()

    setSidebarOpen(true)
    expect(useStore.getState().sidebarOpen).toBe(true)

    setSidebarOpen(false)
    expect(useStore.getState().sidebarOpen).toBe(false)
  })

  it('should toggle dark mode', () => {
    const { toggleDarkMode } = useStore.getState()

    // Initial state is system
    expect(useStore.getState().theme.mode).toBe('system')

    toggleDarkMode()
    expect(useStore.getState().theme.mode).toBe('light')

    toggleDarkMode()
    expect(useStore.getState().theme.mode).toBe('dark')

    toggleDarkMode()
    expect(useStore.getState().theme.mode).toBe('system')
  })

  it('should add and remove toasts', () => {
    const { addToast, removeToast } = useStore.getState()

    addToast({ message: 'Test message', type: 'success' })
    let state = useStore.getState()
    expect(state.toasts.length).toBe(1)
    expect(state.toasts[0].message).toBe('Test message')

    const toastId = state.toasts[0].id
    removeToast(toastId)
    state = useStore.getState()
    expect(state.toasts.length).toBe(0)
  })

  it('keeps local notes separate when accounts switch', async () => {
    const { setAuth, addNote, logout } = useStore.getState()
    const first = {
      id: 'one',
      email: 'one@example.invalid',
      xp: 1,
      level: 1,
      streak: 0,
      lastActive: new Date().toISOString(),
    }
    setAuth('', '', first)
    addNote('math', 'revise')
    await logout(true)
    setAuth('', '', { ...first, id: 'two' })
    expect(useStore.getState().progress.notes).toEqual({})
    setAuth('', '', first)
    expect(useStore.getState().progress.notes).toEqual({ math: 'revise' })
  })
  it.each(['login', 'restore'])('drops the previous account study focus on %s', async action => {
    const { setAuth, fetchMe } = useStore.getState()
    const student = {
      id: 'one',
      email: 'one@example.invalid',
      xp: 0,
      level: 1,
      streak: 0,
      lastActive: new Date().toISOString(),
    }
    setAuth('', '', student)
    useLearningContextStore.getState().reconcileWithUser({
      examId: 'study-bca',
      countryId: 'in',
      subjectIds: ['assembly'],
    })
    expect(useLearningContextStore.getState().examId).toBe('study-bca')
    const next = { ...student, id: 'two' }
    if (action === 'restore') {
      vi.mocked(fetchApi).mockResolvedValueOnce({ data: { user: next } })
      await fetchMe()
    } else setAuth('', '', next)
    expect(useStore.getState().auth.user?.id).toBe('two')
    expect(useLearningContextStore.getState()).toMatchObject({
      activeExam: null,
      subjectIds: [],
      targetExams: [],
    })
  })

  it('should handle authentication state', async () => {
    const { setAuth, logout } = useStore.getState()
    const mockUser = {
      id: '1',
      email: 'test@example.com',
      xp: 0,
      level: 1,
      streak: 0,
      lastActive: new Date().toISOString(),
    }

    await setAuth('fake-token', 'fake-refresh-token', mockUser)
    expect(useStore.getState().auth.isAuthenticated).toBe(true)
    expect(useStore.getState().auth.user).toEqual(mockUser)

    await logout()
    expect(useStore.getState().auth.isAuthenticated).toBe(false)
    expect(useStore.getState().auth.user).toBeNull()
  })

  it('converts a legacy quiz into a timed attempt with selectable options', () => {
    useStore
      .getState()
      .setQuizQuestions(
        [
          {
            id: 'q',
            text: 'Choose the first letter',
            options: ['A', 'B'],
            correctOption: 0,
            explanation: 'Alphabet',
          },
        ],
        {
          id: 'letters',
          title: 'Letters',
          description: 'Quiz',
          time_limit: 5,
          passing_score: 50,
          total_questions: 1,
          difficulty: 'easy',
        }
      )
    const { test, navigateToQuestion } = useStore.getState()
    expect(test.timeRemaining).toBe(300)
    expect(test.testInfo?.testId).toBe('letters')
    expect(test.questions[0].options[0]).toEqual({ id: '0', text: 'A', order: 0 })
    navigateToQuestion(Number.NaN)
    expect(useStore.getState().test.currentQuestionIndex).toBe(0)
    useStore.getState().resetTestState()
  })

  it('should set search query', () => {
    const { setSearchQuery } = useStore.getState()
    setSearchQuery('react tutorial')
    expect(useStore.getState().searchQuery).toBe('react tutorial')
  })

  it('should track recent searches', () => {
    const { addRecentSearch } = useStore.getState()
    addRecentSearch('react')
    addRecentSearch('typescript')
    addRecentSearch('python')

    const { recentSearches } = useStore.getState()
    expect(recentSearches).toContain('react')
    expect(recentSearches).toContain('typescript')
    expect(recentSearches).toContain('python')
  })

  it('should limit recent searches to 10', () => {
    const { addRecentSearch } = useStore.getState()
    for (let i = 0; i < 15; i++) {
      addRecentSearch(`search-${i}`)
    }

    expect(useStore.getState().recentSearches.length).toBeLessThanOrEqual(10)
  })

  it('should update daily goal', () => {
    const { updateDailyGoal } = useStore.getState()
    updateDailyGoal(10)
    expect(useStore.getState().dailyGoal.progress).toBe(10)
  })

  it('should reset daily goal', () => {
    const { updateDailyGoal, resetDailyGoal } = useStore.getState()
    updateDailyGoal(25)
    resetDailyGoal()

    const { dailyGoal } = useStore.getState()
    expect(dailyGoal.progress).toBe(0)
    expect(dailyGoal.target).toBe(50)
  })

  it('should set loading state', () => {
    const { setLoading } = useStore.getState()
    setLoading(true, 'Loading...')

    const { loading } = useStore.getState()
    expect(loading.isLoading).toBe(true)
    expect(loading.message).toBe('Loading...')
  })
})
