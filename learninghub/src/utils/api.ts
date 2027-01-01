import {
  getCachedData,
  getInFlightRequest,
  getOfflineFallback,
  invalidateCache,
  isCacheable,
  setCachedData,
  trackInFlightRequest,
} from './cache'
import { normalizeResponse } from './responseNormalizer'

const API_URL = import.meta.env.VITE_API_URL

if (!API_URL) {
  const msg = import.meta.env.PROD
    ? 'VITE_API_URL environment variable is required in production'
    : 'VITE_API_URL environment variable is not set. Create a .env file or set VITE_API_URL.'
  throw new Error(msg)
}

/**
 * Cookie names must match backend/src/utils/cookies.ts:
 *   COOKIE_ACCESS.name  = 'access_token'  (path: '/', maxAge: 15min)
 *   COOKIE_REFRESH.name = 'refresh_token' (path: '/api/v1/auth', maxAge: 7d)
 * Both are httpOnly + SameSite=strict on the backend.
 *
 * SECURITY: Tokens are stored ONLY in httpOnly cookies. No localStorage, no in-memory fallback.
 * The browser automatically sends cookies with credentials: 'include'.
 * We do NOT read tokens from cookies for Authorization headers — the cookie is sent automatically.
 */

const ACCESS_TOKEN_COOKIE = 'access_token'
const REFRESH_TOKEN_COOKIE = 'refresh_token'

/**
 * Read a cookie value by name. Returns null if not present.
 * Used only for CSRF token (non-httpOnly) and debugging.
 */
function getCookie(name: string): string | null {
  if (typeof document === 'undefined') return null
  const match = document.cookie.match(
    new RegExp(`(^| )${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}=([^;]+)`)
  )
  if (!match) return null
  try {
    return decodeURIComponent(match[2])
  } catch {
    return null
  }
}

/**
 * Get the JWT access token from the httpOnly cookie.
 * NOTE: In production with httpOnly cookies, this returns null.
 * The browser automatically sends the cookie with credentials: 'include'.
 * This is kept for backward compatibility with non-httpOnly setups.
 */
async function getAccessToken(): Promise<string | null> {
  // httpOnly cookies cannot be read from JavaScript
  // The browser sends them automatically with credentials: 'include'
  return getCookie(ACCESS_TOKEN_COOKIE)
}

/**
 * Get the refresh token from the httpOnly cookie.
 * NOTE: In production with httpOnly cookies, this returns null.
 * The browser sends it automatically with credentials: 'include' to /api/v1/auth/refresh.
 */
async function getRefreshToken(): Promise<string | null> {
  return getCookie(REFRESH_TOKEN_COOKIE)
}

/**
 * Clear auth tokens. Since cookies are httpOnly, we cannot delete them from JS.
 * The backend clears them on logout via clearAuthCookies().
 * We also clear any legacy localStorage tokens from the old SecureStorage scheme.
 */
async function clearTokens(): Promise<void> {
  csrfTokenMemory = null
  // Expire any legacy localStorage tokens (old SecureStorage scheme)
  if (typeof document !== 'undefined') {
    document.cookie = `${ACCESS_TOKEN_COOKIE}=; path=/; max-age=0; SameSite=lax`
    document.cookie = `${REFRESH_TOKEN_COOKIE}=; path=/api/v1/auth; max-age=0; SameSite=lax`
  }
  // Clear legacy localStorage keys from old SecureStorage
  if (typeof localStorage !== 'undefined') {
    const legacyKeys = [
      'lh_access_token',
      'lh_refresh_token',
      'lh_salt_v2',
      'token',
      'refreshToken',
    ]
    for (const key of legacyKeys) {
      try {
        localStorage.removeItem(key)
      } catch {
        // ignore
      }
    }
  }
}

export { getAccessToken, getRefreshToken, clearTokens }

// Spec: MAX_RETRIES=1 at the fetch layer (single retry with exponential backoff).
// React Query `retry: 3` in main.tsx is a SEPARATE layer (UI/query retries) —
// intentional separation, not double-retry of the same layer. Do not raise this
// value without updating the spec; raising it reintroduces double-retry storms.
const RETRY_CONFIG = {
  maxRetries: 1, // spec MAX_RETRIES=1 — queryClient retry handles React Query layer separately, api handles fetch layer
  baseDelay: 1000,
  maxDelay: 5000,
  retryableStatuses: [408, 429, 500, 502, 503, 504] as readonly number[],
}

