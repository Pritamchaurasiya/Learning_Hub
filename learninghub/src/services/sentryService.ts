type SentryModule = typeof import('@sentry/react')

let initialization: Promise<SentryModule | null> | null = null

function hasAnalyticsConsent(): boolean {
  try {
    return localStorage.getItem('cookieConsent') === 'accepted'
  } catch {
    return false
  }
}

/** Load Sentry only after the visitor has accepted analytics cookies. */
export function initializeSentry(): Promise<SentryModule | null> {
  if (!import.meta.env.PROD || !import.meta.env.VITE_SENTRY_DSN || !hasAnalyticsConsent()) {
    return Promise.resolve(null)
  }

  if (!initialization) {
    initialization = import('@sentry/react')
      .then(Sentry => {
        Sentry.init({
          dsn: import.meta.env.VITE_SENTRY_DSN,
          environment: import.meta.env.VITE_SENTRY_ENVIRONMENT,
          integrations: [Sentry.browserTracingIntegration(), Sentry.replayIntegration()],
          tracesSampleRate: 0.1,
          replaysSessionSampleRate: 0.1,
          replaysOnErrorSampleRate: 1.0,
        })
        return Sentry
      })
      .catch(() => {
        initialization = null
        return null
      })
  }

  return initialization
}

export function captureException(error: Error, context?: Record<string, unknown>): void {
  void initializeSentry().then(Sentry => {
    if (!Sentry) return

    const errorId = context?.errorId
    Sentry.captureException(error, {
      extra: context,
      ...(errorId === undefined ? {} : { tags: { errorId: String(errorId) } }),
    })
  })
}
