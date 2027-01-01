import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const sentry = vi.hoisted(() => {
  const scope = { setTags: vi.fn(), setExtras: vi.fn(), setLevel: vi.fn() }
  const span = { end: vi.fn() }
  return {
    scope,
    span,
    init: vi.fn(),
    addIntegration: vi.fn(),
    replayIntegration: vi.fn((options: unknown) => ({ name: 'Replay', options })),
    browserTracingIntegration: vi.fn(() => ({ name: 'BrowserTracing' })),
    setUser: vi.fn(),
    setTag: vi.fn(),
    addBreadcrumb: vi.fn(),
    captureMessage: vi.fn(),
    captureException: vi.fn(),
    startInactiveSpan: vi.fn(() => span),
    withScope: vi.fn((cb: (s: typeof scope) => void) => cb(scope)),
  }
})

vi.mock('@sentry/react', () => sentry)

import {
  __resetMonitoringForTests,
  addMonitoringBreadcrumb,
  captureError,
  captureMessage,
  enableSessionReplay,
  hasMonitoringConsent,
  initMonitoring,
  isMonitoringActive,
  scrubBrowserEvent,
  scrubQueryString,
  scrubUrlsInText,
  setMonitoringTag,
  setMonitoringUser,
  startMonitoringSpan,
} from './monitoring'

const DSN = 'https://key@o1.ingest.sentry.io/1'

