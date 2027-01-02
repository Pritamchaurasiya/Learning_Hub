import React, { ReactElement } from 'react'
import { render, RenderOptions, RenderResult } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { HelmetProvider } from 'react-helmet-async'
import { CountryProvider } from '../context/CountryContext'
import { vi } from 'vitest'

// Mock the geolocation service to avoid API calls in tests
vi.mock('../services/geolocationService', () => ({
  detectCountryPipeline: vi
    .fn()
    .mockResolvedValue({ countryCode: 'US', method: 'ip' as const, countryId: 'c-us' }),
  requestBrowserGeolocation: vi.fn().mockResolvedValue({ countryCode: 'US', countryId: 'c-us' }),
  markLocationPermissionRequested: vi.fn(),
  hasRequestedLocationPermission: vi.fn().mockReturnValue(true),
  getCountryFlag: (code: string) => (code === 'US' ? '🇺🇸' : '🏳️'),
}))

// Mock fetchApi to avoid network calls
vi.mock('../utils/api', () => ({
  fetchApi: vi.fn().mockResolvedValue({ status: 'success', data: [] }),
}))

// Mock updatesService with all essential methods to prevent undefined calls in components and tests
vi.mock('../services/updatesService', async importOriginal => {
  const actual = await importOriginal<typeof import('../services/updatesService')>()
  return {
    ...actual,
    updatesService: {
      ...actual.updatesService,
      getUpdates: vi.fn().mockResolvedValue([]),
      getPersonalizedFeed: vi.fn().mockResolvedValue([]),
      getUpdateById: vi.fn().mockResolvedValue(null),
      createReminder: vi.fn().mockResolvedValue({ id: 'rem-1' }),
      getReminders: vi.fn().mockResolvedValue([]),
      saveBookmark: vi.fn().mockResolvedValue({ id: 'bmk-1' }),
      removeBookmark: vi.fn().mockResolvedValue(true),
      getBookmarks: vi.fn().mockResolvedValue([]),
      getSources: vi.fn().mockResolvedValue([]),
      getSubscriptions: vi.fn().mockResolvedValue([]),
      getStats: vi.fn().mockResolvedValue({
        total_updates: 0,
        urgent_updates: 0,
        active_deadlines: 0,
        tracked_sources: 0,
      }),
      createResultWatcher: vi.fn().mockResolvedValue({ id: 'rw-1' }),
      getResultWatchers: vi.fn().mockResolvedValue([]),
      createCollegeCircular: vi.fn().mockResolvedValue({ id: 'circ-1' }),
      publishCollegeCircular: vi.fn().mockResolvedValue({ id: 'circ-1' }),
      getCollegeCirculars: vi.fn().mockResolvedValue({ results: [], total_count: 0 }),
      logEngagement: vi.fn().mockResolvedValue(true),
      subscribeTarget: vi.fn().mockResolvedValue(true),
      unsubscribeTarget: vi.fn().mockResolvedValue(true),
      getNotificationPreferences: vi.fn().mockResolvedValue({
        quiet_hours_enabled: false,
        quiet_hours_start: '22:00:00',
        quiet_hours_end: '07:00:00',
        frequency: 'DAILY_DIGEST',
        urgency_threshold: 'URGENT_ONLY',
      }),
      saveNotificationPreferences: vi.fn().mockResolvedValue({ success: true }),
      updateNotificationPreferences: vi.fn().mockResolvedValue({ success: true }),
      generateSynergyCrossLinks: vi.fn().mockReturnValue([]),
      syncToStudyPlanner: vi.fn().mockResolvedValue({ id: 'task-1' }),
    },
  }
})

// Mock CatAdaptiveModal to avoid issues
vi.mock('../components/test/CatAdaptiveModal', () => ({
  CatAdaptiveModal: () => null,
}))

// Mock ExamSelectorModal
vi.mock('../components/exam/ExamSelectorModal', () => ({
  ExamSelectorModal: () => null,
}))

// Mock the learning context store - proper hoisted mock that works with selectors and setState/getState
const { mockLearningContextStore, mockStoreState } = vi.hoisted(() => {
  const storeState: Record<string, any> = {
    countryId: null,
    activeCountry: null,
    activeExam: null,
    activeSubjects: [],
    targetExams: [],
    stateRegion: null,
    examAuthority: null,
    targetExamDate: null,
    preparationStage: null,
    dailyGoal: null,
    switchExam: vi.fn(),
    setContext: vi.fn(),
    isTechTrack: vi.fn(() => {
      if (storeState.trackMode === 'TECH_CAREER') return true
      if (storeState.trackMode === 'EXAM_PREP') return false
      if (storeState.activeExam) {
        const cat = storeState.activeExam.category?.toLowerCase() || ''
        const name = storeState.activeExam.name?.toLowerCase() || ''
        return (
          cat.includes('tech') ||
          cat.includes('computer') ||
          cat.includes('software') ||
          name.includes('gate cs')
        )
      }
      return false
    }),
    trackMode: 'ALL',
    setTrackMode: vi.fn(),
  }

  const store = Object.assign(
    vi.fn((selector?: any) => {
      if (typeof selector === 'function') {
        return selector(storeState)
      }
      return storeState
    }),
    {
      getState: vi.fn(() => storeState),
      setState: vi.fn((newState: any) => {
        Object.assign(storeState, typeof newState === 'function' ? newState(storeState) : newState)
      }),
      subscribe: vi.fn(() => () => {}),
    }
  )

  return { mockLearningContextStore: store, mockStoreState: storeState }
})

vi.mock('../stores/useLearningContextStore', () => ({
  useStore: {
    persist: { rehydrate: vi.fn().mockResolvedValue(undefined) },
    getState: vi.fn(() => mockStoreState),
  },
  useLearningContextStore: mockLearningContextStore,
}))

// Create a custom render function that wraps components with providers
interface CustomRenderOptions extends Omit<RenderOptions, 'wrapper'> {
  route?: string
  queryClient?: QueryClient
}

function AllTheProviders({ children }: { children: React.ReactNode }) {
  const [queryClient] = React.useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: false,
            staleTime: 0,
            gcTime: 0,
          },
        },
      })
  )

  return (
    <QueryClientProvider client={queryClient}>
      <HelmetProvider>
        <BrowserRouter>
          <CountryProvider>{children}</CountryProvider>
        </BrowserRouter>
      </HelmetProvider>
    </QueryClientProvider>
  )
}

function renderWithRouter(
  ui: ReactElement,
  { route = '/', ...renderOptions }: CustomRenderOptions = {}
): RenderResult {
  window.history.pushState({}, 'Test page', route)
  return render(ui, { wrapper: AllTheProviders, ...renderOptions })
}

// Helper to wait for async operations
export const waitForAsync = () => new Promise(resolve => setTimeout(resolve, 0))

// Helper to create mock API responses
export const createMockResponse = <T,>(data: T, status = 'success') => ({
  status,
  data,
})

// Re-export everything from testing-library
export * from '@testing-library/react'

// Override render method
export { renderWithRouter as render, renderWithRouter as renderWithProviders }
