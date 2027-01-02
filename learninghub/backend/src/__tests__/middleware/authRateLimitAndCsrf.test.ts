import type { NextFunction, Request, Response } from 'express'
import { isAuthAttemptRequest } from '../../config/security'
import { csrfProtection } from '../../middleware/csrfMiddleware'

const makeReq = (overrides: Partial<Request>): Request =>
  ({
    method: 'POST',
    path: '/login',
    originalUrl: '/api/v1/auth/login',
    headers: {},
    ...overrides,
  }) as unknown as Request

const makeRes = () => {
  const res = {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
  }
  return res as unknown as Response
}

describe('isAuthAttemptRequest', () => {
  it.each([
    ['POST', '/login'],
    ['POST', '/LOGIN'],
    ['POST', '/login/'],
    ['POST', '/register'],
    ['POST', '/firebase/google'],
    ['POST', '/firebase/login'],
    ['POST', '/demo-login'],
    ['POST', '/refresh'],
    ['POST', '/forgot-password'],
    ['POST', '/reset-password'],
    ['POST', '/verify-email'],
    ['POST', '/mfa/verify-login'],
    ['GET', '/verify-email/abc123'],
    ['HEAD', '/verify-email/abc123'],
  ])('classifies %s %s as an auth attempt', (method, path) => {
    expect(isAuthAttemptRequest({ method, path })).toBe(true)
  })

  it.each([
    ['GET', '/me'],
    ['GET', '/firebase/config'],
    ['GET', '/preferences'],
    ['PUT', '/preferences'],
    ['POST', '/logout'],
    ['DELETE', '/delete-account'],
    ['POST', '/firebase/link'],
    ['POST', '/change-password'],
    ['POST', '/mfa/disable'],
    ['DELETE', '/account'],
  ])('excludes %s %s from the unauthenticated login lockout bucket', (method, path) => {
    expect(isAuthAttemptRequest({ method, path })).toBe(false)
  })
})

describe('csrfProtection pre-auth Firebase Google exemption', () => {
  it('allows pre-session JSON POST /api/v1/auth/firebase/google and /firebase/login without X-CSRF-Token', async () => {
    for (const [originalUrl, path] of [
      ['/api/v1/auth/firebase/google', '/firebase/google'],
      ['/api/v1/auth/firebase/login', '/firebase/login'],
    ]) {
      const req = makeReq({
        method: 'POST',
        originalUrl,
        path,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      })
      const res = makeRes()
      const next = jest.fn() as NextFunction

      await csrfProtection(req, res, next)

      expect(next).toHaveBeenCalledTimes(1)
      expect(res.status).not.toHaveBeenCalled()
    }
  })

  it('rejects form-encoded POST /api/v1/auth/firebase/google and /firebase/login without X-CSRF-Token (login-CSRF guard)', async () => {
    for (const [originalUrl, path] of [
      ['/api/v1/auth/firebase/google', '/firebase/google'],
      ['/api/v1/auth/firebase/login', '/firebase/login'],
    ]) {
      const req = makeReq({
        method: 'POST',
        originalUrl,
        path,
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
      })
      const res = makeRes()
      const next = jest.fn() as NextFunction

      await csrfProtection(req, res, next)

      expect(next).not.toHaveBeenCalled()
      expect(res.status).toHaveBeenCalledWith(403)
    }
  })

  it('still rejects POST /api/v1/auth/firebase/link, /logout, and /refresh without CSRF token', async () => {
    for (const originalUrl of [
      '/api/v1/auth/firebase/link',
      '/api/v1/auth/logout',
      '/api/v1/auth/refresh',
    ]) {
      const req = makeReq({ method: 'POST', originalUrl })
      const res = makeRes()
      const next = jest.fn() as NextFunction

      await csrfProtection(req, res, next)

      expect(next).not.toHaveBeenCalled()
      expect(res.status).toHaveBeenCalledWith(403)
    }
  })
})
