import { useCallback, useEffect, Suspense, lazy, ReactNode } from 'react'
import { Routes, Route, useLocation, Navigate, useNavigate, Outlet } from 'react-router-dom'
import { useStore } from './stores/useStore'
import { useShallow } from 'zustand/react/shallow'
import Layout from './components/Layout'
import { LoadingScreen } from './components/ui/LoadingScreen'
import { ErrorBoundary } from './components/ErrorBoundary'
import OnboardingWizard from './components/OnboardingWizard'
import { AdminRoute } from './components/AdminRoute'
import { ToastContainer } from './components/ui/Toast'
import { initializeGA4, trackPageView } from './services/analyticsGA4Service'
import { ScrollRestoration } from './components/ScrollRestoration'
import { LazyRoute } from './components/LazyRoute'
import { SectionErrorBoundary } from './components/SectionErrorBoundary'
import { useNotificationConnection } from './hooks/useNotificationConnection'
import ReloadPrompt from './components/ReloadPrompt'
import { CodeCopyHandler } from './components/CodeCopyHandler'
import { CountryConsentModal } from './components/country/CountryConsentModal'
import { CountrySelectorModal } from './components/country/CountrySelectorModal'
import { useQueryClient } from '@tanstack/react-query'
import desktopService from './services/desktopService'

// Critical entry pages — Home and Auth are eager for instant LCP.
import HomePage from './pages/HomePage'
import AuthPage from './pages/AuthPage'

// Neither analytics nor session replay runs on an unconfigured build.
const CookieConsent =
  import.meta.env.VITE_GA_MEASUREMENT_ID || import.meta.env.VITE_SENTRY_DSN
    ? lazy(() => import('./components/CookieConsent').then(m => ({ default: m.CookieConsent })))
    : null

// Lazy-loaded page components
const PracticePage = lazy(() => import('./pages/PracticePage'))
const ProfilePage = lazy(() => import('./pages/ProfilePage'))
const TestsAPage = lazy(() => import('./pages/TestsAPage'))