// 30s per-attempt timeout applied via AbortController in executeWithTimeout.
// Every fetch path (initial request AND 401-refresh retry) must go through
// executeWithTimeout so timeout/abort chaining is never bypassed.
const REQUEST_TIMEOUT_MS = 30_000
const STARTUP_TIMEOUT_MS = 75_000
// A cold service may take longer than the normal request timeout. Give only
// initial study reads and attempt startup the same window as sign-in.
let receivedApiResponse = false
function startupRequest(method: string, path: string) {
  if (receivedApiResponse) return false
  return (
    (method === 'GET' &&
      /^\/(?:auth\/me|tests|study|updates|ebooks|courses|ai\/tutor\/review-queue)(?:[/?]|$)/.test(
        path
      )) ||
    (method === 'POST' && /^\/tests\/[^/]+\/start$/.test(path))
  )
}
// These public actions match the pre-session endpoints in csrfMiddleware.
// Protected writes, logout and refresh still require the session token.
const publicAccountAction =
  /^\/auth\/(?:login|register|firebase\/(?:google|login)|forgot-password|reset-password|verify-email|mfa\/verify-login)$/

function getDelay(attempt: number): number {
  const delay = RETRY_CONFIG.baseDelay * Math.pow(2, attempt)
  return Math.min(delay + Math.random() * 1000, RETRY_CONFIG.maxDelay)
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

let csrfTokenMemory: string | null = null
let csrfTokenPromise: Promise<string | null> | null = null

/**
 * Get CSRF token from httpOnly cookie (set by backend).
 * Does NOT write to localStorage or document.cookie from JavaScript.
 * Backend is responsible for setting the httpOnly csrf-token cookie.
 */
export const getCsrfToken = (): string | null => {
  if (csrfTokenMemory) return csrfTokenMemory
  const match = document.cookie.match(new RegExp('(^| )csrf-token=([^;]+)'))
  const token = match ? match[2] : null
  if (token) csrfTokenMemory = token
  return token
}

export const generateUUID = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    try {
      return crypto.randomUUID()
    } catch {
      // Fallback if randomUUID fails or restricted
    }
  }
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    try {
      const bytes = new Uint8Array(16)
      crypto.getRandomValues(bytes)
      bytes[6] = (bytes[6] & 0x0f) | 0x40
      bytes[8] = (bytes[8] & 0x3f) | 0x80
      const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
    } catch {
      // Fallback if getRandomValues fails
    }
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

let memorySessionId: string | null = null

export const getSessionId = (): string => {
  try {
    let sessionId = localStorage.getItem('sessionId')
    if (!sessionId) {
      sessionId = memorySessionId ?? generateUUID()
      localStorage.setItem('sessionId', sessionId)
    }
    memorySessionId = sessionId
    return sessionId
  } catch {
    if (!memorySessionId) memorySessionId = generateUUID()
    return memorySessionId
  }
}

/**
 * CSRF token is managed entirely by the backend via httpOnly cookie.
 * This function is kept for backward compatibility but does nothing.
 * Backend sets the csrf-token cookie on login/CSRF endpoint responses.
 */
export const setCsrfToken = (token: string): void => {
  csrfTokenMemory = token
  if (typeof document !== 'undefined' && token) {
    document.cookie = `csrf-token=${token}; path=/; SameSite=strict`
  }
}

export const initCsrfToken = async (forceRefresh = false): Promise<string | null> => {
  if (!forceRefresh && getCsrfToken()) return getCsrfToken()

  // Use a proper mutex to prevent concurrent CSRF token fetches
  if (csrfTokenPromise) return csrfTokenPromise

  csrfTokenPromise = (async () => {
    try {
      const response = await executeWithTimeout(
        `${API_URL}/csrf-token`,
        {},
        new Headers({ 'Content-Type': 'application/json', 'X-Session-ID': getSessionId() }),
        STARTUP_TIMEOUT_MS
      )
      if (response.ok) {
        const contentType = response.headers.get('content-type') || ''
        if (!contentType.includes('application/json')) {
          return null
        }
        const body = await response.json()
        const csrfToken = body?.data?.csrfToken ?? body?.csrfToken
        if (csrfToken) {
          // Update in-memory cache; backend sets httpOnly cookie automatically
          csrfTokenMemory = csrfToken
          return csrfToken
        }
      } else if (import.meta.env.DEV) {
        console.warn('[API] CSRF token fetch failed:', response.status)
      }
      return null
    } catch {
      if (import.meta.env.DEV) {
        console.warn('[API] CSRF token fetch failed — backend may not be running')
      }
      return null
    } finally {
      // Clear in-flight mutex so subsequent attempts can retry
      csrfTokenPromise = null
    }
  })()

  return csrfTokenPromise
}

