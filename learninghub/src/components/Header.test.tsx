import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const { mockUseStore, setMockStore } = vi.hoisted(() => {
  const mockToggleDarkMode = vi.fn()
  const mockSetSidebarOpen = vi.fn()
  const mockLogout = vi.fn()

  const createDefaultStore = () => ({
    theme: { mode: 'system' },
    toggleDarkMode: mockToggleDarkMode,
    progress: { xp: 100, level: 5 },
    setSidebarOpen: mockSetSidebarOpen,
    dailyGoal: { progress: 30, target: 50 },
    auth: { isAuthenticated: false, user: null },
    logout: mockLogout,
  })

  let storeState = createDefaultStore()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mockUseStore = vi.fn((selector?: (state: any) => unknown) =>
    typeof selector === 'function' ? selector(storeState) : storeState
  )

  const setMockStore = (overrides: Record<string, unknown> = {}) => {
    storeState = { ...createDefaultStore(), ...overrides }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    mockUseStore.mockImplementation((selector?: (state: any) => unknown) =>
      typeof selector === 'function' ? selector(storeState) : storeState
    )
  }

  return { mockUseStore, setMockStore }
})

vi.mock('../stores/useStore', () => ({
  useStore: mockUseStore,
}))

vi.mock('../utils/api', () => ({
  fetchApi: vi.fn(),
}))

vi.mock('../hooks/useCountry', () => ({
  useCountry: () => ({
    countryId: 'all',
    countryCode: 'IN',
    countryName: 'India',
    flagEmoji: '🇮🇳',
    availableCountries: [],
    setCountry: vi.fn(),
    openCountrySelector: vi.fn(),
    closeCountrySelector: vi.fn(),
    openPermissionModal: vi.fn(),
    closePermissionModal: vi.fn(),
  }),
}))

vi.mock('framer-motion', () => ({
  motion: {
    div: ({
      children,
      initial: _initial,
      animate: _animate,
      exit: _exit,
      transition: _transition,
      whileHover: _whileHover,
      whileTap: _whileTap,
      ...props
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    }: any) => <div {...props}>{children}</div>,
    h1: ({
      children,
      initial: _initial,
      animate: _animate,
      exit: _exit,
      transition: _transition,
      whileHover: _whileHover,
      whileTap: _whileTap,
      ...props
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    }: any) => <h1 {...props}>{children}</h1>,
    button: ({
      children,
      initial: _initial,
      animate: _animate,
      exit: _exit,
      transition: _transition,
      whileHover: _whileHover,
      whileTap: _whileTap,
      ...props
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    }: any) => <button {...props}>{children}</button>,
  },
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  AnimatePresence: ({ children }: any) => <>{children}</>,
}))

vi.mock('./NotificationBell', () => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  NotificationBell: (_props: any) => <div>🔔</div>,
}))

vi.mock('./ui/ProgressRing', () => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  default: (_props: any) => <div>progress</div>,
}))

import Header from './Header'
import { offlineSyncService } from '../services/offlineSyncService'

function renderHeader(initialEntries = ['/']) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <Header />
    </MemoryRouter>
  )
}