// Lazy-loaded page components
const AITutorContextWidget = lazy(() => import('./components/AITutorContextWidget'))
const DashboardPage = lazy(() => import('./pages/Dashboard'))
const MistakeReviewPage = lazy(() => import('./pages/MistakeReviewPage'))
const SearchPage = lazy(() => import('./pages/SearchPage'))
const BookmarksPage = lazy(() => import('./pages/BookmarksPage'))
const AchievementsPage = lazy(() => import('./pages/AchievementsPage'))
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'))
const ProblemsPage = lazy(() => import('./pages/ProblemsPage'))
const ProblemWorkspacePage = lazy(() => import('./pages/ProblemWorkspacePage'))
const TestsAHistoryPage = lazy(() => import('./pages/TestsAHistoryPage'))
const AdminPage = lazy(() => import('./pages/AdminPage'))
const AdminUsersPage = lazy(() => import('./pages/AdminUsersPage'))
const AdminAILabPage = lazy(() => import('./pages/AdminAILabPage'))
const AdminAnalyticsPage = lazy(() => import('./pages/AdminAnalyticsPage'))
const SettingsPage = lazy(() => import('./pages/SettingsPage'))
const ContestPage = lazy(() => import('./pages/ContestPage'))
const StudyShelf = lazy(() => import('./pages/StudyShelf'))
const LiveClassPage = lazy(() => import('./pages/LiveClassPage'))
const NotificationsPage = lazy(() => import('./pages/NotificationsPage'))
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage'))
const DownloadsPage = lazy(() => import('./pages/DownloadsPage'))
const LeaderboardPage = lazy(() => import('./pages/LeaderboardPage'))
const DiscussionsPage = lazy(() => import('./pages/DiscussionsPage'))
const TutorPage = lazy(() => import('./tutor/TutorPage'))
const AITutorPage = lazy(() => import('./pages/AITutorPage'))
const EbookReaderPage = lazy(() => import('./pages/EbookReaderPage'))
const RevisionPage = lazy(() => import('./pages/RevisionPage'))
const ArenaDuelPage = lazy(() => import('./pages/ArenaDuelPage'))
const InterviewSimulatorPage = lazy(() => import('./pages/InterviewSimulatorPage'))
const ResumePortfolioPage = lazy(() => import('./pages/ResumePortfolioPage'))
const CareerOrchestratorPage = lazy(() =>
  import('./pages/CareerOrchestratorPage').then(m => ({ default: m.CareerOrchestratorPage }))
)
const StudyPlannerPage = lazy(() => import('./pages/StudyPlannerPage'))
const MonitoringPage = lazy(() => import('./pages/MonitoringPage'))
const AdminABTestingPage = lazy(() => import('./pages/AdminABTestingPage'))
const AdminSecurityPage = lazy(() => import('./pages/AdminSecurityPage'))
const OfflinePage = lazy(() => import('./pages/OfflinePage'))
const PricingPage = lazy(() => import('./pages/PricingPage'))
const AccountLinkPage = lazy(() => import('./pages/AccountLinkPage'))
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage'))
const TermsPage = lazy(() => import('./pages/TermsPage'))
const PrivacyPage = lazy(() => import('./pages/PrivacyPage'))
const CourseDetailsPage = lazy(() => import('./pages/CourseDetailsPage'))
const LessonPlayerPage = lazy(() => import('./pages/LessonPlayerPage'))
const VerifyCertificatePage = lazy(() => import('./pages/VerifyCertificatePage'))
const VerifyScorecardPage = lazy(() => import('./pages/VerifyScorecardPage'))
const CartPage = lazy(() => import('./pages/CartPage'))
const MentorshipPage = lazy(() => import('./pages/MentorshipPage'))
const PeerReviewPage = lazy(() => import('./pages/PeerReviewPage'))
const StudyGroupsPage = lazy(() => import('./pages/StudyGroupsPage'))
const SupportPage = lazy(() => import('./pages/SupportPage'))
const NotesStudioPage = lazy(() => import('./pages/NotesStudioPage'))
const InstitutionHubPage = lazy(() =>
  import('./pages/InstitutionHubPage').then(m => ({ default: m.InstitutionHubPage }))
)
const FaqPage = lazy(() => import('./pages/FaqPage'))
const CoursesDirectoryPage = lazy(() => import('./pages/CoursesDirectoryPage'))
const BlogPage = lazy(() => import('./pages/BlogPage'))
const BlogPostPage = lazy(() => import('./pages/BlogPostPage'))

import { RouteProgressBar } from './components/ui/RouteProgressBar'
import { authDestination } from './utils/authDestination'
import { idlePrefetchRoutes } from './utils/routePrefetchRegistry'

function ProtectedLayout() {
  const { auth } = useStore(
    useShallow(s => ({
      auth: s.auth,
    }))
  )
  const location = useLocation()

  if (!auth.isHydrated) {
    return <LoadingScreen fullScreen={true} />
  }

  if (!auth.isAuthenticated) {
    return <Navigate to="/auth" state={{ from: location }} replace />
  }
  return (
    <Layout>
      <SectionErrorBoundary sectionName="Page Content">
        <Suspense fallback={<RouteProgressBar />}>
          <Outlet />
        </Suspense>
      </SectionErrorBoundary>
      {!/^\/(tests-a|review|revision|library|updates|ai-tutor|ebook|dashboard)/.test(
        location.pathname
      ) && (
        <Suspense fallback={null}>
          <AITutorContextWidget />
        </Suspense>
      )}
    </Layout>
  )
}

function PublicRoute({ children }: { children: ReactNode }) {
  const { auth } = useStore(
    useShallow(s => ({
      auth: s.auth,
    }))
  )
  const location = useLocation()
  // Hydration guard: zustand persist rehydrates async. Without this, an
  // authenticated user briefly sees the public landing (flash) before the
  // redirect to /dashboard fires. Mirror ProtectedLayout behavior.
  if (!auth.isHydrated) {
    return <LoadingScreen fullScreen={true} />
  }
  if (auth.isAuthenticated) {
    return (
      <Navigate
        to={location.pathname === '/auth' ? authDestination(location.state) : '/dashboard'}
        replace
      />
    )
  }
  return children
}

