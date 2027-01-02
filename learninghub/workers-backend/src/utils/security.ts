import bcrypt from 'bcryptjs'

const SALT_ROUNDS = 12

/**
 * Hash password using bcrypt (secure for production)
 * Replaces insecure SHA-256 implementation
 */
export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, SALT_ROUNDS)
}

/**
 * Verify password against bcrypt hash
 */
export async function verifyPassword(password: string, hashedPassword: string): Promise<boolean> {
  return bcrypt.compare(password, hashedPassword)
}

/**
 * Security headers for all responses
 * Adds protection against common web vulnerabilities
 */
export function getSecurityHeaders(): Record<string, string> {
  return {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'X-XSS-Protection': '1; mode=block',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy':
      'geolocation=(), microphone=(), camera=(), payment=(), usb=(), magnetometer=(), gyroscope=()',
    'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
  }
}

export const DEFAULT_PROD_ORIGINS = [
  'https://learninghub.app',
  'https://www.learninghub.app',
  'https://learninghub-385.pages.dev',
]

export const DEFAULT_DEV_ORIGINS = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]

export const DEFAULT_ALLOWED_ORIGINS = [...DEFAULT_PROD_ORIGINS, ...DEFAULT_DEV_ORIGINS]

export const DEFAULT_CORS_ALLOW_HEADERS =
  'Content-Type, Authorization, X-Request-ID, X-CSRF-Token, X-Session-ID, X-Auth-Session-ID, X-User-Session-ID'

/**
 * Resolve allowed origins strictly: never allow wildcard '*' with credentials,
 * and exclude localhost/127.0.0.1 origins in production.
 */
export function getAllowedOrigins(env?: { ENVIRONMENT?: string; CORS_ORIGIN?: string }): string[] {
  const configured = env?.CORS_ORIGIN?.split(',')
    .map(origin => origin.trim())
    .filter(origin => Boolean(origin) && origin !== '*')
  if (configured && configured.length > 0) {
    return configured
  }
  return env?.ENVIRONMENT === 'production'
    ? [...DEFAULT_PROD_ORIGINS]
    : [...DEFAULT_ALLOWED_ORIGINS]
}

/**
 * CORS headers - restrictive by default.
 * Omits Access-Control-Allow-Origin and Credentials when requestOrigin is absent or disallowed.
 */
export function getCORSHeaders(
  allowedOrigins: string[],
  requestOrigin: string | null
): Record<string, string> {
  const safeOrigins = allowedOrigins.filter(origin => Boolean(origin) && origin !== '*')
  if (!requestOrigin || !safeOrigins.includes(requestOrigin)) {
    return { Vary: 'Origin' }
  }

  return {
    'Access-Control-Allow-Origin': requestOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, PATCH, OPTIONS',
    'Access-Control-Allow-Headers': DEFAULT_CORS_ALLOW_HEADERS,
    'Access-Control-Expose-Headers': 'Retry-After',
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
}

/**
 * Apply CORS headers without clobbering existing Vary tokens.
 */
export function applyHeadersWithVary(target: Headers, corsHeaders: Record<string, string>): void {
  for (const [key, value] of Object.entries(corsHeaders)) {
    if (key.toLowerCase() === 'vary') {
      const existing = target.get('Vary')
      const tokens = new Set(
        [existing, value]
          .filter(Boolean)
          .flatMap(entry => (entry as string).split(','))
          .map(token => token.trim())
          .filter(Boolean)
      )
      target.set('Vary', Array.from(tokens).join(', '))
    } else {
      target.set(key, value)
    }
  }
}

/**
 * Sanitize string input to prevent XSS
 */
export function sanitizeInput(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')
    .replace(/\//g, '&#x2F;')
}

/**
 * Generate cryptographically secure random token
 */
export function generateSecureToken(length: number = 32): string {
  const array = new Uint8Array(length)
  crypto.getRandomValues(array)
  return Array.from(array, byte => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * Rate limit configuration by endpoint type
 */
export const RATE_LIMITS = {
  // Strict limits for auth endpoints
  auth: { requests: 5, window: 60 }, // 5 requests per minute
  // Standard limits for API
  api: { requests: 60, window: 60 }, // 60 requests per minute
  // Relaxed limits for read-only
  read: { requests: 120, window: 60 }, // 120 requests per minute
  // Strict for AI endpoints (costly)
  ai: { requests: 10, window: 60 }, // 10 requests per minute
} as const

export type RateLimitType = keyof typeof RATE_LIMITS
