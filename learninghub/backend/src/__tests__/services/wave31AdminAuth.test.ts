import { Request, Response } from 'express'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'

const mockInvalidateUserAccountStatus = jest.fn().mockResolvedValue(undefined)
const mockTrackFailedAuth = jest.fn().mockResolvedValue(undefined)

jest.mock('../../config/database', () => ({
  prisma: {},
}))
jest.mock('../../middleware/authMiddleware', () => ({
  invalidateUserAccountStatus: (...args: unknown[]) => mockInvalidateUserAccountStatus(...args),
}))
jest.mock('../../middleware/anomalyDetection', () => ({
  trackFailedAuth: (...args: unknown[]) => mockTrackFailedAuth(...args),
}))
jest.mock('../../services/MfaService')

import {
  adminLogin,
  adminRegister,
  disableAdminMfa,
  verifyMfa,
} from '../../controllers/adminAuthController'
import { AuthService } from '../../services/AuthService'
import { MfaService } from '../../services/MfaService'
import { cacheService } from '../../services/CacheService'
import { jwtConfig } from '../../config'
import { prisma } from '../../prismaClient'
import { generateRefreshToken, generateToken, verifyAccessToken } from '../../utils/auth'
import { setAuthCookies } from '../../utils/cookies'

function makeReqRes() {
  const req = {
    body: {},
    headers: {},
  } as unknown as Request
  const res = {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
    cookie: jest.fn().mockReturnThis(),
  } as unknown as Response
  return { req, res, next: jest.fn() }
}