function App() {
  const queryClient = useQueryClient()
  const { auth, theme, fetchMe, logout, addToast } = useStore(
    useShallow(s => ({
      auth: s.auth,
      theme: s.theme,
      fetchMe: s.fetchMe,
      logout: s.logout,
      addToast: s.addToast,
    }))
  )
  const location = useLocation()
  const accountLink = ['/reset-password', '/verify-email'].includes(location.pathname)
  const accountPage = accountLink || ['/auth', '/forgot-password'].includes(location.pathname)
  const takingTest = useStore(s => s.test?.isActive) && /^\/tests-a(?:\/|$)/.test(location.pathname)
  const navigate = useNavigate()

  // Activate real-time WebSocket notifications when authenticated
  useNotificationConnection()

  // Guest hydration can overlap the public catalog request. Clearing that active
  // query would cancel it and leave the directory waiting indefinitely.
  const clearPrivateData = useCallback(() => {
    queryClient.removeQueries({ predicate: query => query.queryKey[0] !== 'public-study-catalog' })
    queryClient.getMutationCache().clear()
  }, [queryClient])

  useEffect(() => {
    if (!auth.isAuthenticated && auth.isHydrated) {
      clearPrivateData()
    }
  }, [auth.isAuthenticated, auth.isHydrated, clearPrivateData])

  // Listen for session-expired events from api.ts
  useEffect(() => {
    const handleSessionExpired = () => {
      // Discard private queries before changing accounts.
      clearPrivateData()
      void logout(true)
      const publicPaths = [
        '/',
        '/courses',
        '/faq',
        '/blog',
        '/pricing',
        '/offline',
        '/practice',
        '/terms',
        '/privacy',
        '/auth',
        '/forgot-password',
        '/verify-email',
        '/reset-password',
      ]
      const isPublicPath =
        publicPaths.includes(location.pathname) ||
        /^\/ai-tutor\/?$/.test(location.pathname) ||
        location.pathname.startsWith('/auth') ||
        location.pathname.startsWith('/courses/') ||
        location.pathname.startsWith('/blog/') ||
        location.pathname.startsWith('/verify-certificate') ||
        location.pathname.startsWith('/verify-scorecard')
      if (!isPublicPath) {
        addToast({ message: 'Session expired. Please log in again.', type: 'warning' })
        void navigate('/auth', { replace: true, state: { from: location } })
      }
    }
    window.addEventListener('auth:session-expired', handleSessionExpired)
    return () => {
      window.removeEventListener('auth:session-expired', handleSessionExpired)
    }
  }, [logout, addToast, navigate, clearPrivateData, location])

  // Listen for native desktop menu navigation events (CmdOrCtrl+1..6)
  useEffect(() => {
    const unsubscribe = desktopService.onNavigate((route: string) => {
      if (route && typeof route === 'string') {
        void navigate(route)
      }
    })
    return () => {
      if (typeof unsubscribe === 'function') {
        unsubscribe()
      }
    }
  }, [navigate])

  useEffect(() => {
    if (auth.isAuthenticated && !auth.user) {
      fetchMe().catch(() => {
        // fetchMe already handles errors internally — this catch prevents
        // unhandled promise rejections from the re-throw in authSlice
      })
    }
  }, [auth.isAuthenticated, auth.user, fetchMe])

  const inAssessment = /^\/(?:tests-a(?:-history)?|revision)(?:\/|$)/.test(location.pathname)
  // Warm study chunks only from study surfaces. Personal data is requested
  // by the active page, never by a background timer in an unrelated session.
  const inStudy = /^\/(dashboard|library|updates)(?:\/|$)/.test(location.pathname)
  useEffect(() => {
    if (auth.isAuthenticated && auth.isHydrated && inStudy) {
      idlePrefetchRoutes(['/dashboard', '/library', '/tests-a', '/updates'])
    }
  }, [auth.isAuthenticated, auth.isHydrated, inStudy])

  // Initialize Google Analytics 4 on app load
  useEffect(() => {
    try {
      const consent = localStorage.getItem('cookieConsent')
      if (consent === 'accepted') {
        if (!accountLink) initializeGA4()
      }
    } catch {
      if (import.meta.env.DEV) {
        console.warn('[App] GA4 initialization skipped')
      }
    }
  }, [accountLink])

  // Track page views on route changes
  useEffect(() => {
    try {
      const consent = localStorage.getItem('cookieConsent')
      if (consent === 'accepted') {
        if (!accountLink) trackPageView(location.pathname + location.search)
      }
    } catch {
      // silently ignore GA4 errors
    }
  }, [location.pathname, location.search, accountLink])

  useEffect(() => {
    if (theme.mode === 'dark') {
      document.documentElement.classList.add('dark')
    } else if (theme.mode === 'light') {
      document.documentElement.classList.remove('dark')
    } else {
      const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
      document.documentElement.classList.toggle('dark', mediaQuery.matches)

      const handler = (e: MediaQueryListEvent) => {
        document.documentElement.classList.toggle('dark', e.matches)
      }
      mediaQuery.addEventListener('change', handler)
      return () => mediaQuery.removeEventListener('change', handler)
    }
  }, [theme.mode])

  return (
    <ErrorBoundary onGoHome={() => navigate('/')}>
      <div className="min-h-screen bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-white transition-colors duration-200">
        <ScrollRestoration />
        <Suspense fallback={<LoadingScreen fullScreen={true} />}>
          <Routes>
            <Route path="/offline-tutor" element={<Navigate to="/ai-tutor?local=1" replace />} />
            <Route path="/ai-tutor" element={<TutorPage key={auth.user?.id ?? 'guest'} />} />
            <Route
              path="/auth"
              element={
                <PublicRoute>
                  <AuthPage />
                </PublicRoute>
              }
            />
            <Route path="/reset-password" element={<AccountLinkPage key="reset" />} />
            <Route path="/verify-email" element={<AccountLinkPage key="verify" />} />
            <Route
              path="/forgot-password"
              element={
                <PublicRoute>
                  <LazyRoute sectionName="Forgot Password">
                    {import.meta.env.VITE_EMAIL_RECOVERY === 'true' ? (
                      <ForgotPasswordPage />
                    ) : (
                      <AccountLinkPage key="manual" />
                    )}
                  </LazyRoute>
                </PublicRoute>
              }
            />
            <Route
              path="/"
              element={
                <PublicRoute>
                  <HomePage />
                </PublicRoute>
              }
            />
            <Route
              path="/courses"
              element={
                <LazyRoute sectionName="Courses Directory">
                  <CoursesDirectoryPage />
                </LazyRoute>
              }
            />
            <Route
              path="/courses/:slug"
              element={
                <LazyRoute sectionName="Course Guide">
                  <CoursesDirectoryPage />
                </LazyRoute>
              }
            />
            <Route
              path="/faq"
              element={
                <LazyRoute sectionName="Student FAQ">
                  <FaqPage />
                </LazyRoute>
              }
            />
            <Route
              path="/blog"
              element={
                <LazyRoute sectionName="Study Guides & Blog">
                  <BlogPage />
                </LazyRoute>
              }
            />
            <Route
              path="/blog/:slug"
              element={
                <LazyRoute sectionName="Article">
                  <BlogPostPage />
                </LazyRoute>
              }
            />
            <Route
              path="/practice"
              element={
                <LazyRoute sectionName="Guest practice">
                  <PracticePage />
                </LazyRoute>
              }
            />
            <Route
              path="/pricing"
              element={
                <LazyRoute sectionName="Pricing">
                  <PricingPage />
                </LazyRoute>
              }
            />
            <Route
              path="/offline"
              element={
                <LazyRoute sectionName="Offline">
                  <OfflinePage />
                </LazyRoute>
              }
            />
            <Route
              path="/terms"
              element={
                <LazyRoute sectionName="Terms of Service">
                  <TermsPage />
                </LazyRoute>
              }
            />
            <Route
              path="/privacy"
              element={
                <LazyRoute sectionName="Privacy Policy">
                  <PrivacyPage />
                </LazyRoute>
              }
            />
            <Route
              path="/verify-certificate"
              element={
                <LazyRoute sectionName="Verify Certificate">
                  <VerifyCertificatePage />
                </LazyRoute>
              }
            />
            <Route
              path="/verify-certificate/:code"
              element={
                <LazyRoute sectionName="Verify Certificate">
                  <VerifyCertificatePage />
                </LazyRoute>
              }
            />
            <Route
              path="/verify-scorecard"
              element={
                <LazyRoute sectionName="Verify Scorecard">
                  <VerifyScorecardPage />
                </LazyRoute>
              }
            />
            <Route
              path="/verify-scorecard/:code"
              element={
                <LazyRoute sectionName="Verify Scorecard">
                  <VerifyScorecardPage />
                </LazyRoute>
              }
            />

            <Route element={<ProtectedLayout />}>
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/review" element={<MistakeReviewPage />} />
              <Route
                path="/payment-success"
                element={<Navigate to="/dashboard" replace state={{ paymentSuccess: true }} />}
              />
              <Route
                path="/profile"
                element={
                  <LazyRoute sectionName="Profile">
                    <ProfilePage />
                  </LazyRoute>
                }
              />
              <Route
                path="/search"
                element={
                  <LazyRoute sectionName="Search">
                    <SearchPage />
                  </LazyRoute>
                }
              />
              <Route
                path="/bookmarks"
                element={
                  <LazyRoute sectionName="Bookmarks">
                    <BookmarksPage />
                  </LazyRoute>
                }
              />
              <Route
                path="/updates"
                element={
                  <LazyRoute sectionName="Student Updates">
                    <StudyShelf updates />
                  </LazyRoute>
                }
              />
              <Route
                path="/updates/:id"
                element={
                  <LazyRoute sectionName="Notice Details">
                    <StudyShelf updates />
                  </LazyRoute>
                }
              />
              <Route
                path="/achievements"
                element={
                  <LazyRoute sectionName="Achievements">
                    <AchievementsPage />
                  </LazyRoute>
                }
              />
              <Route
                path="/problems"
                element={
                  <LazyRoute sectionName="Problems">
                    <ProblemsPage />
                  </LazyRoute>
                }
              />
              <Route
                path="/arena"
                element={
                  <LazyRoute sectionName="1v1 Arena Duel">
                    <ArenaDuelPage />
                  </LazyRoute>
                }
              />
              <Route path="/duel" element={<Navigate to="/arena" replace />} />
              <Route
                path="/duel/:matchId"
                element={
                  <LazyRoute sectionName="1v1 Arena Duel">
                    <ArenaDuelPage />
                  </LazyRoute>
                }
              />
              <Route
                path="/interview"
                element={
                  <LazyRoute sectionName="AI Technical Interview Simulator">
                    <InterviewSimulatorPage />
                  </LazyRoute>
                }
              />
              <Route
                path="/interview/:sessionId"
                element={
                  <LazyRoute sectionName="AI Technical Interview Simulator">
                    <InterviewSimulatorPage />
                  </LazyRoute>
                }
              />
              <Route
                path="/resume"
                element={
                  <LazyRoute sectionName="Verifiable AI Resume & Portfolio">
                    <ResumePortfolioPage />
                  </LazyRoute>
                }
              />
              <Route
                path="/portfolio"
                element={
                  <LazyRoute sectionName="Verifiable AI Resume & Portfolio">
                    <ResumePortfolioPage />
                  </LazyRoute>
                }
              />
              <Route
                path="/career"
                element={
                  <LazyRoute sectionName="Autonomous Career & Recruiter Simulation Grid">
                    <CareerOrchestratorPage />
                  </LazyRoute>
                }
              />
              <Route path="/career-match" element={<Navigate to="/career" replace />} />
              <Route path="/jobs" element={<Navigate to="/career" replace />} />
              <Route path="/recruiter-sim" element={<Navigate to="/career" replace />} />
              {/* Legacy Engineering Labs Routes redirected to dashboard */}
              <Route path="/edge-ai" element={<Navigate to="/dashboard" replace />} />
              <Route path="/canvas" element={<Navigate to="/dashboard" replace />} />
              <Route path="/canvas-studio" element={<Navigate to="/dashboard" replace />} />
              <Route path="/multimodal" element={<Navigate to="/dashboard" replace />} />
              <Route path="/multimodal-studio" element={<Navigate to="/dashboard" replace />} />
              <Route path="/neuro-study" element={<Navigate to="/dashboard" replace />} />
              <Route path="/flow" element={<Navigate to="/dashboard" replace />} />
              <Route path="/biofeedback" element={<Navigate to="/dashboard" replace />} />
              <Route path="/time-travel" element={<Navigate to="/dashboard" replace />} />
              <Route path="/debugger" element={<Navigate to="/dashboard" replace />} />
              <Route path="/complexity" element={<Navigate to="/dashboard" replace />} />
              <Route path="/profiler" element={<Navigate to="/dashboard" replace />} />
              <Route path="/big-o" element={<Navigate to="/dashboard" replace />} />
              <Route path="/system-design" element={<Navigate to="/dashboard" replace />} />
              <Route path="/architecture" element={<Navigate to="/dashboard" replace />} />
              <Route path="/chaos" element={<Navigate to="/dashboard" replace />} />
              <Route path="/chaos-sandbox" element={<Navigate to="/dashboard" replace />} />
              <Route path="/cluster-chaos" element={<Navigate to="/dashboard" replace />} />
              <Route path="/resilience" element={<Navigate to="/dashboard" replace />} />
              <Route path="/zkp" element={<Navigate to="/dashboard" replace />} />
              <Route path="/zk-attestation" element={<Navigate to="/dashboard" replace />} />
              <Route path="/soulbound" element={<Navigate to="/dashboard" replace />} />
              <Route path="/self-healing" element={<Navigate to="/dashboard" replace />} />
              <Route path="/refactor" element={<Navigate to="/dashboard" replace />} />
              <Route path="/security-audit" element={<Navigate to="/dashboard" replace />} />
              <Route path="/whiteboard" element={<Navigate to="/dashboard" replace />} />
              <Route path="/collab-canvas" element={<Navigate to="/dashboard" replace />} />
              <Route path="/debate" element={<Navigate to="/dashboard" replace />} />
              <Route path="/council" element={<Navigate to="/dashboard" replace />} />
              <Route path="/rfc-arena" element={<Navigate to="/dashboard" replace />} />
              <Route path="/swe-studio" element={<Navigate to="/dashboard" replace />} />
              <Route path="/swe-bench" element={<Navigate to="/dashboard" replace />} />
              <Route path="/autonomous-swe" element={<Navigate to="/dashboard" replace />} />
              <Route path="/canary" element={<Navigate to="/dashboard" replace />} />
              <Route path="/deployments" element={<Navigate to="/dashboard" replace />} />
              <Route path="/canary-console" element={<Navigate to="/dashboard" replace />} />
              <Route path="/visualizer" element={<Navigate to="/problems" replace />} />
              <Route path="/algorithms" element={<Navigate to="/problems" replace />} />
              <Route
                path="/problem/:slug"
                element={
                  <LazyRoute sectionName="Problem Workspace">
                    <ProblemWorkspacePage />
                  </LazyRoute>
                }
              />
              <Route path="/certificates" element={<Navigate to="/achievements" replace />} />
              <Route path="/course" element={<Navigate to="/library" replace />} />
              <Route
                path="/course/:courseId"
                element={
                  <LazyRoute sectionName="Course Details">
                    <CourseDetailsPage />
                  </LazyRoute>
                }
              />
              <Route
                path="/lesson-player/:courseId/:lessonId?"
                element={
                  <LazyRoute sectionName="Lesson Player">
                    <LessonPlayerPage />
                  </LazyRoute>
                }
              />
              <Route path="/courses" element={<Navigate to="/library?view=Courses" replace />} />
              <Route path="/ebooks" element={<Navigate to="/library?tab=ebooks" replace />} />
              <Route path="/learning-path" element={<Navigate to="/study-planner" replace />} />
              <Route path="/planner" element={<Navigate to="/study-planner" replace />} />
              <Route path="/tests" element={<Navigate to="/tests-a" replace />} />
              <Route path="/tests/a" element={<Navigate to="/tests-a" replace />} />
              <Route path="/quiz" element={<Navigate to="/tests-a" replace />} />
              <Route path="/quiz/:quizId" element={<Navigate to="/tests-a" replace />} />
              <Route path="/quiz-history" element={<Navigate to="/tests-a-history" replace />} />
              <Route
                path="/live-class/:id"
                element={
                  <LazyRoute sectionName="Live Class">
                    <LiveClassPage />
                  </LazyRoute>
                }
              />
              <Route
                path="/tests-a"
                element={
                  <LazyRoute sectionName="Tests A+">
                    <TestsAPage />
                  </LazyRoute>
                }
              />
              <Route
                path="/tests-a/catalog"
                element={
                  <LazyRoute sectionName="Test Catalog">
                    <TestsAPage />
                  </LazyRoute>
                }
              />
              <Route
                path="/tests-a/:testId"
                element={
                  <LazyRoute sectionName="Adaptive Tests">
                    <TestsAPage />
                  </LazyRoute>
                }
              />
              <Route path="/tests-a-plus" element={<Navigate to="/tests-a" replace />} />
              <Route path="/tests-a/simulator" element={<Navigate to="/tests-a" replace />} />
              <Route path="/tests-a/studio" element={<Navigate to="/tests-a" replace />} />
              <Route
                path="/tests-a-history"
                element={
                  <LazyRoute sectionName="Test History">
                    <TestsAHistoryPage />
                  </LazyRoute>
                }
              />
              <Route
                path="/revision"
                element={
                  <LazyRoute sectionName="Spaced Revision">
                    <RevisionPage />
                  </LazyRoute>
                }
              />
              <Route path="/srs" element={<Navigate to="/revision" replace />} />
              <Route path="/flashcards" element={<Navigate to="/revision" replace />} />

              <Route
                path="/settings"
                element={
                  <LazyRoute sectionName="Settings">
                    <SettingsPage />
                  </LazyRoute>
                }
              />
              <Route path="/algorithm-visualizer" element={<Navigate to="/problems" replace />} />
              <Route path="/contests" element={<Navigate to="/contest" replace />} />
              <Route
                path="/contest"
                element={
                  <LazyRoute sectionName="Contest">
                    <ContestPage />
                  </LazyRoute>
                }
              />
              <Route
                path="/library"
                element={
                  <LazyRoute sectionName="Library">
                    <StudyShelf />
                  </LazyRoute>
                }
              />
              <Route
                path="/ebook/:id"
                element={
                  <LazyRoute sectionName="Ebook Reader">
                    <EbookReaderPage />
                  </LazyRoute>
                }
              />
              <Route
                path="/ebook/:id/:chapterId"
                element={
                  <LazyRoute sectionName="Ebook Reader">
                    <EbookReaderPage />
                  </LazyRoute>
                }
              />
              <Route
                path="/ebooks/:id"
                element={
                  <LazyRoute sectionName="Ebook Reader">
                    <EbookReaderPage />
                  </LazyRoute>
                }
              />
              <Route
                path="/ebooks/:id/:chapterId"
                element={
                  <LazyRoute sectionName="Ebook Reader">
                    <EbookReaderPage />
                  </LazyRoute>
                }
              />
              <Route
                path="/live-class"
                element={
                  <LazyRoute sectionName="Live Classes">
                    <LiveClassPage />
                  </LazyRoute>
                }
              />
              <Route
                path="/notifications"
                element={
                  <LazyRoute sectionName="Notifications">
                    <NotificationsPage />
                  </LazyRoute>
                }
              />
              <Route
                path="/analytics"
                element={
                  <LazyRoute sectionName="Analytics">
                    <AnalyticsPage />
                  </LazyRoute>
                }
              />
              <Route
                path="/downloads"
                element={
                  <LazyRoute sectionName="Downloads">
                    <DownloadsPage />
                  </LazyRoute>
                }
              />
              <Route
                path="/leaderboard"
                element={
                  <LazyRoute sectionName="Leaderboard">
                    <LeaderboardPage />
                  </LazyRoute>
                }
              />
              <Route
                path="/discussions"
                element={
                  <LazyRoute sectionName="Discussions">
                    <DiscussionsPage />
                  </LazyRoute>
                }
              />
              <Route
                path="/ai-tutor/chats"
                element={
                  <LazyRoute sectionName="AI Tutor">
                    <AITutorPage />
                  </LazyRoute>
                }
              />
              <Route
                path="/study-planner"
                element={
                  <LazyRoute sectionName="Study Planner">
                    <StudyPlannerPage />
                  </LazyRoute>
                }
              />
              <Route
                path="/cart"
                element={
                  <LazyRoute sectionName="Shopping Cart">
                    <CartPage />
                  </LazyRoute>
                }
              />
              <Route
                path="/mentorship"
                element={
                  <LazyRoute sectionName="1-on-1 Mentorship">
                    <MentorshipPage />
                  </LazyRoute>
                }
              />
              <Route path="/mentors" element={<Navigate to="/mentorship" replace />} />
              <Route
                path="/peer-review"
                element={
                  <LazyRoute sectionName="Peer Review">
                    <PeerReviewPage />
                  </LazyRoute>
                }
              />
              <Route
                path="/study-groups"
                element={
                  <LazyRoute sectionName="Study Groups">
                    <StudyGroupsPage />
                  </LazyRoute>
                }
              />
              <Route
                path="/notes"
                element={
                  <LazyRoute sectionName="Notes Studio">
                    <NotesStudioPage />
                  </LazyRoute>
                }
              />
              <Route
                path="/institutions"
                element={
                  <LazyRoute sectionName="Enterprise Institution Portal">
                    <InstitutionHubPage />
                  </LazyRoute>
                }
              />
              <Route path="/institution-hub" element={<Navigate to="/institutions" replace />} />
              <Route path="/lti" element={<Navigate to="/institutions" replace />} />
              <Route
                path="/support"
                element={
                  <LazyRoute sectionName="Help and Support Desk">
                    <SupportPage />
                  </LazyRoute>
                }
              />
              <Route path="/help" element={<Navigate to="/support" replace />} />
            </Route>

            <Route
              path="/admin"
              element={
                <AdminRoute>
                  <Layout />
                </AdminRoute>
              }
            >
              <Route
                index
                element={
                  <LazyRoute sectionName="Admin Dashboard">
                    <AdminPage />
                  </LazyRoute>
                }
              />
              <Route
                path="users"
                element={
                  <LazyRoute sectionName="Admin Users">
                    <AdminUsersPage />
                  </LazyRoute>
                }
              />

              <Route
                path="ai-lab"
                element={
                  <LazyRoute sectionName="AI Lab">
                    <AdminAILabPage />
                  </LazyRoute>
                }
              />
              <Route
                path="analytics"
                element={
                  <LazyRoute sectionName="Admin Analytics">
                    <AdminAnalyticsPage />
                  </LazyRoute>
                }
              />
              <Route
                path="ab-testing"
                element={
                  <LazyRoute sectionName="A/B Testing">
                    <AdminABTestingPage />
                  </LazyRoute>
                }
              />
              <Route
                path="security"
                element={
                  <LazyRoute sectionName="Admin Security">
                    <AdminSecurityPage />
                  </LazyRoute>
                }
              />
            </Route>
            <Route
              path="/monitoring"
              element={
                <AdminRoute>
                  <Layout />
                </AdminRoute>
              }
            >
              <Route
                index
                element={
                  <LazyRoute sectionName="System Monitoring">
                    <MonitoringPage />
                  </LazyRoute>
                }
              />
            </Route>

            <Route
              path="*"
              element={
                <Layout>
                  <LazyRoute sectionName="Not Found">
                    <NotFoundPage />
                  </LazyRoute>
                </Layout>
              }
            />
          </Routes>
        </Suspense>
        {!takingTest && !accountPage && <OnboardingWizard />}
        <ToastContainer />
        {CookieConsent && !accountPage && !takingTest && (
          <Suspense fallback={null}>
            <CookieConsent />
          </Suspense>
        )}
        <ReloadPrompt />
        <CodeCopyHandler />
        {!inAssessment && !accountPage && !/^\/ai-tutor\/?$/.test(location.pathname) && (
          <CountryConsentModal />
        )}
        {!takingTest && !accountPage && <CountrySelectorModal />}
      </div>
    </ErrorBoundary>
  )
}

export default App
