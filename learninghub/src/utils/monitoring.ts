/**
 * Frontend monitoring (Sentry).
 *
 * - Error and performance monitoring starts at boot with no PII (`sendDefaultPii: false`, only an
 *   opaque user id), so production crashes stay visible even for users who dismiss the cookie banner.
 * - Session Replay records the screen, so it only starts after the user accepts cookies, and it
 *   always masks text, inputs and media.
 * - Everything here is a safe no-op in dev/test or when `VITE_SENTRY_DSN` is not set.
 *
 * Keep the DSN guards visible at build time. Vite can eliminate the SDK from
 * unconfigured builds while configured builds still capture startup errors.
 */
import * as Sentry from '@sentry/react'

const FILTERED = '[Filtered]'

/** Query/hash parameter names whose values must never leave the browser. */
const SENSITIVE_PARAM = /token|key|secret|passw|code|signature|session|auth|otp|credential/i
/** Stricter than SENSITIVE_PARAM on purpose: breadcrumb/span keys like `status_code` are useful. */
const SENSITIVE_DATA_KEY =
  /token|secret|passw|authorization|cookie|api[_-]?key|credential|(^|[_.-])otp($|[_.-])/i
const SENSITIVE_HEADER = /^(authorization|cookie|set-cookie|x-csrf-token|x-xsrf-token|x-api-key)$/i

/** Browser noise that says nothing about our code. */
const IGNORED_ERRORS: Array<string | RegExp> = [
  'ResizeObserver loop limit exceeded',
  'ResizeObserver loop completed with undelivered notifications.',
  'Non-Error promise rejection captured',
  /^AbortError/,
]

/** Errors that originate in browser extensions or injected scripts. */
const DENIED_URLS: RegExp[] = [
  /^chrome-extension:\/\//i,
  /^moz-extension:\/\//i,
  /^safari-(web-)?extension:\/\//i,
  /extensions\//i,
]

const MAX_CSP_REPORTS = 10
const TRACES_SAMPLE_RATE = 0.1
const REPLAYS_SESSION_SAMPLE_RATE = 0.1
const REPLAYS_ON_ERROR_SAMPLE_RATE = 1.0

// ---------------------------------------------------------------------------
// Scrubbing (pure helpers, exported for tests)
// ---------------------------------------------------------------------------

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

/** Redacts the value of every sensitive `key=value` pair in a query string or hash fragment. */
export function scrubQueryString(query: string): string {
  return query
    .split('&')
    .map(pair => {
      const eq = pair.indexOf('=')
      if (eq <= 0) return pair
      const key = pair.slice(0, eq)
      return SENSITIVE_PARAM.test(safeDecode(key)) ? `${key}=${FILTERED}` : pair
    })
    .join('&')
}