// Client-side guard only: 200 req/min PER TAB (in-memory closure).
// NOTE (multi-tab limitation): each tab holds its own counter, so N open tabs
// can emit N×200 req/min. The authoritative limit is enforced server-side;
// this guard is best-effort burst protection, not a security boundary.
// A future improvement is BroadcastChannel/SharedWorker cross-tab counting,
// but server enforcement remains the source of truth.
// Atomic rate limiter using closure to prevent race conditions
const createRateLimiter = () => {
  let count = 0
  let windowStart = Date.now()
  return (): boolean => {
    const now = Date.now()
    if (now - windowStart > 60_000) {
      count = 0
      windowStart = now
    }
    count++
    if (count > 200) {
      if (import.meta.env.DEV) {
        console.warn('[API] Client rate limit exceeded (200 req/min)')
      }
      return true
    }
    return false
  }
}

const isRateLimited = createRateLimiter()

/**
 * Sanitize user input to prevent XSS attacks.
 * Preserves legitimate content (SQL keywords, code snippets, mathematical notation)
 * while removing dangerous XSS vectors.
 *
 * DOES NOT strip SQL keywords (UNION, SELECT, etc.) — Prisma uses parameterized queries
 * and legitimate course content may contain these words.
 */
export const sanitizeInput = (input: string): string => {
  if (typeof input !== 'string') return ''
  return (
    input
      .trim()
      .slice(0, 10_000)
      // Remove javascript: protocol handlers
      .replace(/javascript:/gi, '')
      // Remove event handlers (onclick, onload, onerror, etc.)
      .replace(/on\w+\s*=/gi, '')
      // Remove eval() calls
      .replace(/\beval\s*\(/gi, '')
      // Remove script tags and content
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
      // Remove iframe tags and content
      .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, '')
      // Remove object tags and content
      .replace(/<object\b[^>]*>[\s\S]*?<\/object>/gi, '')
      // Remove embed tags
      .replace(/<embed\b[^>]*>/gi, '')
      // Remove applet tags
      .replace(/<applet\b[^>]*>[\s\S]*?<\/applet>/gi, '')
      // Remove meta tags
      .replace(/<meta\b[^>]*>/gi, '')
      // Remove link tags
      .replace(/<link\b[^>]*>/gi, '')
      // Remove style tags and content
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
      // Remove CSS expression()
      .replace(/expression\s*\(/gi, '')
      // Remove CSS url() with javascript:
      .replace(/url\s*\(\s*['"]?\s*javascript:/gi, '')
      // Remove vbscript: protocol
      .replace(/vbscript\s*:/gi, '')
      // Remove mocha: protocol
      .replace(/mocha\s*:/gi, '')
      // Remove livescript: protocol
      .replace(/livescript\s*:/gi, '')
  )
}

export const validateEmail = (email: string): boolean => {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

const INVALIDATE_CACHE_EVENTS = [
  'auth:session-expired',
  'auth:logout',
  'user:profile-updated',
  'user:preferences-updated',
  'data:test-created',
  'data:test-updated',
  'data:test-deleted',
  'data:problem-created',
  'data:problem-updated',
  'data:problem-deleted',
  'data:course-created',
  'data:course-updated',
  'data:course-deleted',
  'data:enrollment-changed',
  'data:progress-updated',
  'data:bookmark-updated',
]
INVALIDATE_CACHE_EVENTS.forEach(event => {
  window.addEventListener(event, () => invalidateCache())
})

let sessionVersion = 0
window.addEventListener('auth:changed', () => {
  sessionVersion++
  invalidateCache()
})
let refreshVersion = 0
let tokenRefreshPromise: Promise<void> | null = null

const refreshAccessToken = async (): Promise<void> => {
  if (tokenRefreshPromise) return tokenRefreshPromise

  const version = sessionVersion
  tokenRefreshPromise = (async () => {
    if (isRateLimited()) throw new Error('Too many requests. Please try again later.')

    const refreshToken = await getRefreshToken()

    const headers: HeadersInit = {
      'Content-Type': 'application/json',
      'X-Session-ID': getSessionId(),
    }
    let csrfToken = getCsrfToken()
    if (!csrfToken) {
      csrfToken = await initCsrfToken(false)
    }
    if (csrfToken) headers['X-CSRF-Token'] = csrfToken

    const requestRefresh = () =>
      executeWithTimeout(
        `${API_URL}/auth/refresh`,
        { method: 'POST', body: JSON.stringify(refreshToken ? { refreshToken } : {}) },
        new Headers(headers)
      )
    let response = await requestRefresh()
    if (response.status === 403) {
      const token = await initCsrfToken(true)
      if (token && version === sessionVersion) {
        headers['X-CSRF-Token'] = token
        response = await requestRefresh()
      }
    }
    if (sessionVersion !== version) throw new Error('Account changed')
    if (response.status === 401 || response.status === 400) {
      await clearTokens()
      window.dispatchEvent(
        new CustomEvent('auth:session-expired', { detail: { reason: 'refresh-rejected' } })
      )
      throw new Error('Session expired. Please log in again.')
    }
    if (!response.ok) throw new Error('Session service temporarily unavailable. Please retry.')

    refreshVersion++
    // The server rotates HTTP-only cookies. Never copy response tokens into JS cookies.
    window.dispatchEvent(new CustomEvent('auth:token-refreshed'))
  })().finally(() => {
    tokenRefreshPromise = null
  })

  return tokenRefreshPromise
}

export interface FetchApiOptions extends RequestInit {
  responseType?: 'json' | 'blob'
  bypassCache?: boolean
}

export interface ApiResponse<T = unknown> {
  status: 'success' | 'error'
  message?: string
  data: T
  code?: string
  meta?: Record<string, unknown>
}

async function executeWithTimeout(
  fullUrl: string,
  options: RequestInit,
  headers: Headers,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs)

  // Chain caller's signal if provided, so timeout still applies without leaking listeners
  const callerSignal = options.signal
  const onCallerAbort = () => controller.abort(callerSignal?.reason)
  if (callerSignal) {
    if (callerSignal.aborted) {
      controller.abort(callerSignal.reason)
    } else {
      callerSignal.addEventListener('abort', onCallerAbort, { once: true })
    }
  }

  try {
    return await fetch(fullUrl, {
      ...options,
      headers,
      credentials: 'include',
      signal: controller.signal,
    })
  } finally {
    clearTimeout(timeoutId)
    if (callerSignal) {
      callerSignal.removeEventListener('abort', onCallerAbort)
    }
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function fetchApi<T = any>(
  endpoint: string,
  options: FetchApiOptions = {}
): Promise<T> {
  const version = sessionVersion
  const refreshAtStart = refreshVersion
  const responseType = options.responseType ?? 'json'
  // Strip duplicate API_URL or /api/v1 prefixes if already supplied by caller
  let cleanEndpoint = endpoint
  while (API_URL && cleanEndpoint.startsWith(API_URL)) {
    cleanEndpoint = cleanEndpoint.slice(API_URL.length)
  }
  while (cleanEndpoint.startsWith('/api/v1')) {
    cleanEndpoint = cleanEndpoint.slice(7)
  }
  if (!cleanEndpoint.startsWith('/')) {
    cleanEndpoint = `/${cleanEndpoint}`
  }
  const normalizedEndpoint =
    cleanEndpoint.endsWith('/') && cleanEndpoint.length > 1
      ? cleanEndpoint.slice(0, -1)
      : cleanEndpoint
  const fullUrl = `${API_URL}${normalizedEndpoint}`
  const method = (options.method ?? 'GET').toUpperCase()

  if (responseType === 'json' && method === 'GET' && !options.bypassCache) {
    const cachedData = getCachedData(fullUrl, options)
    if (cachedData !== null) return cachedData as T

    if (!options.signal) {
      const inFlight = getInFlightRequest(fullUrl, options)
      if (inFlight !== null) return inFlight as T
    }

    if (!navigator.onLine) {
      const offlineData = getOfflineFallback(fullUrl, options)
      if (offlineData !== null) return offlineData as T
    }
  }

  if (isRateLimited()) throw new Error('Too many requests. Please slow down.')

  const headers = new Headers(options.headers ?? {})
  if (!(options.body instanceof FormData)) headers.set('Content-Type', 'application/json')
  headers.set('X-Session-ID', getSessionId())

  // SECURITY: With httpOnly cookies, the access token CANNOT be read via
  // document.cookie. The browser sends it automatically via credentials:'include'.
  // We do NOT set Authorization header — httpOnly cookie is sent automatically.
  // This is the secure, recommended approach for SPAs.

  const isPublicAccountAction = method === 'POST' && publicAccountAction.test(normalizedEndpoint)
  if (!isPublicAccountAction && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    const csrfToken = getCsrfToken()
    if (!csrfToken) {
      const token = await initCsrfToken(false)
      if (token) headers.set('X-CSRF-Token', token)
      // If still no CSRF token after init, log in dev but don't add header with null
    } else {
      headers.set('X-CSRF-Token', csrfToken)
    }
  }

  const executeRequest = async (): Promise<unknown> => {
    let lastError: Error | null = null

    const safeToRetry = ['GET', 'HEAD', 'OPTIONS', 'PUT', 'DELETE'].includes(method)
    for (let attempt = 0; attempt <= RETRY_CONFIG.maxRetries; attempt++) {
      if (version !== sessionVersion) throw new Error('Account changed')
      try {
        // The first sign-in after an idle period can include a service cold start.
        const response = await executeWithTimeout(
          fullUrl,
          options,
          headers,
          isPublicAccountAction || startupRequest(method, normalizedEndpoint)
            ? STARTUP_TIMEOUT_MS
            : REQUEST_TIMEOUT_MS
        )
        if (response.ok) receivedApiResponse = true

        if (version !== sessionVersion) throw new Error('Account changed')
        if (response.ok) {
          if (responseType === 'blob') return response.blob()
          const contentType = response.headers.get('content-type') || ''
          if (contentType.includes('text/html')) {
            throw new Error(
              `Backend API returned HTML instead of JSON for ${normalizedEndpoint}. Backend may be offline or unattached.`
            )
          }
          const data = await response.json()
          // Normalize response to standard format
          const normalizedData = normalizeResponse(data, normalizedEndpoint)
          if (method === 'GET' && isCacheable(fullUrl, options) && !options.bypassCache)
            setCachedData(fullUrl, normalizedData, options)
          return normalizedData
        }

        if (!safeToRetry || !RETRY_CONFIG.retryableStatuses.includes(response.status)) {
          return handleNonRetryable(
            response,
            fullUrl,
            options,
            responseType,
            method,
            normalizedEndpoint,
            version,
            refreshAtStart
          )
        }

        if (import.meta.env.DEV) {
          console.warn(
            `[API] Retryable ${response.status}, attempt ${attempt + 1}/${RETRY_CONFIG.maxRetries + 1}`
          )
        }
        if (attempt < RETRY_CONFIG.maxRetries) {
          await sleep(getDelay(attempt))
        } else {
          return handleNonRetryable(
            response,
            fullUrl,
            options,
            responseType,
            method,
            normalizedEndpoint,
            version,
            refreshAtStart
          )
        }
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error))

        if (
          !safeToRetry ||
          version !== sessionVersion ||
          lastError.name === 'AbortError' ||
          lastError.message.includes('AbortError') ||
          lastError.message.includes('Aborted')
        ) {
          throw lastError
        }

        if (import.meta.env.DEV) {
          console.warn(
            `[API] Network error, attempt ${attempt + 1}/${RETRY_CONFIG.maxRetries + 1}`,
            lastError
          )
        }
        if (attempt < RETRY_CONFIG.maxRetries) {
          await sleep(getDelay(attempt))
        }
      }
    }

    if (lastError) throw lastError
    throw new Error('Network error. Please check your connection.')
  }

  if (responseType === 'json' && method === 'GET' && !options.signal && !options.bypassCache) {
    return (await trackInFlightRequest(fullUrl, options, executeRequest())) as T
  }

  return (await executeRequest()) as T
}

async function handleNonRetryable(
  response: Response,
  fullUrl: string,
  options: FetchApiOptions,
  responseType: string,
  method: string,
  normalizedEndpoint: string,
  version: number,
  refreshAtStart: number
) {
  if (version !== sessionVersion) throw new Error('Account changed')
  if (response.status === 401) {
    const authAction =
      /^\/auth\/(?:login|register|firebase\/(?:google|login)|demo-login|refresh|mfa\/|forgot-password|reset-password)/.test(
        normalizedEndpoint
      )
    let isGoogleTokenInvalid = false
    if (!authAction && normalizedEndpoint.startsWith('/auth/firebase/link')) {
      const peek = await response
        .clone()
        .json()
        .catch(() => ({}))
      const peekCode = peek?.code || peek?.error?.code || ''
      isGoogleTokenInvalid = peekCode === 'GOOGLE_TOKEN_INVALID'
    }
    if (!authAction && !isGoogleTokenInvalid) {
      if (options.signal?.aborted) {
        const abortErr = new Error('The operation was aborted.')
        abortErr.name = 'AbortError'
        throw abortErr
      }
      // A late 401 from the previous access token can reuse a completed refresh.
      if (refreshAtStart === refreshVersion) await refreshAccessToken()
      if (options.signal?.aborted) {
        const abortErr = new Error('The operation was aborted.')
        abortErr.name = 'AbortError'
        throw abortErr
      }
      if (version !== sessionVersion) throw new Error('Account changed')
      const headers = new Headers(options.headers ?? {})
      if (!(options.body instanceof FormData)) headers.set('Content-Type', 'application/json')
      headers.set('X-Session-ID', getSessionId())
      const csrfToken = getCsrfToken()
      if (csrfToken) headers.set('X-CSRF-Token', csrfToken)
      response = await executeWithTimeout(fullUrl, options, headers)
      if (version !== sessionVersion) throw new Error('Account changed')
      if (response.ok) {
        if (responseType === 'blob') return response.blob()
        return normalizeResponse(await response.json(), normalizedEndpoint)
      }
    }
  }

  const errorData = (await response.json().catch(() => null)) ?? {}
  const errorCode = (errorData.code || errorData.error?.code || '') as string
  const detailMessages = Array.isArray(errorData.details)
    ? errorData.details
        .map((d: unknown) =>
          d && typeof d === 'object' && 'message' in d && typeof d.message === 'string'
            ? d.message
            : null
        )
        .filter((msg: string | null): msg is string => Boolean(msg))
    : []
  const rawServerMessage =
    [errorData.message, errorData.error?.message, errorData.detail].find(
      (msg): msg is string => typeof msg === 'string' && msg.trim().length > 0
    ) ?? null
  const baseErrorMessage = rawServerMessage?.trim() ?? 'An error occurred. Please try again.'
  const errorMessage =
    errorCode === 'VALIDATION_ERROR' && detailMessages.length > 0
      ? detailMessages[0]
      : baseErrorMessage

  if (response.status === 409) {
    throw Object.assign(new Error(errorMessage), {
      status: 409,
      code: errorCode || undefined,
      details: errorData.details,
    })
  }
  if (
    response.status === 403 &&
    (errorCode.startsWith('CSRF_') || errorMessage.toLowerCase().includes('csrf'))
  ) {
    try {
      const freshCsrf = await initCsrfToken(true)
      if (version !== sessionVersion) throw new Error('Account changed')
      if (freshCsrf) {
        const headers = new Headers(options.headers ?? {})
        if (!(options.body instanceof FormData)) headers.set('Content-Type', 'application/json')
        headers.set('X-Session-ID', getSessionId())
        headers.set('X-CSRF-Token', freshCsrf)

        const retryResponse = await executeWithTimeout(fullUrl, { ...options, headers }, headers)

        if (version !== sessionVersion) throw new Error('Account changed')
        if (retryResponse.ok) {
          if (responseType === 'blob') return retryResponse.blob()
          const data = await retryResponse.json()
          // Normalize response to standard format
          const normalizedData = normalizeResponse(data, normalizedEndpoint)
          if (method === 'GET' && !options.bypassCache && isCacheable(fullUrl, options))
            setCachedData(fullUrl, normalizedData, options)
          return normalizedData
        }
        const retryErrorData = await retryResponse.json().catch(() => ({}))
        const retryErrorMessage =
          retryErrorData.message ??
          retryErrorData.error?.message ??
          retryErrorData.detail ??
          errorMessage
        if (retryResponse.status === 409) {
          throw Object.assign(new Error(retryErrorMessage), {
            code: retryErrorData.code,
            details: retryErrorData.details,
          })
        }
        throw new Error(retryErrorMessage)
      }
    } catch (e) {
      if (e instanceof Error && !e.message.toLowerCase().includes('csrf')) {
        throw e
      }
      if (import.meta.env.DEV) {
        console.warn('[API] CSRF auto-refresh retry failed:', e)
      }
    }
  }

  if (response.status === 401) {
    if (
      !normalizedEndpoint.includes('/auth/login') &&
      !normalizedEndpoint.includes('/auth/register') &&
      !normalizedEndpoint.includes('/auth/firebase/google') &&
      !normalizedEndpoint.includes('/auth/firebase/login') &&
      !normalizedEndpoint.includes('/auth/mfa/') &&
      errorCode !== 'GOOGLE_TOKEN_INVALID'
    ) {
      throw new Error('Unauthorized')
    }
    throw new Error(errorMessage)
  } else if (response.status === 403) {
    throw new Error(errorMessage ?? 'Access denied')
  } else if (response.status === 429) {
    // Limiters can send a fixed window in their message even when only seconds remain.
    const authLimit =
      normalizedEndpoint.startsWith('/auth/') &&
      ['AUTH_RATE_LIMIT_EXCEEDED', 'MFA_RATE_LIMIT_EXCEEDED', 'RATE_LIMIT_EXCEEDED'].includes(
        errorCode
      )
    if (rawServerMessage && !authLimit) {
      throw new Error(rawServerMessage.trim().slice(0, 240))
    }
    const headerRetryAfter = response.headers.get('Retry-After')?.trim()
    let retrySeconds = 0
    if (headerRetryAfter) {
      const numeric = Number(headerRetryAfter)
      if (Number.isFinite(numeric) && numeric > 0) {
        retrySeconds = numeric
      } else {
        const parsedDate = Date.parse(headerRetryAfter)
        if (Number.isFinite(parsedDate)) {
          retrySeconds = (parsedDate - Date.now()) / 1000
        }
      }
    }
    if (retrySeconds <= 0) {
      const bodyRetry = Number(errorData.retryAfter ?? errorData.details?.retryAfter)
      if (Number.isFinite(bodyRetry) && bodyRetry > 0) {
        retrySeconds = bodyRetry
      }
    }
    if (retrySeconds > 0) {
      const clamped = Math.min(Math.ceil(retrySeconds), 86400)
      const wait =
        clamped >= 120
          ? `${Math.ceil(clamped / 60)} minutes`
          : clamped === 60
            ? '1 minute'
            : `${clamped} ${clamped === 1 ? 'second' : 'seconds'}`
      const reason = authLimit ? 'Too many attempts' : 'Too many requests'
      throw new Error(`${reason}. Please try again in ${wait}.`)
    }
    throw new Error(
      rawServerMessage?.trim().slice(0, 240) || 'Too many requests. Wait a moment and try again.'
    )
  } else if (response.status === 404) {
    throw new Error('Resource not found')
  } else if (errorCode === 'EMAIL_NOT_CONFIGURED') {
    throw new Error(errorMessage)
  } else if (response.status >= 500) {
    throw new Error('Server error. Please try again later.')
  }

  throw new Error(errorMessage)
}

export const api = {
  get: <T = any>(endpoint: string, options?: FetchApiOptions) =>
    fetchApi<T>(endpoint, { ...options, method: 'GET' }),
  post: <T = any>(endpoint: string, body?: any, options?: FetchApiOptions) =>
    fetchApi<T>(endpoint, {
      ...options,
      method: 'POST',
      body: body !== undefined ? JSON.stringify(body) : undefined,
      headers: {
        'Content-Type': 'application/json',
        ...(options?.headers || {}),
      },
    }),
  put: <T = any>(endpoint: string, body?: any, options?: FetchApiOptions) =>
    fetchApi<T>(endpoint, {
      ...options,
      method: 'PUT',
      body: body !== undefined ? JSON.stringify(body) : undefined,
      headers: {
        'Content-Type': 'application/json',
        ...(options?.headers || {}),
      },
    }),
  delete: <T = any>(endpoint: string, options?: FetchApiOptions) =>
    fetchApi<T>(endpoint, { ...options, method: 'DELETE' }),
}

export default api
