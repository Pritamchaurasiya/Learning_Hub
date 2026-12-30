/**
 * Sentry bootstrap: event scrubbing, trace sampling and init options.
 */
jest.unmock('../../src/utils/sentry')
jest.mock('@sentry/profiling-node', () => ({
  nodeProfilingIntegration: jest.fn(() => ({ name: 'ProfilingIntegration' })),
}))

const mockInit = jest.fn()
const mockCaptureException = jest.fn()
const mockSetUser = jest.fn()
const mockSetTags = jest.fn()
const mockSetExtras = jest.fn()
const mockFlush = jest.fn().mockResolvedValue(true)

jest.mock('@sentry/node', () => ({
  init: (...args: unknown[]) => mockInit(...args),
  captureException: (...args: unknown[]) => mockCaptureException(...args),
  flush: (...args: unknown[]) => mockFlush(...args),
  withScope: (cb: (scope: unknown) => void) =>
    cb({ setUser: mockSetUser, setTags: mockSetTags, setExtras: mockSetExtras }),
}))

type SentryModule = typeof import('../../src/utils/sentry')

function loadFresh(env: Record<string, string | undefined> = {}): SentryModule {
  const keys = [
    'SENTRY_DSN',
    'SENTRY_ENVIRONMENT',
    'SENTRY_RELEASE',
    'RENDER_GIT_COMMIT',
    'SENTRY_TRACES_SAMPLE_RATE',
    'NODE_ENV',
  ]
  for (const key of keys) delete process.env[key]
  for (const [key, value] of Object.entries(env)) {
    if (value !== undefined) process.env[key] = value
  }
  let mod!: SentryModule
  jest.isolateModules(() => {
    mod = require('../../src/utils/sentry') as SentryModule
  })
  return mod
}

describe('scrubSentryEvent', () => {
  const { scrubSentryEvent } = loadFresh()

  it('removes credential headers regardless of case and keeps harmless ones', () => {
    const event = scrubSentryEvent({
      request: {
        headers: {
          Authorization: 'Bearer abc',
          Cookie: 'sid=1',
          'X-CSRF-Token': 'csrf',
          'x-session-id': 'sess',
          'user-agent': 'jest',
        },
        cookies: { sid: '1' },
      },
    })
    expect(event.request?.headers).toEqual({ 'user-agent': 'jest' })
    expect(event.request?.cookies).toBeUndefined()
  })

  it('filters sensitive query parameters in the url and query string', () => {
    const event = scrubSentryEvent({
      request: {
        url: 'https://api.test/verify?code=123456&page=2&token=abc',
        query_string: 'code=123456&page=2&token=abc',
      },
    })
    expect(event.request?.url).toBe(
      'https://api.test/verify?code=[Filtered]&page=2&token=[Filtered]'
    )
    expect(event.request?.query_string).toBe('code=[Filtered]&page=2&token=[Filtered]')
  })

  it('redacts only sensitive keys in a JSON body and keeps exam data readable', () => {
    const event = scrubSentryEvent({
      request: {
        data: {
          email: 'a@b.c',
          password: 'hunter2',
          newPassword: 'hunter3',
          nested: { refresh_token: 'r', ok: 1 },
          passed: true,
          passing_marks: 40,
          answers: { q1: 'opt-a' },
        },
      },
    })
    expect(event.request?.data).toEqual({
      email: 'a@b.c',
      password: '[Filtered]',
      newPassword: '[Filtered]',
      nested: { refresh_token: '[Filtered]', ok: 1 },
      passed: true,
      passing_marks: 40,
      answers: { q1: 'opt-a' },
    })
  })

  it('drops raw string bodies that look sensitive', () => {
    const event = scrubSentryEvent({ request: { data: 'password=hunter2' } })
    expect(event.request?.data).toBe('[Redacted by PII Scrubber]')
  })

  it('keeps only the opaque user id', () => {
    const event = scrubSentryEvent({
      user: { id: 'u1', email: 'a@b.c', username: 'asha', ip_address: '1.2.3.4' },
    })
    expect(event.user).toEqual({ id: 'u1' })
  })
})