/** Scrubs every URL-looking `?query` and `#key=value` fragment inside an arbitrary string. */
export function scrubUrlsInText(text: string): string {
  return text
    .replace(/\?[^\s#"'<>]*/g, match => `?${scrubQueryString(match.slice(1))}`)
    .replace(/#[^\s"'<>#]*=[^\s"'<>#]*/g, match => `#${scrubQueryString(match.slice(1))}`)
}

function scrubDataValues<T extends Record<string, unknown>>(data: T): T {
  return Object.fromEntries(
    Object.entries(data).map(([key, value]) => [
      key,
      SENSITIVE_DATA_KEY.test(key)
        ? FILTERED
        : typeof value === 'string'
          ? scrubUrlsInText(value)
          : value,
    ])
  ) as T
}

function scrubQueryParams(query: NonNullable<Sentry.Event['request']>['query_string']) {
  if (typeof query === 'string') return scrubQueryString(query)
  if (Array.isArray(query)) {
    return query.map(([k, v]): [string, string] => [k, SENSITIVE_PARAM.test(k) ? FILTERED : v])
  }
  if (query && typeof query === 'object') {
    return Object.fromEntries(
      Object.entries(query).map(([k, v]) => [k, SENSITIVE_PARAM.test(k) ? FILTERED : v])
    )
  }
  return query
}

/**
 * Removes anything personal or secret from an event before it is sent: user email/IP, cookies,
 * credential headers and sensitive URL parameters (in the request, breadcrumbs and spans).
 */
export function scrubBrowserEvent<T extends Sentry.Event>(event: T): T {
  if (event.user) {
    event.user = event.user.id !== undefined ? { id: event.user.id } : undefined
  }

  const request = event.request
  if (request) {
    if (request.url) request.url = scrubUrlsInText(request.url)
    if (request.query_string !== undefined) {
      request.query_string = scrubQueryParams(request.query_string)
    }
    delete request.cookies
    if (request.headers) {
      request.headers = Object.fromEntries(
        Object.entries(request.headers)
          .filter(([name]) => !SENSITIVE_HEADER.test(name))
          .map(([name, value]) => [name, scrubUrlsInText(String(value))])
      )
    }
  }

  if (event.transaction) event.transaction = scrubUrlsInText(event.transaction)

  for (const crumb of event.breadcrumbs ?? []) {
    if (crumb.message) crumb.message = scrubUrlsInText(crumb.message)
    if (crumb.data) crumb.data = scrubDataValues(crumb.data)
  }

  for (const span of event.spans ?? []) {
    if (span.description) span.description = scrubUrlsInText(span.description)
    if (span.data) span.data = scrubDataValues(span.data)
  }

  return event
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

let initialized = false
let replayEnabled = false
let lastUserId: string | null | undefined

/** True when this build was given a DSN and is a production build. */
export function isMonitoringConfigured(): boolean {
  return Boolean(import.meta.env.PROD && import.meta.env.VITE_SENTRY_DSN)
}

/** True once Sentry has been initialised in this page load. */
export function isMonitoringActive(): boolean {
  return initialized
}

/** The cookie banner stores the user's choice in `localStorage.cookieConsent`. */
export function hasMonitoringConsent(): boolean {
  try {
    return localStorage.getItem('cookieConsent') === 'accepted'
  } catch {
    return false
  }
}

/** What was blocked, without paths or query strings (they can carry tokens or personal data). */
function blockedSource(uri: string): string {
  try {
    const { protocol, origin } = new URL(uri)
    return origin === 'null' ? protocol : origin
  } catch {
    return uri || 'unknown' // keywords such as `inline` and `eval`
  }
}

let cspListener: ((event: SecurityPolicyViolationEvent) => void) | undefined

/** Reports Content-Security-Policy violations, once per directive and blocked source. */
function watchCspViolations(): void {
  const seen = new Set<string>()
  cspListener = event => {
    if (seen.size >= MAX_CSP_REPORTS) return
    if (DENIED_URLS.some(url => url.test(event.blockedURI) || url.test(event.sourceFile))) return
    const violation = `${event.effectiveDirective} ${blockedSource(event.blockedURI)}`
    if (seen.has(violation)) return
    seen.add(violation)
    Sentry.captureMessage(`CSP violation: ${violation}`, 'warning')
  }
  document.addEventListener('securitypolicyviolation', cspListener)
}

/**
 * Starts Sentry. Safe to call more than once. Returns whether monitoring is active.
 * Call it as early as possible (top of `main.tsx`) so start-up errors are captured.
 */
export function initMonitoring(): boolean {
  if (initialized) return true
  if (!import.meta.env.VITE_SENTRY_DSN || !isMonitoringConfigured()) return false

  try {
    Sentry.init({
      dsn: import.meta.env.VITE_SENTRY_DSN,
      environment: import.meta.env.VITE_SENTRY_ENVIRONMENT || import.meta.env.MODE,
      release: import.meta.env.VITE_SENTRY_RELEASE || undefined,
      sendDefaultPii: false,
      integrations: [Sentry.browserTracingIntegration()],
      tracesSampleRate: TRACES_SAMPLE_RATE,
      // Only used once the replay integration is added (after consent).
      replaysSessionSampleRate: REPLAYS_SESSION_SAMPLE_RATE,
      replaysOnErrorSampleRate: REPLAYS_ON_ERROR_SAMPLE_RATE,
      ignoreErrors: IGNORED_ERRORS,
      denyUrls: DENIED_URLS,
      beforeSend: event => scrubBrowserEvent(event),
      beforeSendTransaction: event => scrubBrowserEvent(event),
    })
    initialized = true
  } catch {
    // Monitoring must never break the app.
    return false
  }

  watchCspViolations()
  if (hasMonitoringConsent()) enableSessionReplay()
  return true
}

/**
 * Adds Session Replay (masked) once the user has accepted cookies. Idempotent; does nothing
 * without consent or when monitoring is not active.
 */
export function enableSessionReplay(): boolean {
  if (!import.meta.env.VITE_SENTRY_DSN || !initialized || replayEnabled || !hasMonitoringConsent())
    return false
  try {
    Sentry.addIntegration(
      Sentry.replayIntegration({ maskAllText: true, maskAllInputs: true, blockAllMedia: true })
    )
    replayEnabled = true
    return true
  } catch {
    return false
  }
}

// ---------------------------------------------------------------------------
// Reporting helpers
// ---------------------------------------------------------------------------

export interface MonitoringContext {
  tags?: Record<string, string>
  extra?: Record<string, unknown>
  level?: Sentry.SeverityLevel
}

/** Attaches only an opaque user id to future events (never email or name). */
export function setMonitoringUser(userId: string | number | null | undefined): void {
  const id = userId === null || userId === undefined || userId === '' ? null : String(userId)
  if (id === lastUserId) return
  lastUserId = id
  if (!import.meta.env.VITE_SENTRY_DSN || !initialized) return
  Sentry.setUser(id ? { id } : null)
}

/** Reports a handled error with searchable tags. Logs to the console when monitoring is off. */
export function captureError(error: unknown, context: MonitoringContext = {}): void {
  if (!import.meta.env.VITE_SENTRY_DSN || !initialized) {
    if (import.meta.env.DEV) console.error('[Monitoring]', error, context)
    return
  }
  Sentry.withScope(scope => {
    if (context.tags) scope.setTags(context.tags)
    if (context.extra) scope.setExtras(context.extra)
    if (context.level) scope.setLevel(context.level)
    Sentry.captureException(error)
  })
}

export function captureMessage(message: string, level: Sentry.SeverityLevel = 'info'): void {
  if (!import.meta.env.VITE_SENTRY_DSN || !initialized) return
  Sentry.captureMessage(message, level)
}

/** Adds a breadcrumb to the trail attached to the next error (cheap; kept in memory only). */
export function addMonitoringBreadcrumb(
  category: string,
  message: string,
  data?: Record<string, unknown>,
  level: Sentry.SeverityLevel = 'info'
): void {
  if (!import.meta.env.VITE_SENTRY_DSN || !initialized) return
  Sentry.addBreadcrumb({ category, message, data, level })
}

export function setMonitoringTag(key: string, value: string): void {
  if (!import.meta.env.VITE_SENTRY_DSN || !initialized) return
  Sentry.setTag(key, value)
}

/** Starts a manual performance span; call `finish()` when the work is done. */
export function startMonitoringSpan(name: string, op: string): { finish: () => void } {
  if (!import.meta.env.VITE_SENTRY_DSN || !initialized) return { finish: () => undefined }
  const span = Sentry.startInactiveSpan({ name, op })
  return { finish: () => span.end() }
}

/** Test helper: forget module state between tests. */
export function __resetMonitoringForTests(): void {
  initialized = false
  replayEnabled = false
  lastUserId = undefined
  if (cspListener) document.removeEventListener('securitypolicyviolation', cspListener)
  cspListener = undefined
}
