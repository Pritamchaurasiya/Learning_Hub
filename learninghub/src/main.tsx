import { captureSocialReturn } from './services/socialSignIn'
import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ReactQueryDevtools } from '@tanstack/react-query-devtools'
import App from './App'
import { ErrorBoundary } from './components/ErrorBoundary'
import { HydrationGate } from './components/HydrationGate'
import { useStore } from './stores/useStore'
import { initMonitoring, setMonitoringUser } from './utils/monitoring'
import './index.css'
import './utils/appInstall'
import { MotionConfig } from 'framer-motion'
import { ensureStyles } from './utils/ensureStyles'

captureSocialReturn()

if (import.meta.env.PROD) void ensureStyles()

// Start Sentry first so errors during start-up are captured. No-op without VITE_SENTRY_DSN.
// Session Replay is added later, only after the user accepts cookies (see CookieConsent).
initMonitoring()

// Tag events with the opaque user id (never email/name) as the session changes.
const syncMonitoringUser = (state: ReturnType<typeof useStore.getState>) =>
  setMonitoringUser(state.auth.user?.id)
syncMonitoringUser(useStore.getState())
useStore.subscribe(syncMonitoringUser)

// Rehydrate Zustand persisted state
void (async () => {
  try {
    await useStore.persist.rehydrate()
  } catch (err) {
    console.error('[Hydration] Failed to rehydrate persisted state:', err)
  } finally {
    useStore.getState().setHydrated()
  }
})()

// Create React Query client with optimized defaults
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000, // 5 minutes
      gcTime: 30 * 60 * 1000, // 30 minutes
      retry: 2, // React Query layer retry
      retryDelay: attemptIndex => Math.min(1000 * 2 ** attemptIndex, 30000),
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
    },
    mutations: {
      retry: 1,
    },
  },
})

// ============================================
// ERROR HANDLING: Global error monitoring
// ============================================
// In production, Sentry's built-in global handlers (installed by initMonitoring) already report
// uncaught errors and unhandled rejections, so these listeners must NOT capture them again
// (that would send every error twice). They only keep the dev console informative.
const logErrorInDev = (error: Error, context: Record<string, unknown>) => {
  if (!import.meta.env.PROD) {
    console.error('[Error]', error.message, context)
  }
}

// Global error handler for uncaught Promise rejections
window.addEventListener('unhandledrejection', event => {
  const reason = event.reason
  // Ignore benign fetch/React Query AbortError cancellations (e.g., StrictMode remounts or navigation)
  if (
    reason &&
    typeof reason === 'object' &&
    'name' in reason &&
    (reason as { name?: string }).name === 'AbortError'
  ) {
    event.preventDefault()
    return
  }
  if (reason instanceof Error) {
    logErrorInDev(reason, { type: 'unhandledrejection' })
  }

  // Prevent default handling in production
  if (import.meta.env.PROD) {
    event.preventDefault()
  }
})

// Global error handler for uncaught errors
window.addEventListener('error', event => {
  if (event.error instanceof Error) {
    logErrorInDev(event.error, { type: 'error' })
  }
})

// ============================================
// REDUCED MOTION PREFERENCE
// ============================================
const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
if (prefersReducedMotion.matches) {
  document.documentElement.classList.add('reduce-motion')
}

// ============================================
// PERFORMANCE: Optimized event listeners
// ============================================
// Note: Global event listener for copy code buttons on markdown blocks
// has been moved to the React-idiomatic CodeCopyHandler component rendered in App.tsx.

import { CountryProvider } from './context/CountryContext'

// eslint-disable-next-line @typescript-eslint/no-non-null-assertion
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <HelmetProvider>
        <BrowserRouter>
          <ErrorBoundary>
            <CountryProvider>
              <HydrationGate>
                <MotionConfig reducedMotion="user">
                  <App />
                </MotionConfig>
              </HydrationGate>
            </CountryProvider>
          </ErrorBoundary>
        </BrowserRouter>
      </HelmetProvider>
      {import.meta.env.DEV && <ReactQueryDevtools initialIsOpen={false} />}
    </QueryClientProvider>
  </React.StrictMode>
)
