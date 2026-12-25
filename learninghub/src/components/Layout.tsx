import { Link, Outlet, useLocation } from 'react-router-dom'
import Header from './Header'
import Breadcrumb from './Breadcrumb'
import Sidebar from './Sidebar'
import MobileNav from './MobileNav'
import { NetworkStatus } from './NetworkStatus'
import ScrollToTop from './ui/ScrollToTop'
import { RouteProgressBar } from './ui/RouteProgressBar'
import { useStore } from '../stores/useStore'
import { ErrorBoundary } from './ErrorBoundary'
import { SectionErrorBoundary } from './SectionErrorBoundary'
import { AnnouncerRegions } from './a11y/LiveAnnouncer'
import { Suspense, ReactNode, lazy } from 'react'
import { motion } from 'framer-motion'

const CommandPalette = lazy(() =>
  import('./CommandPalette').then(m => ({ default: m.CommandPalette }))
)

interface LayoutProps {
  children?: ReactNode
}

export default function Layout({ children }: LayoutProps) {
  const lowPerformanceMode = useStore(s => s.settings?.lowPerformanceMode)
  const isLowPerformance = lowPerformanceMode ?? false
  const location = useLocation()
  const reading = /^\/ebooks?\//.test(location.pathname)
  const isHistory = location.pathname === '/tests-a-history'
  const testsRoute = isHistory || /^\/tests-a(?:\/|$)/.test(location.pathname)
  const takingTest = useStore(s => s.test?.isActive) && /^\/tests-a(?:\/|$)/.test(location.pathname)

  return (
    <div className="flex h-[100dvh] overflow-hidden bg-gray-50/50 dark:bg-slate-950 relative selection:bg-primary-500/30 selection:text-primary-900 dark:selection:text-primary-100">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:z-[200] focus:top-4 focus:left-4 focus:px-6 focus:py-3 focus:bg-primary-600 focus:text-white focus:rounded-2xl focus:font-bold focus:shadow-2xl focus:shadow-primary-500/50 transition-all"
      >
        Skip to main content
      </a>

      {!takingTest && !reading && !testsRoute && !isLowPerformance && (
        <div className="fixed inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
          {/* Aurora gradient underlayer */}
          <div className="absolute inset-0 bg-aurora opacity-50" />
          {/* Ambient orbs */}
          <div className="hidden motion-safe:lg:block absolute top-1/4 -left-20 w-[400px] h-[400px] bg-primary-500/[0.06] rounded-full blur-[140px] animate-breathe" />
          <div
            className="hidden motion-safe:lg:block absolute bottom-1/4 -right-20 w-[400px] h-[400px] bg-purple-500/[0.06] rounded-full blur-[140px] animate-breathe"
            style={{ animationDelay: '2s' }}
          />
          <div
            className="hidden motion-safe:lg:block absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-cyan-500/[0.03] rounded-full blur-[160px] animate-breathe"
            style={{ animationDelay: '4s' }}
          />
        </div>
      )}

      {!takingTest && !reading && (
        <SectionErrorBoundary sectionName="Sidebar">
          <Sidebar />
        </SectionErrorBoundary>
      )}

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden relative">
        {testsRoute && !takingTest && (
          <nav
            aria-label="Test navigation"
            className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200/70 dark:border-slate-700 px-4 sm:px-6 py-1 text-sm font-semibold text-indigo-700 dark:text-indigo-300"
          >
            <Link to="/dashboard" className="py-3">
              ← Dashboard
            </Link>
            <Link to={isHistory ? '/tests-a' : '/practice'} className="py-3">
              {isHistory ? 'Tests A+' : 'Free practice'}
            </Link>
          </nav>
        )}
        {!testsRoute && !reading && (
          <SectionErrorBoundary sectionName="Header">
            <Header />
          </SectionErrorBoundary>
        )}
        {!testsRoute && !reading && <Breadcrumb />}

        <main
          id="main-content"
          className={
            takingTest || reading
              ? 'flex-1 overflow-y-auto relative'
              : testsRoute
                ? 'flex-1 overflow-y-auto relative custom-scrollbar'
                : 'flex-1 overflow-y-auto px-4 sm:px-6 md:px-8 lg:px-10 py-5 sm:py-6 md:py-8 lg:py-10 custom-scrollbar relative transition-all duration-300 ease-in-out'
          }
          role="main"
          tabIndex={-1}
        >
          <div
            className={
              takingTest || reading
                ? 'w-full'
                : 'max-w-7xl 2xl:max-w-screen-2xl mx-auto w-full pb-[88px] lg:pb-9 transition-all duration-300'
            }
          >
            <ErrorBoundary>
              <Suspense fallback={<RouteProgressBar />}>
                {children}
                {!children &&
                  (!isLowPerformance ? (
                    <motion.div
                      key={location.pathname}
                      initial={{ opacity: 0.9 }}
                      animate={{ opacity: 1 }}
                      transition={{ duration: 0.05, ease: 'easeOut' }}
                      className="gpu-accelerated zero-cls-wrapper"
                    >
                      <Outlet />
                    </motion.div>
                  ) : (
                    <Outlet />
                  ))}
              </Suspense>
            </ErrorBoundary>
          </div>
        </main>
      </div>

      <NetworkStatus />
      {!takingTest && !reading && <MobileNav />}
      {!reading && !testsRoute && <ScrollToTop />}
      <AnnouncerRegions />
      <Suspense fallback={null}>
        <CommandPalette />
      </Suspense>
    </div>
  )
}
