import rateLimit, { ipKeyGenerator } from 'express-rate-limit'
import { Request, RequestHandler, Response } from 'express'
import { getClientIp, getClientIpKey } from '../utils/clientIp'

// Extend Express Request type for rate limit
declare global {
  namespace Express {
    interface Request {
      rateLimit?: {
        limit: number
        current: number
        remaining: number
        resetTime?: Date
      }
    }
  }
}

// MFA-specific rate limiting (stricter to prevent brute force of 2FA codes)
const mfaWindowMs = parseInt(process.env.RATE_LIMIT_MFA_WINDOW_MS ?? '300000', 10) // 5 minutes
export const mfaRateLimit = rateLimit({
  windowMs: mfaWindowMs,
  max: parseInt(process.env.RATE_LIMIT_MFA_MAX ?? '3', 10),
  message: {
    status: 'error',
    message: 'Too many MFA attempts. Please wait before trying again.',
    code: 'MFA_RATE_LIMIT_EXCEEDED',
  },
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: req => getClientIpKey(req),
  validate: { xForwardedForHeader: false },
  handler: (req, res) => {
    res.status(429).json({
      status: 'error',
      message: 'Too many MFA attempts. Please wait before trying again.',
      code: 'MFA_RATE_LIMIT_EXCEEDED',
      retryAfter: Math.max(1, Math.ceil(mfaWindowMs / 1000)),
    })
  },
})

// Rate limiting configurations
const authWindowMs = parseInt(process.env.RATE_LIMIT_AUTH_WINDOW_MS ?? '900000', 10) // 15 minutes
const authAttemptLimit = rateLimit({
  windowMs: authWindowMs,
  max: parseInt(process.env.RATE_LIMIT_AUTH_MAX ?? '5', 10),
  message: {
    status: 'error',
    message: 'Too many authentication attempts, please try again later.',
    code: 'AUTH_RATE_LIMIT_EXCEEDED',
  },
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: req => getClientIpKey(req),
  validate: { xForwardedForHeader: false },
  handler: (req: Request, res: Response) => {
    res.status(429).json({
      status: 'error',
      message: 'Too many authentication attempts, please try again later.',
      code: 'AUTH_RATE_LIMIT_EXCEEDED',
      retryAfter: Math.max(1, Math.ceil(authWindowMs / 1000)),
    })
  },
})

// A navigation can close an in-flight profile request. Keep those reads out of
// the failed sign-in counter, including when multiple students share an IP.
const accountReadLimit = rateLimit({
  windowMs: 60_000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: req => getClientIpKey(req),
  validate: { xForwardedForHeader: false },
  message: {
    status: 'error',
    code: 'ACCOUNT_READ_RATE_LIMIT_EXCEEDED',
    message: 'Too many account requests. Please try again in a minute.',
  },
})

const authAttemptPosts = new Set([
  '/login',
  '/register',
  '/firebase/google',
  '/firebase/login',
  '/demo-login',
  '/refresh',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
  '/mfa/verify-login',
])

export const isAuthAttemptRequest = (req: Pick<Request, 'method' | 'path'>): boolean => {
  const path = (req.path.replace(/\/+$/, '') || '/').toLowerCase()
  const method = req.method.toUpperCase()
  if (method === 'POST') return authAttemptPosts.has(path)
  if (method === 'GET' || method === 'HEAD') return /^\/verify-email\/[^/]+$/.test(path)
  return false
}

export const authRateLimit: RequestHandler = (req, res, next) => {
  return (isAuthAttemptRequest(req) ? authAttemptLimit : accountReadLimit)(req, res, next)
}

export const adminRateLimit = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_ADMIN_WINDOW_MS ?? '900000', 10), // 15 minutes
  max: parseInt(process.env.RATE_LIMIT_ADMIN_MAX ?? '30', 10),
  message: {
    status: 'error',
    message: 'Too many admin requests, please try again later.',
    code: 'ADMIN_RATE_LIMIT_EXCEEDED',
  },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: req => getClientIpKey(req),
  validate: { xForwardedForHeader: false },
})

