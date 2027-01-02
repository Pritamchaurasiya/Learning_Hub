import { Request, Response } from 'express'
import { mockDeep, DeepMockProxy } from 'jest-mock-extended'

const mockInvalidateUserSessions = jest.fn().mockResolvedValue(undefined)
jest.mock('../../middleware/authMiddleware', () => ({
  invalidateUserAccountStatus: jest.fn().mockResolvedValue(undefined),
  invalidateUserSessions: (...args: unknown[]) => mockInvalidateUserSessions(...args),
}))

jest.mock('../../config/database', () => ({
  prisma: {},
}))

import { register, resetPassword, revokeSession } from '../../controllers/authController'
import { AuthService } from '../../services/AuthService'
import { jwtConfig } from '../../config'
import { prisma } from '../../prismaClient'

function makeReqRes() {
  const json = jest.fn().mockReturnThis()
  const status = jest.fn().mockReturnValue({ json })
  const req = mockDeep<Request>() as DeepMockProxy<Request>
  const res = mockDeep<Response>() as DeepMockProxy<Response>
  req.body = {}
  req.params = {}
  res.status = status as unknown as Response['status']
  res.json = json as unknown as Response['json']
  return { req, res, status, json }
}

describe('Wave 30 Auth Expiry, Input Guards & Session Revocation', () => {
  const origAccessExp = jwtConfig.accessExpiresIn
  const origRefreshExp = jwtConfig.refreshExpiresIn

  afterEach(() => {
    jwtConfig.accessExpiresIn = origAccessExp
    jwtConfig.refreshExpiresIn = origRefreshExp
    jest.clearAllMocks()
  })

  it('rejects non-string password/username on register and non-string token/password on resetPassword with 400', async () => {
    const regBadPass = makeReqRes()
    regBadPass.req.body = { email: 'alice@example.com', password: { nested: true } }
    await register(regBadPass.req, regBadPass.res, jest.fn())
    expect(regBadPass.status).toHaveBeenCalledWith(400)

    const regBadUser = makeReqRes()
    regBadUser.req.body = { email: 'alice@example.com', password: 'Str0ng!Password', username: 12345 }
    await register(regBadUser.req, regBadUser.res, jest.fn())
    expect(regBadUser.status).toHaveBeenCalledWith(400)

    const resetBad = makeReqRes()
    resetBad.req.body = { token: ['abc'], newPassword: 'Str0ng!Password' }
    await resetPassword(resetBad.req, resetBad.res, jest.fn())
    expect(resetBad.status).toHaveBeenCalledWith(400)

    const resetBlank = makeReqRes()
    resetBlank.req.body = { token: '   ', newPassword: 'Str0ng!Password' }
    await resetPassword(resetBlank.req, resetBlank.res, jest.fn())
    expect(resetBlank.status).toHaveBeenCalledWith(400)
  })

  it('revokeSession performs atomic updateMany and immediately invalidates cached user sessions', async () => {
    const notFound = makeReqRes()
    notFound.req.user = { userId: 'u-1', email: 'a@b.com', role: 'STUDENT' }
    notFound.req.params = { id: 'sess-missing' }
    ;(prisma.userSession.updateMany as jest.Mock).mockResolvedValueOnce({ count: 0 })
    await revokeSession(notFound.req, notFound.res, jest.fn())
    expect(notFound.status).toHaveBeenCalledWith(404)
    expect(mockInvalidateUserSessions).not.toHaveBeenCalled()

    const ok = makeReqRes()
    ok.req.user = { userId: 'u-1', email: 'a@b.com', role: 'STUDENT' }
    ok.req.params = { id: 'sess-1' }
    ;(prisma.userSession.updateMany as jest.Mock).mockResolvedValueOnce({ count: 1 })
    await revokeSession(ok.req, ok.res, jest.fn())
    expect(ok.status).toHaveBeenCalledWith(200)
    expect(prisma.userSession.updateMany).toHaveBeenLastCalledWith({
      where: { id: 'sess-1', userId: 'u-1', isRevoked: false },
      data: expect.objectContaining({ isRevoked: true, revokedReason: 'user_revoked' }),
    })
    expect(mockInvalidateUserSessions).toHaveBeenCalledWith('u-1')
  })

  it('AuthService normalizes email on register and derives expiresIn + refreshExpiresAt from jwtConfig', async () => {
    jwtConfig.accessExpiresIn = '2h'
    jwtConfig.refreshExpiresIn = '14d'

    const mockPrisma = {
      user: {
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
          id: 'u-norm',
          role: 'STUDENT',
          xp: 0,
          level: 1,
          streak: 0,
          mfaEnabled: false,
          ...data,
        })),
      },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      verificationToken: { upsert: jest.fn().mockResolvedValue({}) },
      refreshToken: {
        create: jest.fn().mockResolvedValue({}),
        findMany: jest.fn().mockResolvedValue([]),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    }

    const svc = new AuthService(mockPrisma as never)
    const before = Date.now()
    const result = await svc.register({
      email: '  Alice@Example.COM  ',
      password: 'VeryStr0ng!UniquePass',
      username: '  alice_w30  ',
    })

    expect(mockPrisma.user.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ email: 'alice@example.com' }),
      })
    )
    expect(mockPrisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: 'alice@example.com',
          username: 'alice_w30',
        }),
      })
    )
    expect(result.tokens.expiresIn).toBe(7200)
    const storedRefresh = mockPrisma.user.create.mock.calls[0][0].data.refreshTokens.create
      .expiresAt as Date
    const deltaDays = (storedRefresh.getTime() - before) / 86_400_000
    expect(deltaDays).toBeGreaterThan(13.99)
    expect(deltaDays).toBeLessThan(14.01)

    // Concurrent duplicate email P2002 maps to generic registration error, never 500
    mockPrisma.user.create.mockRejectedValueOnce(Object.assign(new Error('Unique'), { code: 'P2002' }))
    await expect(
      svc.register({ email: 'alice@example.com', password: 'VeryStr0ng!UniquePass' })
    ).rejects.toThrow('Registration failed: Invalid request')
  })
})