describe('Wave 31 Admin Auth Hardening, Expiry & Token Verification', () => {
  const origAccessExp = jwtConfig.accessExpiresIn
  const origRefreshExp = jwtConfig.refreshExpiresIn

  beforeEach(() => {
    jest.resetAllMocks()
    jwtConfig.accessExpiresIn = origAccessExp
    jwtConfig.refreshExpiresIn = origRefreshExp
    process.env.ADMIN_SECRET = 'test-admin-secret-key-32charslong!!'

    ;(prisma.$transaction as jest.Mock).mockImplementation(async (arg: unknown) =>
      Array.isArray(arg) ? Promise.all(arg) : (arg as (tx: unknown) => unknown)(prisma)
    )
    ;(cacheService.get as jest.Mock).mockResolvedValue(null)
    ;(cacheService.setNX as jest.Mock).mockResolvedValue(true)
    ;(cacheService.incrementWithExpiry as jest.Mock).mockResolvedValue(1)
    ;(cacheService.delete as jest.Mock).mockResolvedValue(undefined)
    mockInvalidateUserAccountStatus.mockResolvedValue(undefined)
    mockTrackFailedAuth.mockResolvedValue(undefined)
  })

  afterAll(() => {
    jwtConfig.accessExpiresIn = origAccessExp
    jwtConfig.refreshExpiresIn = origRefreshExp
  })

  it('enforces numeric expiry and issuer/audience/algorithm in utils/auth and AuthService.verifyAccessToken', () => {
    jwtConfig.accessExpiresIn = '30m'
    jwtConfig.refreshExpiresIn = '10d'

    const access = generateToken('u-1', 'admin@example.com', 'ADMIN')
    const refresh = generateRefreshToken('u-1', 'admin@example.com', 'ADMIN')
    const decodedAccess = jwt.decode(access) as { exp: number; iat: number }
    const decodedRefresh = jwt.decode(refresh) as { exp: number; iat: number }
    expect(decodedAccess.exp - decodedAccess.iat).toBe(1800)
    expect(decodedRefresh.exp - decodedRefresh.iat).toBe(10 * 86_400)
    expect(verifyAccessToken(access).userId).toBe('u-1')

    const authSvc = new AuthService({} as never)
    expect(authSvc.verifyAccessToken(access).userId).toBe('u-1')

    // Reject admin_mfa token signed with accessSecret (both missing claims and type='admin_mfa').
    const mfaTokenNoClaims = jwt.sign(
      { userId: 'u-1', role: 'ADMIN', type: 'admin_mfa', jti: 'j1' },
      jwtConfig.accessSecret,
      { expiresIn: '5m', algorithm: jwtConfig.algorithm as jwt.Algorithm }
    )
    expect(() => authSvc.verifyAccessToken(mfaTokenNoClaims)).toThrow('Invalid token')

    const mfaTokenWithClaims = jwt.sign(
      { userId: 'u-1', role: 'ADMIN', type: 'admin_mfa', jti: 'j2' },
      jwtConfig.accessSecret,
      {
        expiresIn: '5m',
        algorithm: jwtConfig.algorithm as jwt.Algorithm,
        issuer: jwtConfig.issuer,
        audience: jwtConfig.audience,
      }
    )
    expect(() => authSvc.verifyAccessToken(mfaTokenWithClaims)).toThrow('Invalid token')

    const wrongIss = jwt.sign(
      { userId: 'u-1', email: 'a@b.com', role: 'ADMIN' },
      jwtConfig.accessSecret,
      {
        expiresIn: '5m',
        algorithm: jwtConfig.algorithm as jwt.Algorithm,
        issuer: 'evil',
        audience: jwtConfig.audience,
      }
    )
    expect(() => authSvc.verifyAccessToken(wrongIss)).toThrow('Invalid token')
  })

  it('derives cookie maxAge from jwtConfig snapshot instead of re-reading process.env', () => {
    jwtConfig.accessExpiresIn = '25m'
    jwtConfig.refreshExpiresIn = '3d'
    const prevAccess = process.env.JWT_ACCESS_EXPIRATION
    const prevRefresh = process.env.JWT_REFRESH_EXPIRATION
    process.env.JWT_ACCESS_EXPIRATION = '1m'
    process.env.JWT_REFRESH_EXPIRATION = '1h'
    try {
      const { res } = makeReqRes()
      setAuthCookies(res, { accessToken: 'a', refreshToken: 'r' })
      expect(res.cookie).toHaveBeenCalledWith(
        'access_token',
        'a',
        expect.objectContaining({ maxAge: 25 * 60 * 1000 })
      )
      expect(res.cookie).toHaveBeenCalledWith(
        'refresh_token',
        'r',
        expect.objectContaining({ maxAge: 3 * 86_400 * 1000 })
      )
    } finally {
      process.env.JWT_ACCESS_EXPIRATION = prevAccess
      process.env.JWT_REFRESH_EXPIRATION = prevRefresh
    }
  })

  it('resets expired lock atomically on invalid password and fails closed if valid login updateMany matches 0 rows', async () => {
    const hash = await bcrypt.hash('CorrectPass1!', 4)
    const expired = new Date(Date.now() - 5_000)
    ;(prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'adm-1',
      email: 'adm@example.com',
      password: hash,
      role: 'ADMIN',
      username: 'Adm',
      failedLogins: 5,
      lockedUntil: expired,
      mfaEnabled: false,
      deletedAt: null,
    })
    ;(prisma.user.updateMany as jest.Mock).mockResolvedValueOnce({ count: 1 })

    const bad = makeReqRes()
    bad.req.body = { email: 'adm@example.com', password: 'Wrong' }
    await adminLogin(bad.req, bad.res, bad.next)
    expect(bad.res.status).toHaveBeenCalledWith(401)
    expect(prisma.user.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: 'adm-1' }),
        data: { failedLogins: 1, lockedUntil: null },
      })
    )
    expect(mockInvalidateUserAccountStatus).not.toHaveBeenCalled()

    // Concurrent lock/delete between findUnique and updateMany on valid login must return 401 without cookies.
    ;(prisma.user.updateMany as jest.Mock).mockResolvedValueOnce({ count: 0 })
    const race = makeReqRes()
    race.req.body = { email: 'adm@example.com', password: 'CorrectPass1!' }
    await adminLogin(race.req, race.res, race.next)
    expect(race.res.status).toHaveBeenCalledWith(401)
    expect(race.res.cookie).not.toHaveBeenCalled()
    expect(prisma.refreshToken.create).not.toHaveBeenCalled()
  })

  it('rate-limits disableAdminMfa, trims token, rejects inactive accounts, and invalidates status on success', async () => {
    const locked = makeReqRes()
    locked.req.user = { userId: 'adm-1', email: 'adm@example.com', role: 'ADMIN' }
    locked.req.body = { token: '123456' }
    ;(prisma.user.findUnique as jest.Mock).mockResolvedValueOnce({
      deletedAt: null,
      lockedUntil: new Date(Date.now() + 60_000),
    })
    await disableAdminMfa(locked.req, locked.res, locked.next)
    expect(locked.res.status).toHaveBeenCalledWith(401)
    expect(MfaService.validateToken).not.toHaveBeenCalled()

    const rl = makeReqRes()
    rl.req.user = { userId: 'adm-1', email: 'adm@example.com', role: 'ADMIN' }
    rl.req.body = { token: '123456' }
    ;(prisma.user.findUnique as jest.Mock).mockResolvedValueOnce({
      deletedAt: null,
      lockedUntil: null,
    })
    ;(cacheService.incrementWithExpiry as jest.Mock).mockResolvedValueOnce(6)
    await disableAdminMfa(rl.req, rl.res, rl.next)
    expect(rl.res.status).toHaveBeenCalledWith(429)
    expect(MfaService.validateToken).not.toHaveBeenCalled()

    const ok = makeReqRes()
    ok.req.user = { userId: 'adm-1', email: 'adm@example.com', role: 'ADMIN' }
    ok.req.body = { token: ' 654321 ' }
    ;(prisma.user.findUnique as jest.Mock).mockResolvedValueOnce({
      deletedAt: null,
      lockedUntil: null,
    })
    ;(cacheService.incrementWithExpiry as jest.Mock).mockResolvedValueOnce(1)
    ;(MfaService.validateToken as jest.Mock).mockResolvedValueOnce(true)
    ;(prisma.user.update as jest.Mock).mockResolvedValueOnce({})
    await disableAdminMfa(ok.req, ok.res, ok.next)
    expect(ok.res.status).toHaveBeenCalledWith(200)
    expect(MfaService.validateToken).toHaveBeenCalledWith('adm-1', '654321')
    expect(cacheService.delete).toHaveBeenCalledWith('admin_mfa_attempts:adm-1')
    expect(mockInvalidateUserAccountStatus).toHaveBeenCalledWith('adm-1')
  })

  it('rate-limits verifyMfa self-enable branch and fails closed if login updateMany matches 0 rows', async () => {
    const selfRl = makeReqRes()
    selfRl.req.user = { userId: 'adm-1', email: 'adm@example.com', role: 'ADMIN' }
    selfRl.req.body = { token: '123456' }
    ;(prisma.user.findUnique as jest.Mock).mockResolvedValueOnce({
      id: 'adm-1',
      email: 'adm@example.com',
      username: 'Adm',
      role: 'ADMIN',
      mfaEnabled: false,
      deletedAt: null,
      lockedUntil: null,
    })
    ;(cacheService.incrementWithExpiry as jest.Mock).mockResolvedValueOnce(6)
    await verifyMfa(selfRl.req, selfRl.res, selfRl.next)
    expect(selfRl.res.status).toHaveBeenCalledWith(429)
    expect(MfaService.verifyAndEnable).not.toHaveBeenCalled()

    const race = makeReqRes()
    const mfaSessionToken = jwt.sign(
      { userId: 'adm-1', type: 'admin_mfa', jti: 'jti-race' },
      jwtConfig.accessSecret,
      { expiresIn: '5m', algorithm: jwtConfig.algorithm as jwt.Algorithm }
    )
    race.req.body = { userId: 'adm-1', token: ' 123456 ', mfaSessionToken }
    ;(prisma.user.findUnique as jest.Mock).mockResolvedValueOnce({
      id: 'adm-1',
      email: 'adm@example.com',
      username: 'Adm',
      role: 'ADMIN',
      mfaEnabled: true,
      deletedAt: null,
      lockedUntil: null,
    })
    ;(cacheService.incrementWithExpiry as jest.Mock).mockResolvedValueOnce(1)
    ;(MfaService.validateToken as jest.Mock).mockResolvedValueOnce(true)
    ;(cacheService.setNX as jest.Mock).mockResolvedValueOnce(true)
    ;(prisma.user.updateMany as jest.Mock).mockResolvedValueOnce({ count: 0 })
    await verifyMfa(race.req, race.res, race.next)
    expect(MfaService.validateToken).toHaveBeenCalledWith('adm-1', '123456')
    expect(race.res.status).toHaveBeenCalledWith(401)
    expect(race.res.cookie).not.toHaveBeenCalled()
    expect(prisma.refreshToken.create).not.toHaveBeenCalled()
  })

  it('adminRegister runs in a Serializable transaction, handles P2034/P2002 as 409, and skips cookies for existing admins', async () => {
    ;(prisma.$transaction as jest.Mock).mockRejectedValueOnce({ code: 'P2034' })
    const conflict = makeReqRes()
    conflict.req.body = {
      email: 'new@example.com',
      password: 'Password123!',
      username: '  NewAdm  ',
      adminSecret: 'test-admin-secret-key-32charslong!!',
    }
    await adminRegister(conflict.req, conflict.res, conflict.next)
    expect(conflict.res.status).toHaveBeenCalledWith(409)

    ;(prisma.$transaction as jest.Mock).mockImplementationOnce(async (arg: unknown, opts: unknown) => {
      expect(opts).toEqual({ isolationLevel: 'Serializable' })
      return (arg as (tx: unknown) => unknown)(prisma)
    })
    ;(prisma.user.count as jest.Mock).mockResolvedValueOnce(1)
    ;(prisma.user.findUnique as jest.Mock).mockResolvedValueOnce(null)
    ;(prisma.user.create as jest.Mock).mockResolvedValueOnce({
      id: 'adm-2',
      email: 'new2@example.com',
      username: 'NewAdm2',
      role: 'ADMIN',
      createdAt: new Date(),
    })

    const callerAdmin = makeReqRes()
    callerAdmin.req.user = { userId: 'adm-1', email: 'adm@example.com', role: 'ADMIN' }
    callerAdmin.req.body = {
      email: '  New2@Example.COM ',
      password: 'Password123!',
      username: '  NewAdm2  ',
      adminSecret: 'test-admin-secret-key-32charslong!!',
    }
    await adminRegister(callerAdmin.req, callerAdmin.res, callerAdmin.next)
    expect(callerAdmin.res.status).toHaveBeenCalledWith(201)
    expect(prisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: 'new2@example.com',
          username: 'NewAdm2',
          avatar: expect.stringContaining('seed=NewAdm2'),
        }),
      })
    )
    expect(callerAdmin.res.cookie).not.toHaveBeenCalled()
    expect(prisma.refreshToken.create).not.toHaveBeenCalled()
  })
})