describe('tracesSampler', () => {
  const { tracesSampler } = loadFresh()

  it.each([
    'GET /health',
    'GET /api/v1/health',
    'GET /api/v1/health/ready',
    'GET /metrics',
    'GET /api/v1/csrf-token',
  ])('never traces %s', name => {
    expect(tracesSampler({ name }, 0.5)).toBe(0)
  })

  it('uses the configured rate for real traffic, even for look-alike paths', () => {
    expect(tracesSampler({ name: 'POST /api/v1/tests/:id/autosave' }, 0.2)).toBe(0.2)
    expect(tracesSampler({ name: 'GET /api/v1/tests/health-tips' }, 0.2)).toBe(0.2)
  })

  it('honours the upstream sampling decision', () => {
    expect(tracesSampler({ name: 'GET /api/v1/tests', parentSampled: true }, 0.1)).toBe(true)
    expect(tracesSampler({ name: 'GET /api/v1/tests', parentSampled: false }, 0.9)).toBe(false)
  })
})

describe('initSentry', () => {
  beforeEach(() => jest.clearAllMocks())

  it('stays disabled without a DSN', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    const mod = loadFresh()
    mod.initSentry()
    expect(mockInit).not.toHaveBeenCalled()
    expect(mod.isSentryEnabled()).toBe(false)
    warn.mockRestore()
  })

  it('configures release, environment and privacy options and only inits once', () => {
    const mod = loadFresh({
      SENTRY_DSN: 'https://key@o1.ingest.sentry.io/1',
      NODE_ENV: 'production',
      SENTRY_ENVIRONMENT: 'staging',
      RENDER_GIT_COMMIT: 'abc1234',
    })
    mod.initSentry()
    mod.initSentry()

    expect(mockInit).toHaveBeenCalledTimes(1)
    const options = mockInit.mock.calls[0][0]
    expect(options).toMatchObject({
      dsn: 'https://key@o1.ingest.sentry.io/1',
      environment: 'staging',
      release: 'abc1234',
      sendDefaultPii: false,
    })
    expect(options.tracesSampler({ name: 'GET /api/v1/health' })).toBe(0)
    expect(options.tracesSampler({ name: 'POST /api/v1/tests/:id/submit' })).toBe(0.2)
  })

  it('lets SENTRY_RELEASE and the trace rate be overridden and ignores invalid rates', () => {
    const a = loadFresh({
      SENTRY_DSN: 'https://key@o1.ingest.sentry.io/1',
      SENTRY_RELEASE: 'v9',
      RENDER_GIT_COMMIT: 'abc',
      SENTRY_TRACES_SAMPLE_RATE: '0.5',
    })
    a.initSentry()
    expect(mockInit.mock.calls[0][0].release).toBe('v9')
    expect(mockInit.mock.calls[0][0].tracesSampler({ name: 'GET /x' })).toBe(0.5)

    mockInit.mockClear()
    const b = loadFresh({
      SENTRY_DSN: 'https://key@o1.ingest.sentry.io/1',
      NODE_ENV: 'production',
      SENTRY_TRACES_SAMPLE_RATE: '7',
    })
    b.initSentry()
    expect(mockInit.mock.calls[0][0].tracesSampler({ name: 'GET /x' })).toBe(0.2)
  })
})

describe('sentryCaptureException / flushSentry', () => {
  beforeEach(() => jest.clearAllMocks())

  it('is a no-op before init', async () => {
    const mod = loadFresh()
    jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    mod.sentryCaptureException(new Error('x'), { a: 1 })
    expect(mockCaptureException).not.toHaveBeenCalled()
    await expect(mod.flushSentry()).resolves.toBe(true)
    expect(mockFlush).not.toHaveBeenCalled()
  })

  it('attaches only the user id, tags and extras, then flushes', async () => {
    const mod = loadFresh({ SENTRY_DSN: 'https://key@o1.ingest.sentry.io/1' })
    mod.initSentry()
    const error = new Error('boom')
    mod.sentryCaptureException(
      error,
      { requestId: 'r1' },
      { userId: 'u1', tags: { method: 'POST' } }
    )

    expect(mockSetUser).toHaveBeenCalledWith({ id: 'u1' })
    expect(mockSetTags).toHaveBeenCalledWith({ method: 'POST' })
    expect(mockSetExtras).toHaveBeenCalledWith({ requestId: 'r1' })
    expect(mockCaptureException).toHaveBeenCalledWith(error)
    await expect(mod.flushSentry(500)).resolves.toBe(true)
    expect(mockFlush).toHaveBeenCalledWith(500)
  })
})