describe('Header Component', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setMockStore()
  })

  it('renders header with logo text', () => {
    renderHeader()
    expect(screen.getAllByLabelText('LearningHub').length).toBeGreaterThanOrEqual(1)
  })

  it('renders search input with default placeholder', () => {
    renderHeader()
    expect(screen.getByPlaceholderText('Search exams, courses, tests...')).toBeInTheDocument()
  })

  it('renders context-aware search input when on updates page', () => {
    renderHeader(['/updates'])
    expect(
      screen.getByPlaceholderText('Search student updates, circulars, exams...')
    ).toBeInTheDocument()
  })

  it('renders XP and level badges when authenticated and opens LevelProgressionModal on click', async () => {
    setMockStore({
      auth: { isAuthenticated: true, user: { username: 'testuser' } },
    })
    renderHeader()
    expect(screen.getByText('100')).toBeInTheDocument()
    expect(screen.getByText('Lv.1')).toBeInTheDocument()

    const levelBadge = screen.getByLabelText(/Level 1\. Click to view level progression\./i)
    fireEvent.click(levelBadge)
    expect(await screen.findByText('Cognitive Mastery Matrix')).toBeInTheDocument()
  })

  it('hides XP, level, and daily goal ring for unauthenticated guests', () => {
    renderHeader()
    expect(screen.queryByText('Lv.1')).not.toBeInTheDocument()
    expect(screen.queryByRole('img', { name: /daily goal/i })).not.toBeInTheDocument()
  })

  it('shows theme toggle button and daily goal ring for authenticated users', () => {
    setMockStore({
      auth: { isAuthenticated: true, user: { username: 'testuser' } },
    })
    renderHeader()
    const themeButton = screen.getByLabelText(/mode/i)
    expect(themeButton).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /daily goal/i })).toBeInTheDocument()
  })

  it('shows menu button and calls setSidebarOpen on click', () => {
    const setSidebarOpen = vi.fn()
    setMockStore({
      setSidebarOpen,
    })
    renderHeader()
    const menuButton = screen.getByLabelText('Open menu')
    expect(menuButton).toBeInTheDocument()
    fireEvent.click(menuButton)
    expect(setSidebarOpen).toHaveBeenCalledWith(true)
  })

  it('does not show user menu when unauthenticated', () => {
    renderHeader()
    expect(screen.queryByLabelText('User menu')).not.toBeInTheDocument()
  })

  it('does not show notification bell when unauthenticated', () => {
    renderHeader()
    expect(screen.queryByText('🔔')).not.toBeInTheDocument()
  })

  describe('when authenticated', () => {
    beforeEach(() => {
      setMockStore({
        theme: { mode: 'dark' },
        progress: { xp: 500, level: 12 },
        dailyGoal: { progress: 45, target: 100 },
        auth: { isAuthenticated: true, user: { username: 'TestUser' } },
      })
    })

    it('renders user menu when authenticated', () => {
      renderHeader()
      expect(screen.getByLabelText('User menu')).toBeInTheDocument()
    })

    it('shows notification bell when authenticated', () => {
      renderHeader()
      expect(screen.getByText('🔔')).toBeInTheDocument()
    })

    it('displays username in dropdown', () => {
      renderHeader()
      fireEvent.click(screen.getByLabelText('User menu'))
      expect(screen.getByText('TestUser')).toBeInTheDocument()
    })

    it('opens user menu dropdown on click', () => {
      renderHeader()
      fireEvent.click(screen.getByLabelText('User menu'))
      expect(screen.getByText('My Profile')).toBeInTheDocument()
      expect(screen.getByText('Bookmarks')).toBeInTheDocument()
      expect(screen.getByText('Settings')).toBeInTheDocument()
      expect(screen.getByText('Logout')).toBeInTheDocument()
    })

    it('calls logout on logout button click', () => {
      const logout = vi.fn()
      setMockStore({
        theme: { mode: 'dark' },
        progress: { xp: 500, level: 12 },
        dailyGoal: { progress: 45, target: 100 },
        auth: { isAuthenticated: true, user: { username: 'TestUser' } },
        logout,
      })
      renderHeader()
      fireEvent.click(screen.getByLabelText('User menu'))
      fireEvent.click(screen.getByText('Logout'))
      expect(logout).toHaveBeenCalledTimes(1)
    })
  })

  describe('Native Desktop Mode Window Controls', () => {
    it('renders native window controls and dispatches actions when in desktop container', () => {
      const minimize = vi.fn()
      const maximize = vi.fn()
      const close = vi.fn()
      ;(window as any).desktopAPI = {
        isElectron: true,
        minimize,
        maximize,
        close,
      }
      renderHeader()
      const minBtn = screen.getByLabelText('Minimize Window')
      const maxBtn = screen.getByLabelText('Maximize Window')
      const closeBtn = screen.getByLabelText('Close Window')
      expect(minBtn).toBeInTheDocument()
      expect(maxBtn).toBeInTheDocument()
      expect(closeBtn).toBeInTheDocument()
      fireEvent.click(minBtn)
      expect(minimize).toHaveBeenCalledTimes(1)
      fireEvent.click(maxBtn)
      expect(maximize).toHaveBeenCalledTimes(1)
      fireEvent.click(closeBtn)
      expect(close).toHaveBeenCalledTimes(1)
      delete (window as any).desktopAPI
    })
  })
  describe('Offline and Sync Status Badges', () => {
    it('renders offline badge when offlineSyncService notifies offline', () => {
      vi.spyOn(offlineSyncService, 'subscribe').mockImplementation(fn => {
        fn(false, 3)
        return () => {}
      })
      renderHeader()
      const offlineBadge = screen.getByTestId('header-offline-badge')
      expect(offlineBadge).toBeInTheDocument()
      expect(screen.getByText('Offline')).toBeInTheDocument()
      expect(screen.getByText('3')).toBeInTheDocument()
    })

    it('renders syncing badge when online with pending sync items and flushes queue on click', () => {
      const flushSpy = vi.spyOn(offlineSyncService, 'flushQueue').mockResolvedValue({ synced: 2, failed: 0 })
      vi.spyOn(offlineSyncService, 'subscribe').mockImplementation(fn => {
        fn(true, 2)
        return () => {}
      })
      renderHeader()
      const syncBadge = screen.getByTestId('header-syncing-badge')
      expect(syncBadge).toBeInTheDocument()
      expect(screen.getByText('Syncing')).toBeInTheDocument()
      expect(screen.getByText('2')).toBeInTheDocument()
      fireEvent.click(syncBadge)
      expect(flushSpy).toHaveBeenCalledTimes(1)
    })
  })
});