export const csrfRateLimit = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_CSRF_WINDOW_MS ?? '60000', 10), // 1 minute
  max: parseInt(process.env.RATE_LIMIT_CSRF_MAX ?? '10', 10),
  keyGenerator: req => {
    const sessionId = req.headers['x-session-id']
    // Keep session-scoped keying until LEARNINGHUB_PROXY_SECRET is configured on both Pages and Render
    // so visitors behind Cloudflare egress IPs are not capped at 10 CSRF fetches/min globally.
    return typeof sessionId === 'string' && sessionId.trim().length > 0
      ? `csrf:${sessionId.trim().slice(0, 64)}`
      : ipKeyGenerator(getClientIp(req))
  },
  message: {
    status: 'error',
    message: 'Too many CSRF token requests, please try again later.',
    code: 'CSRF_RATE_LIMIT_EXCEEDED',
  },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false, keyGeneratorIpFallback: false },
})

// CORS configuration — supports comma-separated origins and dynamic LAN IP detection
const parseOrigins = (envValue: string | undefined) => {
  return (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
    if (!origin) return callback(null, true)
    if (process.env.NODE_ENV !== 'production') {
      try {
        const parsed = new URL(origin)
        const host = parsed.hostname
        if (
          (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
          (host === 'localhost' ||
            host === '127.0.0.1' ||
            /^(10\.\d{1,3}|192\.168|172\.(1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}$/.test(host))
        ) {
          return callback(null, true)
        }
      } catch {
        return callback(null, false)
      }
    }
    const defaultOrigins =
      'http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173'
    const list = (envValue ?? defaultOrigins)
      .split(',')
      .map(o => o.trim())
      .filter(o => Boolean(o) && o !== '*')
    // Never reflect arbitrary origins via wildcard '*' when credentials: true is enabled.
    if (list.includes(origin)) {
      return callback(null, true)
    }
    callback(null, false)
  }
}

export const corsOptions = {
  origin: parseOrigins(process.env.CORS_ORIGIN),
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: [
    'Content-Type',
    'Authorization',
    'X-Requested-With',
    'Accept',
    'X-Request-ID',
    'X-Session-ID',
    'X-Auth-Session-ID',
    'X-User-Session-ID',
    'X-CSRF-Token',
  ],
  credentials: true,
  exposedHeaders: ['Retry-After'],
  maxAge: 86400, // 24 hours
  preflightContinue: false,
  optionsSuccessStatus: 204,
}

// Helmet configuration — single source of truth for production-grade CSP
export const helmetConfig = {
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      // In production, inline scripts MUST use nonces or be external.
      // 'unsafe-inline' is ONLY allowed in development for HMR.
      scriptSrc: [
        "'self'",
        ...(process.env.NODE_ENV === 'development' ? ["'unsafe-inline'", "'unsafe-eval'"] : []),
        'https://*.googletagmanager.com',
      ],
      ...(process.env.NODE_ENV === 'development' ? { scriptSrcAttr: ["'unsafe-inline'"] } : {}),
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      imgSrc: ["'self'", 'data:', 'https:', 'blob:'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
      connectSrc: [
        "'self'",
        'https:',
        'https://*.google-analytics.com',
        'ws:',
        'wss:',
        ...(process.env.NODE_ENV === 'development'
          ? ['http://localhost:*', 'ws://localhost:*']
          : []),
      ],
      frameSrc: ["'self'"],
      mediaSrc: ["'self'"],
      frameAncestors: ["'none'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      ...(process.env.NODE_ENV === 'production' ? { upgradeInsecureRequests: [] } : {}),
    },
  },
  crossOriginEmbedderPolicy: false,
  crossOriginOpenerPolicy: { policy: 'same-origin' as const },
  crossOriginResourcePolicy: { policy: 'cross-origin' as const },
  dnsPrefetchControl: { allow: false },
  hsts: {
    maxAge: 31536000,
    includeSubDomains: true,
    preload: true,
  },
  noSniff: true,
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' as const },
}

export const PERMISSIONS_POLICY_HEADER =
  'camera=(self), microphone=(self), geolocation=(), payment=(), usb=(), accelerometer=(), gyroscope=(), magnetometer=()'

// JWT configuration — FAILS if secrets are not set (no insecure defaults)
const getEnvOrThrow = (envVar: string, hint: string): string => {
  // eslint-disable-next-line security/detect-object-injection
  const value = process.env[envVar]
  if (!value || value.length < 32) {
    throw new Error(`${envVar} must be set and at least 32 characters long. ${hint}`)
  }
  return value
}

export const jwtConfig = {
  accessSecret: getEnvOrThrow(
    'JWT_SECRET',
    "Generate with: node -e \"console.log(require('crypto').randomBytes(48).toString('hex'))\""
  ),
  refreshSecret: getEnvOrThrow(
    'JWT_REFRESH_SECRET',
    "Generate with: node -e \"console.log(require('crypto').randomBytes(48).toString('hex'))\""
  ),
  accessExpiresIn: process.env.JWT_ACCESS_EXPIRATION ?? '15m',
  refreshExpiresIn: process.env.JWT_REFRESH_EXPIRATION ?? '7d',
  algorithm: 'HS256' as const,
  issuer: 'learninghub',
  audience: 'learninghub-users',
}

const MAX_BLACKLIST_TTL_SECONDS = 366 * 86_400 // 366 days hard cap (matches 1y JWTs)

const getUnitSeconds = (unit: string): number | null => {
  switch (unit) {
    case 'ms':
    case 'msec':
    case 'msecs':
    case 'millisecond':
    case 'milliseconds':
      return 0.001
    case 's':
    case 'sec':
    case 'secs':
    case 'second':
    case 'seconds':
      return 1
    case 'm':
    case 'min':
    case 'mins':
    case 'minute':
    case 'minutes':
      return 60
    case 'h':
    case 'hr':
    case 'hrs':
    case 'hour':
    case 'hours':
      return 3600
    case 'd':
    case 'day':
    case 'days':
      return 86_400
    case 'w':
    case 'week':
    case 'weeks':
      return 604_800
    case 'y':
    case 'yr':
    case 'yrs':
    case 'year':
    case 'years':
      return 31_557_600 // 365.25 days (matches vercel/ms)
    default:
      return null
  }
}

export const parseDurationToSeconds = (
  raw: string | undefined,
  fallbackSeconds: number
): number => {
  if (typeof raw !== 'string') return fallbackSeconds
  const trimmed = raw.trim().toLowerCase()
  if (trimmed.length === 0 || trimmed.length > 64) return fallbackSeconds
  let i = 0
  while (i < trimmed.length) {
    const ch = trimmed.charCodeAt(i)
    if ((ch >= 48 && ch <= 57) || ch === 46) {
      i++
    } else {
      break
    }
  }
  const numPart = trimmed.slice(0, i)
  if (
    numPart.length === 0 ||
    numPart === '.' ||
    numPart.endsWith('.') ||
    numPart.indexOf('.') !== numPart.lastIndexOf('.')
  ) {
    return fallbackSeconds
  }
  const value = Number.parseFloat(numPart)
  if (!Number.isFinite(value) || value <= 0) return fallbackSeconds
  const unitRaw = trimmed.slice(i).trim()
  // Unitless numeric strings are interpreted as seconds (fail-safe vs ms).
  const unit = unitRaw.length > 0 ? unitRaw : 's'
  const unitSeconds = getUnitSeconds(unit)
  if (unitSeconds === null) return fallbackSeconds
  const seconds = Math.ceil(value * unitSeconds)
  if (!Number.isFinite(seconds) || seconds <= 0) return MAX_BLACKLIST_TTL_SECONDS
  return Math.min(MAX_BLACKLIST_TTL_SECONDS, seconds)
}

export const getUserBlacklistTtlSeconds = (minSeconds: number = 900): number => {
  const safeMin =
    minSeconds === Number.POSITIVE_INFINITY
      ? MAX_BLACKLIST_TTL_SECONDS
      : Number.isFinite(minSeconds) && minSeconds > 0
        ? Math.min(MAX_BLACKLIST_TTL_SECONDS, Math.ceil(minSeconds))
        : 900
  const accessTtlSeconds = parseDurationToSeconds(jwtConfig.accessExpiresIn, 900)
  return Math.max(safeMin, accessTtlSeconds)
}

if (process.env.NODE_ENV === 'production' && jwtConfig.accessSecret === jwtConfig.refreshSecret) {
  throw new Error('JWT_SECRET and JWT_REFRESH_SECRET must be distinct in production')
}

// Bcrypt configuration
export const bcryptConfig = {
  rounds: parseInt(process.env.BCRYPT_ROUNDS ?? '12', 10),
  minPasswordLength: 8,
  maxPasswordLength: 128,
}

// Password policy
export const passwordPolicy = {
  minLength: 8,
  maxLength: 128,
  requireUppercase: true,
  requireLowercase: true,
  requireNumbers: true,
  requireSpecialChars: true,
  specialChars: '!@#$%^&*()_+-=[]{}|;:,.<>?',
}

// Session configuration
export const sessionConfig = {
  maxSessionsPerUser: parseInt(process.env.MAX_SESSIONS_PER_USER ?? '5', 10),
  sessionTimeoutMinutes: 30,
  idleTimeoutMinutes: 15,
  absoluteTimeoutMinutes: 480, // 8 hours
}

// Validation for password strength
export const validatePasswordStrength = (
  password: string
): { valid: boolean; errors: string[] } => {
  const errors: string[] = []

  if (password.length < passwordPolicy.minLength) {
    errors.push(`Password must be at least ${passwordPolicy.minLength} characters long`)
  }

  if (password.length > passwordPolicy.maxLength) {
    errors.push(`Password must not exceed ${passwordPolicy.maxLength} characters`)
  }

  if (passwordPolicy.requireUppercase && !/[A-Z]/.test(password)) {
    errors.push('Password must contain at least one uppercase letter')
  }

  if (passwordPolicy.requireLowercase && !/[a-z]/.test(password)) {
    errors.push('Password must contain at least one lowercase letter')
  }

  if (passwordPolicy.requireNumbers && !/[0-9]/.test(password)) {
    errors.push('Password must contain at least one number')
  }

  // Align with Zod registerSchema/AuthPage.tsx: accept any non-alphanumeric symbol.
  if (passwordPolicy.requireSpecialChars && !/[^A-Za-z0-9]/.test(password)) {
    errors.push('Password must contain at least one special character')
  }

  // Check for common password patterns
  const commonPatterns = [
    'password',
    '123456',
    'qwerty',
    'abc123',
    'letmein',
    'welcome',
    'admin',
    'login',
    'master',
    'root',
  ]

  if (commonPatterns.some(pattern => password.toLowerCase().includes(pattern))) {
    errors.push('Password contains common patterns that are easily guessed')
  }

  return {
    valid: errors.length === 0,
    errors,
  }
}

// Sanitize input to prevent injection attacks
// NOTE: SQL injection is handled by Prisma's parameterized queries.
// XSS prevention relies on: (1) CSP headers in securityMiddleware,
// (2) removal of event handlers (on\w+=) and javascript: protocol,
// (3) frontend rendering escaping, and (4) skipping sanitization
// for code/content fields where HTML entities are legitimate.
//
// This function is a defense-in-depth measure, NOT the primary protection against XSS.
// HTML entity removal (hex &#x... and decimal &#... patterns) is intentional — while
// these could be used for obfuscation, stripping them prevents encoded payloads from
// reaching template engines. Fields that legitimately contain HTML entities (code blocks,
// math formulas, etc.) should be excluded via SKIP_FIELDS in sanitizeMiddleware.ts.
// Input length is capped at 1MB via .slice() to prevent memory exhaustion.
export const sanitizeInput = (input: string): string => {
  return input
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '') // Remove null bytes and control chars (keep tab/newline)
    .replace(/javascript\s*:/gi, '') // Remove javascript: protocol
    .replace(/vbscript\s*:/gi, '')
    .replace(/data\s*:\s*text\/html/gi, '')
    .replace(/\bon\w+\s*=/gi, '') // Remove event handlers like onclick= without mangling words ending in "on"
    .replace(/&#x[0-9a-fA-F]+;/g, '') // Remove hex HTML entities
    .replace(/&#\d+;/g, '') // Remove decimal HTML entities
    .replace(/<script\b[^>]*>([\s\S]*?)<\/script>/gi, '')
    .replace(/<iframe\b[^>]*>([\s\S]*?)<\/iframe>/gi, '')
    .trim()
    .slice(0, 1_000_000) // Match expanded max allowed by Zod and content-heavy fields
}

// Generate secure random token
export const generateSecureToken = (length: number = 32): string => {
  return require('crypto').randomBytes(length).toString('hex')
}
