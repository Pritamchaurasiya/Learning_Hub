import { describe, expect, it } from 'vitest'
import worker, { normalizeApiPath } from './index'
import {
  DEFAULT_ALLOWED_ORIGINS,
  applyHeadersWithVary,
  getAllowedOrigins,
  getCORSHeaders,
} from './utils/security'
import { handleAI } from './routes/ai'
import type { Env, ExecutionContext } from './types'

describe('normalizeApiPath', () => {
  it('keeps bare Worker routes unchanged', () => {
    expect(normalizeApiPath('/tests')).toBe('/tests')
    expect(normalizeApiPath('/tests/abc/start')).toBe('/tests/abc/start')
  })

  it('strips the production /api/v1 prefix', () => {
    expect(normalizeApiPath('/api/v1')).toBe('/')
    expect(normalizeApiPath('/api/v1/health')).toBe('/health')
    expect(normalizeApiPath('/api/v1/tests/abc/submit')).toBe('/tests/abc/submit')
  })
})

describe('Worker CORS alignment', () => {
  const prodEnv = {
    ENVIRONMENT: 'production',
    JWT_SECRET: 'test-secret',
  } as unknown as Env
  const ctx = {} as ExecutionContext

  it('includes session headers, Retry-After, and Vary: Origin for trusted origins and omits ACAO/ACAC for untrusted or wildcard origins', () => {
    const allowed = getCORSHeaders(DEFAULT_ALLOWED_ORIGINS, 'https://learninghub-385.pages.dev')
    expect(allowed['Access-Control-Allow-Origin']).toBe('https://learninghub-385.pages.dev')
    expect(allowed['Access-Control-Allow-Credentials']).toBe('true')
    expect(allowed['Access-Control-Allow-Headers']).toContain('X-Auth-Session-ID')
    expect(allowed['Access-Control-Allow-Headers']).toContain('X-User-Session-ID')
    expect(allowed['Access-Control-Allow-Headers']).toContain('X-CSRF-Token')
    expect(allowed['Access-Control-Allow-Headers']).toContain('X-Session-ID')
    expect(allowed['Access-Control-Expose-Headers']).toBe('Retry-After')
    expect(allowed.Vary).toBe('Origin')

    const untrusted = getCORSHeaders(DEFAULT_ALLOWED_ORIGINS, 'https://evil.example')
    expect(untrusted['Access-Control-Allow-Origin']).toBeUndefined()
    expect(untrusted['Access-Control-Allow-Credentials']).toBeUndefined()
    expect(untrusted.Vary).toBe('Origin')

    const wildcard = getCORSHeaders(['*'], 'https://evil.example')
    expect(wildcard['Access-Control-Allow-Origin']).toBeUndefined()
    expect(wildcard['Access-Control-Allow-Credentials']).toBeUndefined()

    const prodOrigins = getAllowedOrigins({ ENVIRONMENT: 'production' })
    expect(prodOrigins).not.toContain('http://localhost:3000')
    expect(prodOrigins).not.toContain('http://127.0.0.1:5173')
    expect(prodOrigins).toContain('https://learninghub-385.pages.dev')
  })

  it('preserves existing Vary tokens when merging CORS headers', () => {
    const headers = new Headers({ Vary: 'Accept-Encoding' })
    applyHeadersWithVary(headers, {
      'Access-Control-Allow-Origin': 'https://learninghub-385.pages.dev',
      Vary: 'Origin',
    })
    expect(headers.get('Vary')).toBe('Accept-Encoding, Origin')
  })

  it('applies aligned CORS headers on OPTIONS, /csrf-token, and 429 rate-limit responses', async () => {
    const preflight = await worker.fetch(
      new Request('https://api.example/api/v1/auth/login', {
        method: 'OPTIONS',
        headers: { Origin: 'https://learninghub-385.pages.dev' },
      }),
      prodEnv,
      ctx
    )
    expect(preflight.status).toBe(204)
    expect(preflight.headers.get('Access-Control-Allow-Headers')).toContain('X-Auth-Session-ID')
    expect(preflight.headers.get('Vary')).toBe('Origin')

    const badPreflight = await worker.fetch(
      new Request('https://api.example/api/v1/auth/login', {
        method: 'OPTIONS',
        headers: { Origin: 'https://evil.example' },
      }),
      prodEnv,
      ctx
    )
    expect(badPreflight.status).toBe(204)
    expect(badPreflight.headers.get('Access-Control-Allow-Origin')).toBeNull()
    expect(badPreflight.headers.get('Vary')).toBe('Origin')

    const csrf = await worker.fetch(
      new Request('https://api.example/api/v1/csrf-token', {
        method: 'GET',
        headers: { Origin: 'https://learninghub-385.pages.dev' },
      }),
      prodEnv,
      ctx
    )
    expect(csrf.status).toBe(200)
    expect(csrf.headers.get('Access-Control-Allow-Origin')).toBe(
      'https://learninghub-385.pages.dev'
    )
    expect(csrf.headers.get('Access-Control-Allow-Headers')).toContain('X-CSRF-Token')
    expect(csrf.headers.get('Access-Control-Expose-Headers')).toBe('Retry-After')
    expect(csrf.headers.get('Vary')).toBe('Origin')
    expect(csrf.headers.get('Set-Cookie')).toContain('csrf-token=')

    const limitedEnv = {
      ...prodEnv,
      LEARNINGHUB_KV: {
        get: async () =>
          JSON.stringify({ count: 999, resetTime: Math.floor(Date.now() / 1000) + 60 }),
        put: async () => {},
      },
    } as unknown as Env
    const limited = await worker.fetch(
      new Request('https://api.example/api/v1/auth/login', {
        method: 'POST',
        headers: {
          Origin: 'https://learninghub-385.pages.dev',
          'CF-Connecting-IP': '203.0.113.1',
        },
      }),
      limitedEnv,
      ctx
    )
    expect(limited.status).toBe(429)
    expect(limited.headers.get('Access-Control-Allow-Origin')).toBe(
      'https://learninghub-385.pages.dev'
    )
    expect(limited.headers.get('Access-Control-Expose-Headers')).toBe('Retry-After')
    expect(limited.headers.get('Retry-After')).toBeTruthy()
    expect(limited.headers.get('Vary')).toBe('Origin')
  })

  it('returns non-wildcard CORS headers on handleAI OPTIONS even when HUGGINGFACE_API_KEY is unset', async () => {
    const trusted = await handleAI(
      new Request('https://api.example/ai/analyze', {
        method: 'OPTIONS',
        headers: { Origin: 'https://learninghub-385.pages.dev' },
      }),
      prodEnv
    )
    expect(trusted.status).toBe(204)
    expect(trusted.headers.get('Access-Control-Allow-Origin')).toBe(
      'https://learninghub-385.pages.dev'
    )
    expect(trusted.headers.get('Access-Control-Allow-Headers')).toContain('X-Auth-Session-ID')
    expect(trusted.headers.get('Access-Control-Expose-Headers')).toBe('Retry-After')
    expect(trusted.headers.get('Access-Control-Allow-Credentials')).toBe('true')
    expect(trusted.headers.get('Vary')).toBe('Origin')

    const untrusted = await handleAI(
      new Request('https://api.example/ai/analyze', {
        method: 'OPTIONS',
        headers: { Origin: 'https://evil.example' },
      }),
      prodEnv
    )
    expect(untrusted.status).toBe(204)
    expect(untrusted.headers.get('Access-Control-Allow-Origin')).toBeNull()
    expect(untrusted.headers.get('Vary')).toBe('Origin')
  })
})
