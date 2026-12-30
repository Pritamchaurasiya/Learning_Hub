import { Response, Request } from 'express'
import { parseDurationToSeconds } from '../config/security'

export const parseCookies = (cookieHeader: string | undefined): Record<string, string> => {
  const result: Record<string, string> = Object.create(null)
  if (!cookieHeader) return result
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=')
    if (idx !== -1) {
      const name = part.substring(0, idx).trim()
      const rawValue = part.substring(idx + 1).trim()
      if (!name || name === '__proto__' || name === 'constructor' || name === 'prototype') continue
      try {
        result[name] = decodeURIComponent(rawValue)
      } catch {
        result[name] = rawValue
      }
    }
  }
  return result
}

export const cookieMiddleware = (req: Request, _res: Response, next: () => void): void => {
  req.cookies = parseCookies(req.headers.cookie)
  next()
}

// Cookie paths should be configurable via environment
const COOKIE_PATH = process.env.COOKIE_PATH || '/'
const COOKIE_AUTH_PATH = process.env.COOKIE_AUTH_PATH || '/api/v1/auth'

const rawSameSite = (process.env.COOKIE_SAMESITE || process.env.COOKIE_SAME_SITE || 'lax')
  .trim()
  .toLowerCase()
const COOKIE_SAMESITE: 'lax' | 'strict' | 'none' =
  rawSameSite === 'strict' || rawSameSite === 'none' ? rawSameSite : 'lax'
const COOKIE_DOMAIN = process.env.COOKIE_DOMAIN?.trim() || undefined

const COOKIE_ACCESS = {
  name: 'access_token',
  path: COOKIE_PATH,
  sameSite: COOKIE_SAMESITE,
}

const COOKIE_REFRESH = {
  name: 'refresh_token',
  path: COOKIE_AUTH_PATH,
  sameSite: COOKIE_SAMESITE,
}

const getAccessCookieMaxAgeMs = (): number =>
  parseDurationToSeconds(process.env.JWT_ACCESS_EXPIRATION ?? '15m', 900) * 1000

const getRefreshCookieMaxAgeMs = (): number =>
  parseDurationToSeconds(process.env.JWT_REFRESH_EXPIRATION ?? '7d', 7 * 86_400) * 1000

/**
 * Determine if we should use secure cookies.
 * In production: always secure.
 * In development: secure only behind HTTPS (X-Forwarded-Proto / req.secure).
 * NOTE: `Secure=false` on plain-http dev is intentional — otherwise browsers
 * silently drop the cookie and local auth breaks. Production must terminate
 * TLS at the proxy with `trust proxy` restricted to known proxy IPs (see server.ts).
 */
const getSecureFlag = (req: Request): boolean => {
  if (process.env.NODE_ENV === 'production') return true
  // Check X-Forwarded-Proto header (set by reverse proxy)
  const forwardedProto = req.headers?.['x-forwarded-proto']
  if (forwardedProto === 'https') return true
  // Check Express's req.secure (works when trust proxy is enabled)
  return req.secure === true
}

export const setAuthCookies = (
  res: Response,
  tokens: { accessToken: string; refreshToken: string },
  req?: Request
): void => {
  const isSecure =
    COOKIE_SAMESITE === 'none' || (req ? getSecureFlag(req) : process.env.NODE_ENV === 'production')
  const domainOpt = COOKIE_DOMAIN ? { domain: COOKIE_DOMAIN } : {}

  res.cookie(COOKIE_ACCESS.name, tokens.accessToken, {
    httpOnly: true,
    secure: isSecure,
    sameSite: COOKIE_ACCESS.sameSite,
    path: COOKIE_ACCESS.path,
    maxAge: getAccessCookieMaxAgeMs(),
    ...domainOpt,
  })

  res.cookie(COOKIE_REFRESH.name, tokens.refreshToken, {
    httpOnly: true,
    secure: isSecure,
    sameSite: COOKIE_REFRESH.sameSite,
    path: COOKIE_REFRESH.path,
    maxAge: getRefreshCookieMaxAgeMs(),
    ...domainOpt,
  })
}

export const clearAuthCookies = (res: Response, req?: Request): void => {
  const isSecure =
    COOKIE_SAMESITE === 'none' || (req ? getSecureFlag(req) : process.env.NODE_ENV === 'production')
  const domainOpt = COOKIE_DOMAIN ? { domain: COOKIE_DOMAIN } : {}
  // NOTE: clearCookie attributes must match the attributes used in setAuthCookies
  // (path + sameSite + secure + httpOnly), otherwise browsers keep the original
  // httpOnly cookie and logout appears to succeed while the session cookie survives.
  res.clearCookie('__Secure-lh_studio', {
    httpOnly: true,
    secure: true,
    sameSite: 'strict',
    path: '/api/studio',
  })
  res.clearCookie(COOKIE_ACCESS.name, {
    httpOnly: true,
    path: COOKIE_ACCESS.path,
    secure: isSecure,
    sameSite: COOKIE_ACCESS.sameSite,
    ...domainOpt,
  })
  res.clearCookie(COOKIE_REFRESH.name, {
    httpOnly: true,
    path: COOKIE_REFRESH.path,
    secure: isSecure,
    sameSite: COOKIE_REFRESH.sameSite,
    ...domainOpt,
  })
}

export const getRefreshTokenFromCookie = (req: Request): string | undefined => {
  return req.cookies?.[COOKIE_REFRESH.name]
}

export const getAccessTokenFromCookie = (req: Request): string | undefined => {
  return req.cookies?.[COOKIE_ACCESS.name]
}
