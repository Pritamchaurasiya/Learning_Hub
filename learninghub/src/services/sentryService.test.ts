import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const sentryMock = vi.hoisted(() => ({
  imported: vi.fn(),
  init: vi.fn(),
  browserTracingIntegration: vi.fn(() => 'browser-tracing'),
  replayIntegration: vi.fn(() => 'replay'),
  captureException: vi.fn(),
}))

vi.mock('@sentry/react', () => {
  sentryMock.imported()
  return {
    init: sentryMock.init,
    browserTracingIntegration: sentryMock.browserTracingIntegration,
    replayIntegration: sentryMock.replayIntegration,
    captureException: sentryMock.captureException,
  }
})

describe('Sentry consent and loading', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv('PROD', true)
    vi.stubEnv('VITE_SENTRY_DSN', 'https://public@example.ingest.sentry.io/1')
    vi.stubEnv('VITE_SENTRY_ENVIRONMENT', 'production')
    localStorage.clear()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('does not load or initialize Sentry until analytics consent is accepted', async () => {
    const { captureException, initializeSentry } = await import('./sentryService')

    await initializeSentry()
    captureException(new Error('private page error'))
    await Promise.resolve()

    expect(sentryMock.imported).not.toHaveBeenCalled()
    expect(sentryMock.init).not.toHaveBeenCalled()
    expect(sentryMock.captureException).not.toHaveBeenCalled()
  })

  it('initializes once and captures errors after consent', async () => {
    localStorage.setItem('cookieConsent', 'accepted')
    const { captureException, initializeSentry } = await import('./sentryService')

    await Promise.all([initializeSentry(), initializeSentry()])
    const error = new Error('visible application error')
    captureException(error, { errorId: 'test-123', page: '/dashboard' })
    await Promise.resolve()

    expect(sentryMock.imported).toHaveBeenCalledTimes(1)
    expect(sentryMock.init).toHaveBeenCalledTimes(1)
    expect(sentryMock.init).toHaveBeenCalledWith(
      expect.objectContaining({ dsn: 'https://public@example.ingest.sentry.io/1' })
    )
    expect(sentryMock.captureException).toHaveBeenCalledWith(
      error,
      expect.objectContaining({
        extra: { errorId: 'test-123', page: '/dashboard' },
        tags: { errorId: 'test-123' },
      })
    )
  })
})
