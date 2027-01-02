import * as Sentry from '@sentry/node'
import { nodeProfilingIntegration } from '@sentry/profiling-node'

let initialized = false

const FILTERED = '[Filtered]'

/** Headers that carry credentials or session identifiers. */
const SENSITIVE_HEADERS = [
  'authorization',
  'cookie',
  'set-cookie',
  'x-csrf-token',
  'x-xsrf-token',
  'x-api-key',
  'x-session-id',
  'x-auth-session-id',
  'x-user-session-id',
]

/** Object keys whose values must never leave the server. */
const SENSITIVE_KEY =
  /password|^passwd$|^pass$|secret|token|credit_?card|card_?number|cvv|ssn|api_?key|authorization|^otp$|^pin$|mfa_?code/i

/** Query string keys that commonly carry credentials or one-time codes. */
const SENSITIVE_QUERY_KEY = /token|key|secret|password|code|signature|session|auth/i

/** Transactions that are polled constantly and would burn the tracing quota. */
const NOISY_TRANSACTION = /(^|[\s/])(health|healthz|ready|live|metrics|csrf-token)(\/|\?|$)/i

const MAX_REDACT_DEPTH = 6

function redactDeep(value: unknown, depth = 0): unknown {
  if (depth > MAX_REDACT_DEPTH || value === null || typeof value !== 'object') {
    return value
  }
  if (Array.isArray(value)) {
    return value.map(item => redactDeep(item, depth + 1))
  }
  const out: Record<string, unknown> = {}
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    out[key] = SENSITIVE_KEY.test(key) ? FILTERED : redactDeep(val, depth + 1)
  }
  return out
}

function scrubUrl(url: string): string {
  return url.replace(/([?&])([^=&#]*)=([^&#]*)/g, (match, sep: string, key: string) =>
    SENSITIVE_QUERY_KEY.test(key) ? `${sep}${key}=${FILTERED}` : match
  )
}

function scrubQueryString(query: unknown): unknown {
  if (typeof query === 'string') {
    return query
      .split('&')
      .map(pair => {
        const key = pair.split('=')[0] ?? ''
        return SENSITIVE_QUERY_KEY.test(key) ? `${key}=${FILTERED}` : pair
      })
      .join('&')
  }
  if (Array.isArray(query)) {
    return query.map(([key, val]: [string, string]) => [
      key,
      SENSITIVE_QUERY_KEY.test(key) ? FILTERED : val,
    ])
  }
  if (query && typeof query === 'object') {
    return Object.fromEntries(
      Object.entries(query as Record<string, unknown>).map(([key, val]) => [
        key,
        SENSITIVE_QUERY_KEY.test(key) ? FILTERED : val,
      ])
    )
  }
  return query
}

/**
 * Removes credentials, session identifiers and direct identifiers from an event
 * before it is sent to Sentry. Pure function so it can be unit tested.
 */
export function scrubSentryEvent<T extends Sentry.Event>(event: T): T {
  const request = event.request
  if (request) {
    if (request.headers) {
      for (const name of Object.keys(request.headers)) {
        if (SENSITIVE_HEADERS.includes(name.toLowerCase())) {
          delete request.headers[name]
        }
      }
    }
    if (request.cookies) {
      delete request.cookies
    }
    if (typeof request.url === 'string') {
      request.url = scrubUrl(request.url)
    }
    if (request.query_string !== undefined) {
      request.query_string = scrubQueryString(request.query_string) as typeof request.query_string
    }
    if (request.data !== undefined) {
      if (typeof request.data === 'string') {
        // Raw bodies cannot be key-filtered, so drop anything that looks sensitive.
        request.data = /password|token|secret|otp|card|cvv/i.test(request.data)
          ? '[Redacted by PII Scrubber]'
          : request.data
      } else {
        request.data = redactDeep(request.data)
      }
    }
  }

  if (event.user) {
    // Keep the opaque user id so an error can be traced to an account, nothing else.
    delete event.user.email
    delete event.user.username
    delete event.user.ip_address
  }

  return event
}

function sampleRate(envName: string, fallback: number): number {
  const raw = process.env[envName]
  if (raw === undefined || raw === '') return fallback
  const parsed = Number.parseFloat(raw)
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 1 ? parsed : fallback
}

export function tracesSampler(
  context: { name?: string; parentSampled?: boolean },
  rate: number
): number | boolean {
  if (NOISY_TRANSACTION.test(context.name ?? '')) {
    return 0
  }
  // Respect the upstream decision so distributed traces stay complete.
  if (typeof context.parentSampled === 'boolean') {
    return context.parentSampled
  }
  return rate
}

export function initSentry(): void {
  if (initialized) return

  const dsn = process.env.SENTRY_DSN
  if (!dsn) {
    console.warn('SENTRY_DSN not provided, Sentry error tracking disabled.')
    return
  }

  const isProduction = process.env.NODE_ENV === 'production'
  const tracesRate = sampleRate('SENTRY_TRACES_SAMPLE_RATE', isProduction ? 0.2 : 1.0)
  const profilesRate = sampleRate('SENTRY_PROFILES_SAMPLE_RATE', isProduction ? 0.2 : 1.0)

  Sentry.init({
    dsn,
    // SENTRY_ENVIRONMENT lets a staging service that also runs with
    // NODE_ENV=production be told apart from the real production service.
    environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV ?? 'development',
    // Render exposes the deployed commit as RENDER_GIT_COMMIT.
    release: process.env.SENTRY_RELEASE ?? process.env.RENDER_GIT_COMMIT,
    sendDefaultPii: false,
    integrations: [nodeProfilingIntegration()],
    tracesSampler: context => tracesSampler(context, tracesRate),
    profilesSampleRate: profilesRate,
    beforeSend: event => scrubSentryEvent(event),
    beforeSendTransaction: event => scrubSentryEvent(event),
  })
  initialized = true
}

export function isSentryEnabled(): boolean {
  return initialized
}

export interface CaptureOptions {
  /** Opaque account id, never an email or name. */
  userId?: string
  tags?: Record<string, string>
}

export const sentryCaptureException = (
  error: Error | unknown,
  context?: Record<string, unknown>,
  options?: CaptureOptions
): void => {
  if (!initialized) return
  Sentry.withScope(scope => {
    if (options?.userId) scope.setUser({ id: options.userId })
    if (options?.tags) scope.setTags(options.tags)
    if (context) scope.setExtras(context)
    Sentry.captureException(error)
  })
}

/** Sends buffered events. Call before process.exit so shutdown errors are not lost. */
export async function flushSentry(timeoutMs = 2000): Promise<boolean> {
  if (!initialized) return true
  try {
    return await Sentry.flush(timeoutMs)
  } catch {
    return false
  }
}