function configure(consent?: string) {
  vi.stubEnv('PROD', true)
  vi.stubEnv('VITE_SENTRY_DSN', DSN)
  vi.stubEnv('VITE_SENTRY_ENVIRONMENT', 'production')
  vi.stubEnv('VITE_SENTRY_RELEASE', 'abc1234')
  if (consent) localStorage.setItem('cookieConsent', consent)
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  __resetMonitoringForTests()
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('scrubbing helpers', () => {
  it('redacts only sensitive query parameters', () => {
    expect(scrubQueryString('page=2&token=abc&Code=1234&q=hello')).toBe(
      'page=2&token=[Filtered]&Code=[Filtered]&q=hello'
    )
  })

  it('handles encoded names, valueless and malformed parameters', () => {
    expect(scrubQueryString('access%5Ftoken=abc&flag&%E0%A4%A=1')).toBe(
      'access%5Ftoken=[Filtered]&flag&%E0%A4%A=1'
    )
    expect(scrubQueryString('')).toBe('')
  })

  it('scrubs query strings and hash fragments inside any text', () => {
    expect(scrubUrlsInText('GET https://a.test/cb?code=1&page=2#access_token=xyz&state=s')).toBe(
      'GET https://a.test/cb?code=[Filtered]&page=2#access_token=[Filtered]&state=s'
    )
    expect(scrubUrlsInText('Why? because')).toBe('Why? because')
    expect(scrubUrlsInText('https://a.test/tests#section-2')).toBe('https://a.test/tests#section-2')
  })

  it('is idempotent', () => {
    const once = scrubUrlsInText('/x?token=abc&a=1')
    expect(scrubUrlsInText(once)).toBe(once)
  })
})

describe('scrubBrowserEvent', () => {
  it('keeps only the user id', () => {
    const event = scrubBrowserEvent({
      user: { id: 'u1', email: 'a@b.c', username: 'asha', ip_address: '1.2.3.4' },
    })
    expect(event.user).toEqual({ id: 'u1' })
    expect(scrubBrowserEvent({ user: { email: 'a@b.c' } }).user).toBeUndefined()
  })

  it('cleans request url, query string, cookies and credential headers', () => {
    const event = scrubBrowserEvent({
      request: {
        url: 'https://app.test/join?code=ABC123&tab=1',
        query_string: 'code=ABC123&tab=1',
        cookies: { sid: '1' },
        headers: {
          Authorization: 'Bearer x',
          Cookie: 'sid=1',
          Referer: 'https://app.test/reset?token=zzz',
          'User-Agent': 'jest',
        },
      },
    })
    expect(event.request?.url).toBe('https://app.test/join?code=[Filtered]&tab=1')
    expect(event.request?.query_string).toBe('code=[Filtered]&tab=1')
    expect(event.request?.cookies).toBeUndefined()
    expect(event.request?.headers).toEqual({
      Referer: 'https://app.test/reset?token=[Filtered]',
      'User-Agent': 'jest',
    })
  })

  it('handles object and tuple query strings', () => {
    const obj = scrubBrowserEvent({ request: { query_string: { token: 'a', page: '2' } } })
    expect(obj.request?.query_string).toEqual({ token: '[Filtered]', page: '2' })
    const tuples = scrubBrowserEvent({
      request: {
        query_string: [
          ['secret', 'a'],
          ['page', '2'],
        ],
      },
    })
    expect(tuples.request?.query_string).toEqual([
      ['secret', '[Filtered]'],
      ['page', '2'],
    ])
  })

  it('cleans breadcrumbs, spans and the transaction name', () => {
    const event = scrubBrowserEvent({
      transaction: '/verify?otp=123456',
      breadcrumbs: [
        {
          category: 'fetch',
          message: 'GET /api?apiKey=1',
          data: { url: '/api/v1/x?token=abc', status_code: 200, password: 'p' },
        },
      ],
      spans: [
        {
          description: 'GET /api/v1/tests?session=abc',
          data: { 'http.url': '/api/v1/tests?session=abc' },
        },
      ] as never,
    })
    expect(event.transaction).toBe('/verify?otp=[Filtered]')
    expect(event.breadcrumbs?.[0]).toMatchObject({
      message: 'GET /api?apiKey=[Filtered]',
      data: { url: '/api/v1/x?token=[Filtered]', status_code: 200, password: '[Filtered]' },
    })
    expect(event.spans?.[0]).toMatchObject({
      description: 'GET /api/v1/tests?session=[Filtered]',
      data: { 'http.url': '/api/v1/tests?session=[Filtered]' },
    })
  })
})

describe('initMonitoring', () => {
  it('stays off without a DSN or outside production', () => {
    expect(initMonitoring()).toBe(false)
    vi.stubEnv('PROD', true)
    expect(initMonitoring()).toBe(false)
    vi.stubEnv('PROD', false)
    vi.stubEnv('VITE_SENTRY_DSN', DSN)
    expect(initMonitoring()).toBe(false)
    expect(sentry.init).not.toHaveBeenCalled()
    expect(isMonitoringActive()).toBe(false)
  })

  it('starts once with privacy-safe options', () => {
    configure()
    expect(initMonitoring()).toBe(true)
    expect(initMonitoring()).toBe(true)

    expect(sentry.init).toHaveBeenCalledTimes(1)
    const options = sentry.init.mock.calls[0][0]
    expect(options).toMatchObject({
      dsn: DSN,
      environment: 'production',
      release: 'abc1234',
      sendDefaultPii: false,
      tracesSampleRate: 0.1,
    })
    expect(options.ignoreErrors).toContain('Non-Error promise rejection captured')
    expect(options.denyUrls.some((re: RegExp) => re.test('chrome-extension://abc/x.js'))).toBe(true)
    expect(isMonitoringActive()).toBe(true)

    const scrubbed = options.beforeSend({ user: { id: '1', email: 'a@b.c' } })
    expect(scrubbed.user).toEqual({ id: '1' })
    expect(options.beforeSendTransaction({ transaction: '/x?token=1' }).transaction).toBe(
      '/x?token=[Filtered]'
    )
  })

  it('never starts session replay without consent', () => {
    configure('rejected')
    initMonitoring()
    expect(sentry.addIntegration).not.toHaveBeenCalled()
    expect(enableSessionReplay()).toBe(false)

    localStorage.setItem('cookieConsent', 'dismissed')
    expect(enableSessionReplay()).toBe(false)
    expect(sentry.addIntegration).not.toHaveBeenCalled()
  })

  it('starts masked session replay at boot for users who already accepted', () => {
    configure('accepted')
    initMonitoring()
    expect(sentry.replayIntegration).toHaveBeenCalledWith({
      maskAllText: true,
      maskAllInputs: true,
      blockAllMedia: true,
    })
    expect(sentry.addIntegration).toHaveBeenCalledTimes(1)
  })

  it('starts replay when consent is given later, and only once', () => {
    configure()
    initMonitoring()
    expect(sentry.addIntegration).not.toHaveBeenCalled()

    localStorage.setItem('cookieConsent', 'accepted')
    expect(enableSessionReplay()).toBe(true)
    expect(enableSessionReplay()).toBe(false)
    expect(sentry.addIntegration).toHaveBeenCalledTimes(1)
  })

  it('does not start replay before Sentry is initialised', () => {
    localStorage.setItem('cookieConsent', 'accepted')
    expect(enableSessionReplay()).toBe(false)
  })

  it('swallows SDK start-up failures', () => {
    configure()
    sentry.init.mockImplementationOnce(() => {
      throw new Error('bad dsn')
    })
    expect(initMonitoring()).toBe(false)
    expect(isMonitoringActive()).toBe(false)
  })

  it('treats unreadable storage as no consent', () => {
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(hasMonitoringConsent()).toBe(false)
    spy.mockRestore()
  })
})

describe('reporting helpers', () => {
  it('are silent no-ops before init', () => {
    captureError(new Error('x'), { tags: { feature: 'tests-a' } })
    captureMessage('hello')
    addMonitoringBreadcrumb('ui', 'click')
    setMonitoringTag('a', 'b')
    setMonitoringUser('u1')
    const span = startMonitoringSpan('n', 'op')
    expect(() => span.finish()).not.toThrow()
    expect(sentry.captureException).not.toHaveBeenCalled()
    expect(sentry.setUser).not.toHaveBeenCalled()
    expect(sentry.startInactiveSpan).not.toHaveBeenCalled()
  })

  it('captureError attaches tags, extras and level to a scope', () => {
    configure()
    initMonitoring()
    const error = new Error('autosave failed')
    captureError(error, {
      tags: { feature: 'tests-a', action: 'autosave' },
      extra: { attemptId: 'a1' },
      level: 'warning',
    })
    expect(sentry.scope.setTags).toHaveBeenCalledWith({ feature: 'tests-a', action: 'autosave' })
    expect(sentry.scope.setExtras).toHaveBeenCalledWith({ attemptId: 'a1' })
    expect(sentry.scope.setLevel).toHaveBeenCalledWith('warning')
    expect(sentry.captureException).toHaveBeenCalledWith(error)
  })

  it('setMonitoringUser sends only an id and skips repeats', () => {
    configure()
    initMonitoring()
    setMonitoringUser(42)
    setMonitoringUser('42')
    expect(sentry.setUser).toHaveBeenCalledTimes(1)
    expect(sentry.setUser).toHaveBeenCalledWith({ id: '42' })

    setMonitoringUser(null)
    expect(sentry.setUser).toHaveBeenLastCalledWith(null)
  })

  it('remembers the user set before init and applies later changes', () => {
    setMonitoringUser('early')
    configure()
    initMonitoring()
    setMonitoringUser('later')
    expect(sentry.setUser).toHaveBeenCalledWith({ id: 'later' })
  })

  it('forwards messages, breadcrumbs, tags and spans', () => {
    configure()
    initMonitoring()
    captureMessage('slow autosave', 'warning')
    addMonitoringBreadcrumb('tests-a', 'answer saved', { questionId: 'q1' })
    setMonitoringTag('feature', 'tests-a')
    const span = startMonitoringSpan('submit', 'ui.action')
    span.finish()

    expect(sentry.captureMessage).toHaveBeenCalledWith('slow autosave', 'warning')
    expect(sentry.addBreadcrumb).toHaveBeenCalledWith({
      category: 'tests-a',
      message: 'answer saved',
      data: { questionId: 'q1' },
      level: 'info',
    })
    expect(sentry.setTag).toHaveBeenCalledWith('feature', 'tests-a')
    expect(sentry.startInactiveSpan).toHaveBeenCalledWith({ name: 'submit', op: 'ui.action' })
    expect(sentry.span.end).toHaveBeenCalled()
  })
})

describe('CSP violation reports', () => {
  function violate(effectiveDirective: string, blockedURI: string, sourceFile = '') {
    document.dispatchEvent(
      Object.assign(new Event('securitypolicyviolation'), {
        effectiveDirective,
        blockedURI,
        sourceFile,
      })
    )
  }

  it('reports each blocked source once, without paths or query strings', () => {
    configure()
    initMonitoring()

    violate('script-src-elem', 'https://cdn.example.com/a.js?token=secret')
    violate('script-src-elem', 'https://cdn.example.com/b.js')
    violate('script-src', 'eval')
    violate('img-src', 'data:image/png;base64,AAAA')

    expect(sentry.captureMessage.mock.calls).toEqual([
      ['CSP violation: script-src-elem https://cdn.example.com', 'warning'],
      ['CSP violation: script-src eval', 'warning'],
      ['CSP violation: img-src data:', 'warning'],
    ])
  })

  it('ignores browser extensions and caps the number of reports', () => {
    configure()
    initMonitoring()

    violate('script-src-elem', 'chrome-extension://abc/inject.js')
    violate('style-src-elem', 'inline', 'moz-extension://abc/content.js')
    expect(sentry.captureMessage).not.toHaveBeenCalled()

    for (let i = 0; i < 25; i += 1) violate('connect-src', `https://host${i}.example.com/`)
    expect(sentry.captureMessage).toHaveBeenCalledTimes(10)
  })

  it('does not listen when monitoring is off', () => {
    initMonitoring()
    violate('connect-src', 'https://example.com/')
    expect(sentry.captureMessage).not.toHaveBeenCalled()
  })
})
