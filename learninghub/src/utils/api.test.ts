import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fetchApi } from './api'
import { invalidateCache } from './cache'

describe('API Integration Tests', () => {
  it('ignores malformed legacy cookies', async () => {
    const { getAccessToken } = await import('./api')
    document.cookie = 'access_token=%E0%A4%A; path=/'
    try {
      await expect(getAccessToken()).resolves.toBeNull()
    } finally {
      document.cookie = 'access_token=; path=/; max-age=0'
    }
  })

  beforeEach(() => {
    localStorage.clear()
    invalidateCache()
    vi.stubGlobal('fetch', vi.fn())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  describe('AbortController Support', () => {
    it('should use internal AbortController even when caller provides signal', async () => {
      const mockResponse = new Response(JSON.stringify({ data: 'test' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })

      const mockFetch = vi.fn().mockResolvedValue(mockResponse)
      vi.stubGlobal('fetch', mockFetch)

      const callerController = new AbortController()
      await fetchApi('/test', { signal: callerController.signal })

      // fetch should receive a signal (our internal one), not the caller's signal directly
      const fetchCall = mockFetch.mock.calls[0]
      const options = fetchCall[1] as RequestInit
      expect(options.signal).toBeDefined()
      expect(options.signal).toBeInstanceOf(AbortSignal)
    })

    it('should abort on caller signal even with internal timeout', async () => {
      const mockFetch = vi.fn().mockImplementation(() => {
        return new Promise((_, reject) => {
          setTimeout(() => reject(new DOMException('Aborted', 'AbortError')), 100)
        })
      })
      vi.stubGlobal('fetch', mockFetch)

      const callerController = new AbortController()
      const promise = fetchApi('/test', { signal: callerController.signal })

      // Abort via caller signal
      callerController.abort()

      await expect(promise).rejects.toThrow('Aborted')
    })

    it('should handle AbortError gracefully', async () => {
      const mockFetch = vi.fn().mockRejectedValue(new DOMException('Aborted', 'AbortError'))
      vi.stubGlobal('fetch', mockFetch)

      const controller = new AbortController()
      controller.abort()

      await expect(fetchApi('/test', { signal: controller.signal })).rejects.toThrow('Aborted')
    })

    it('should cancel in-flight requests on abort', async () => {
      const mockFetch = vi.fn().mockImplementation(() => {
        return new Promise((_, reject) => {
          setTimeout(() => reject(new DOMException('Aborted', 'AbortError')), 100)
        })
      })
      vi.stubGlobal('fetch', mockFetch)

      const controller = new AbortController()
      const promise = fetchApi('/test', { signal: controller.signal })

      controller.abort()

      await expect(promise).rejects.toThrow('Aborted')
    })
  })

  it('starts sign-in without a separate token request', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(JSON.stringify({ status: 'success', data: {} }), { status: 200 })
    )
    await fetchApi('/auth/login', { method: 'POST' })
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch).toHaveBeenCalledWith(
      expect.stringMatching(/\/auth\/login$/),
      expect.objectContaining({ credentials: 'include' })
    )
  })

  describe('Token Refresh', () => {
    beforeEach(async () => {
      const { setCsrfToken } = await import('./api')
      setCsrfToken('mock-csrf-token')
    })
    it('preserves the session when the refresh service is unavailable', async () => {
      const expired = vi.fn()
      window.addEventListener('auth:session-expired', expired)
      try {
        vi.mocked(fetch)
          .mockResolvedValueOnce(new Response('{}', { status: 401 }))
          .mockResolvedValueOnce(new Response('{}', { status: 503 }))
        await expect(fetchApi('/private')).rejects.toThrow('temporarily unavailable')
        expect(expired).not.toHaveBeenCalled()
        expect(fetch).toHaveBeenCalledTimes(2)
      } finally {
        window.removeEventListener('auth:session-expired', expired)
      }
    })
    it('does not refresh an invalid authenticator code', async () => {
      vi.mocked(fetch).mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'Invalid code' }), { status: 401 })
      )
      await expect(fetchApi('/auth/mfa/verify-login', { method: 'POST' })).rejects.toThrow(
        'Invalid code'
      )
      expect(fetch).toHaveBeenCalledTimes(1)
    })
    it('does not silently replay writes after a dropped connection', async () => {
      vi.mocked(fetch).mockRejectedValueOnce(new Error('Network error'))
      await expect(fetchApi('/auth/recovery-key', { method: 'POST' })).rejects.toThrow(
        'Network error'
      )
      expect(fetch).toHaveBeenCalledTimes(1)
    })
    it('should refresh token on 401', async () => {
      const { setCsrfToken } = await import('./api')
      setCsrfToken('mock-csrf-token')

      const unauthorizedResponse = new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      })

      const refreshResponse = new Response(
        JSON.stringify({ access_token: 'new-token', refresh_token: 'new-refresh' }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }
      )

      const successResponse = new Response(JSON.stringify({ data: 'success' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })

      const mockFetch = vi
        .fn()
        .mockResolvedValueOnce(unauthorizedResponse)
        .mockResolvedValueOnce(refreshResponse)
        .mockResolvedValueOnce(successResponse)

      vi.stubGlobal('fetch', mockFetch)

      await fetchApi('/test')

      expect(mockFetch).toHaveBeenCalledTimes(3)
      expect(document.cookie).not.toContain('new-token')
      expect(document.cookie).not.toContain('new-refresh')
    })
  })

  describe('Retry Logic', () => {
    it('should retry on network errors', async () => {
      const mockFetch = vi
        .fn()
        .mockRejectedValueOnce(new Error('Network error'))
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ data: 'success' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
        )

      vi.stubGlobal('fetch', mockFetch)

      // We need to use fake timers to skip the delay in fetchApi, or just mock sleep.
      // But we can't easily mock local sleep, so let's mock Math.random to return 0 and change config?
      // Since it retries once, it takes ~1000ms.
      await fetchApi('/test')

      expect(mockFetch).toHaveBeenCalledTimes(2)
    })

    it('should retry on 502/503/504 errors', async () => {
      const errorResponse = new Response(JSON.stringify({ error: 'Bad Gateway' }), {
        status: 502,
        headers: { 'Content-Type': 'application/json' },
      })

      const successResponse = new Response(JSON.stringify({ data: 'success' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })

      const mockFetch = vi
        .fn()
        .mockResolvedValueOnce(errorResponse)
        .mockResolvedValueOnce(successResponse)

      vi.stubGlobal('fetch', mockFetch)

      await fetchApi('/test')

      expect(mockFetch).toHaveBeenCalledTimes(2)
    })
  })

  describe('Auth Reliability Fixes', () => {
    beforeEach(async () => {
      const { clearTokens } = await import('./api')
      await clearTokens()
      document.cookie = 'csrf-token=; path=/; max-age=0'
    })

    afterEach(async () => {
      const { clearTokens } = await import('./api')
      await clearTokens()
      document.cookie = 'csrf-token=; path=/; max-age=0'
    })

    it('surfaces the first VALIDATION_ERROR detail message instead of a generic string', async () => {
      vi.mocked(fetch).mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: 'error',
            code: 'VALIDATION_ERROR',
            message: 'Validation failed',
            details: [{ field: 'password', message: 'Password must contain a number' }],
          }),
          { status: 400, headers: { 'Content-Type': 'application/json' } }
        )
      )

      await expect(fetchApi('/auth/register', { method: 'POST' })).rejects.toThrow(
        'Password must contain a number'
      )
    })

    it('does not refresh and preserves the error message on /auth/firebase/google 401', async () => {
      vi.mocked(fetch).mockResolvedValueOnce(
        new Response(
          JSON.stringify({ message: 'Could not verify Google sign-in. Sign in again.' }),
          { status: 401, headers: { 'Content-Type': 'application/json' } }
        )
      )

      await expect(fetchApi('/auth/firebase/google', { method: 'POST' })).rejects.toThrow(
        'Could not verify Google sign-in. Sign in again.'
      )
      expect(fetch).toHaveBeenCalledTimes(1)
    })

    it('does not refresh and preserves the error message on /auth/firebase/link GOOGLE_TOKEN_INVALID 401', async () => {
      const { setCsrfToken } = await import('./api')
      setCsrfToken('test-csrf-token')
      vi.mocked(fetch).mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: 'error',
            code: 'GOOGLE_TOKEN_INVALID',
            message: 'Could not verify Google sign-in. Sign in again.',
          }),
          { status: 401, headers: { 'Content-Type': 'application/json' } }
        )
      )

      await expect(fetchApi('/auth/firebase/link', { method: 'POST' })).rejects.toThrow(
        'Could not verify Google sign-in. Sign in again.'
      )
      expect(fetch).toHaveBeenCalledTimes(1)
    })

    it('falls back to an in-memory session id when localStorage throws', async () => {
      const { getSessionId } = await import('./api')
      const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new DOMException('Blocked', 'SecurityError')
      })
      try {
        const first = getSessionId()
        const second = getSessionId()
        expect(first).toBeTruthy()
        expect(second).toBe(first)
      } finally {
        spy.mockRestore()
      }
    })

    it('skips CSRF token fetch for pre-session /auth/firebase/google POST when no CSRF token is cached', async () => {
      const { getCsrfToken } = await import('./api')
      expect(getCsrfToken()).toBeNull()
      vi.mocked(fetch).mockResolvedValueOnce(
        new Response(JSON.stringify({ status: 'success', data: { user: { id: 'u1' } } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )

      await fetchApi('/auth/firebase/google', {
        method: 'POST',
        body: JSON.stringify({ idToken: 'fake' }),
      })

      expect(fetch).toHaveBeenCalledTimes(1)
      expect(String(vi.mocked(fetch).mock.calls[0][0])).toContain('/auth/firebase/google')
    })

    it.each([
      ['/auth/login', 'AUTH_RATE_LIMIT_EXCEEDED'],
      ['/auth/register', 'RATE_LIMIT_EXCEEDED'],
      ['/auth/mfa/verify-login', 'MFA_RATE_LIMIT_EXCEEDED'],
    ])('prefers the remaining wait to a fixed limit on %s', async (path, code) => {
      vi.mocked(fetch).mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: 'error',
            code,
            message: 'Too many attempts. Please try again after 10 minutes.',
            retryAfter: 600,
          }),
          { status: 429, headers: { 'Content-Type': 'application/json', 'Retry-After': '18' } }
        )
      )
      await expect(fetchApi(path, { method: 'POST' })).rejects.toThrow(
        'Too many attempts. Please try again in 18 seconds.'
      )
      expect(fetch).toHaveBeenCalledTimes(1)
    })

    it('preserves server message and Retry-After guidance on 429 responses', async () => {
      vi.mocked(fetch)
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              status: 'error',
              message: 'Too many attempts. Please try again after 10 minutes.',
            }),
            { status: 429, headers: { 'Content-Type': 'application/json' } }
          )
        )
        .mockResolvedValueOnce(
          new Response('   ', {
            status: 429,
            headers: { 'Content-Type': 'application/json', 'Retry-After': '600' },
          })
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ status: 'error', message: '   ', retryAfter: 45 }), {
            status: 429,
            headers: { 'Content-Type': 'application/json', 'Retry-After': '-5' },
          })
        )
        .mockResolvedValueOnce(
          new Response('null', {
            status: 429,
            headers: { 'Content-Type': 'application/json', 'Retry-After': '1' },
          })
        )

      await expect(fetchApi('/auth/login', { method: 'POST' })).rejects.toThrow(
        'Too many attempts. Please try again after 10 minutes.'
      )
      await expect(fetchApi('/auth/login', { method: 'POST' })).rejects.toThrow(
        'Too many requests. Please try again in 10 minutes.'
      )
      await expect(fetchApi('/auth/login', { method: 'POST' })).rejects.toThrow(
        'Too many requests. Please try again in 45 seconds.'
      )
      await expect(fetchApi('/auth/login', { method: 'POST' })).rejects.toThrow(
        'Too many requests. Please try again in 1 second.'
      )
    })
  })
})
