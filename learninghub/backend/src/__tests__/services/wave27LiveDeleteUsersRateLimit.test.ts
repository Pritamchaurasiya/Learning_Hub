/**
 * Wave 27 Regression Tests
 * Covers: AuthService.deleteAccount, usersController, userRateLimit, NotificationService, DomainEventBus
 */
import { Request, Response } from 'express'
import { AuthService } from '../../services/AuthService'
import { getBookmarks, addBookmark } from '../../controllers/usersController'
import { createUserRateLimit, cleanupExpiredRateLimits } from '../../middleware/userRateLimit'
import { NotificationService } from '../../services/NotificationService'
import { domainEvents } from '../../services/DomainEventBus'
import { AppError } from '../../middleware/errorHandler'
import { prisma } from '../../prismaClient'
import { cacheService } from '../../services/CacheService'

jest.mock('../../config/database', () => ({
  __esModule: true,
  prisma: {
    notification: {
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      delete: jest.fn(),
      deleteMany: jest.fn(),
      count: jest.fn(),
    },
  },
  default: {},
}))

jest.mock('../../prismaClient', () => ({
  prisma: {
    questionBookmark: { findMany: jest.fn(), upsert: jest.fn(), deleteMany: jest.fn() },
    question: { findFirst: jest.fn() },
    test: { findFirst: jest.fn(), findMany: jest.fn() },
  },
}))

jest.mock('../../middleware/authMiddleware', () => ({
  invalidateUserAccountStatus: jest.fn().mockResolvedValue(undefined),
}))

jest.mock('../../services/CacheService', () => ({
  cacheService: {
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue(undefined),
    delete: jest.fn().mockResolvedValue(undefined),
    deletePattern: jest.fn().mockResolvedValue(undefined),
    userKey: jest.fn((id: string) => `v1:user:${id}`),
    xAdd: jest.fn().mockResolvedValue('1-0'),
  },
}))

jest.mock('../../utils/logger', () => ({
  __esModule: true,
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn(), audit: jest.fn() },
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
  audit: jest.fn(),
}))

function createMockRes() {
  const json = jest.fn().mockReturnThis()
  const status = jest.fn().mockReturnValue({ json })
  const set = jest.fn()
  return { res: { status, json, set } as unknown as Response, status, json, set }
}

describe('Wave 27 Live Delete, Users, RateLimit, Notifications & EventBus', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    domainEvents.removeAll()
  })

  it('AuthService.deleteAccount atomically wipes PII, MFA, linked identities, tokens, and blacklists JWTs for 24h', async () => {
    const mockTxPrisma = {
      refreshToken: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
      userSession: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      passwordResetToken: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
      verificationToken: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
      firebaseIdentity: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
      user: { update: jest.fn().mockResolvedValue({}) },
      $transaction: jest.fn(async (ops: Promise<unknown>[]) => Promise.all(ops)),
    }
    const authService = new AuthService(mockTxPrisma as never)
    const auditSpy = jest
      .spyOn((authService as unknown as { auditService: { log: () => Promise<void> } }).auditService, 'log')
      .mockResolvedValue(undefined)

    await authService.deleteAccount('u-del-1', '127.0.0.1')

    expect(mockTxPrisma.$transaction).toHaveBeenCalledTimes(1)
    expect(mockTxPrisma.refreshToken.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u-del-1' } })
    expect(mockTxPrisma.passwordResetToken.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u-del-1' } })
    expect(mockTxPrisma.verificationToken.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u-del-1' } })
    expect(mockTxPrisma.firebaseIdentity.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u-del-1' } })
    expect(mockTxPrisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          password: '',
          mfaEnabled: false,
          mfaSecret: null,
          dateOfBirth: null,
          email: 'deleted_u-del-1@deleted.local',
        }),
      })
    )
    const { getUserBlacklistTtlSeconds } = jest.requireActual(
      '../../config/security'
    ) as typeof import('../../config/security')
    expect(cacheService.set).toHaveBeenCalledWith(
      'bl:user:u-del-1',
      expect.any(Number),
      getUserBlacklistTtlSeconds(86_400)
    )
    expect(auditSpy).toHaveBeenCalled()
  })

  it('usersController caps getBookmarks and enforces published/non-deleted test filters + target validation', async () => {
    ;(prisma.questionBookmark.findMany as jest.Mock).mockResolvedValue([])
    ;(prisma.test.findMany as jest.Mock).mockResolvedValue([])
    const { res: r1 } = createMockRes()
    await getBookmarks({ user: { userId: 'u1' }, headers: {}, ip: '1.1.1.1' } as unknown as Request, r1, jest.fn())
    expect(prisma.questionBookmark.findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 200 }))

    const { res: rBad, status: sBad } = createMockRes()
    await addBookmark({ body: { testId: { bad: true } }, headers: {}, ip: '1.1.1.1' } as unknown as Request, rBad, jest.fn())
    expect(sBad).toHaveBeenCalledWith(400)

    ;(prisma.test.findFirst as jest.Mock).mockResolvedValue(null)
    const { res: rGuest, status: sGuest } = createMockRes()
    await addBookmark(
      { body: { testId: 'draft-test-1' }, headers: { 'x-guest-id': 'guest-a' }, ip: '1.1.1.1' } as unknown as Request,
      rGuest,
      jest.fn()
    )
    expect(prisma.test.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'draft-test-1', isPublished: true, deletedAt: null } })
    )
    expect(sGuest).toHaveBeenCalledWith(404)
  })

  it('userRateLimit normalizes path/casing/trailing-slash/query and sets rate-limit headers', async () => {
    cleanupExpiredRateLimits()
    const limiter = createUserRateLimit({ windowMs: 60_000, maxRequests: 2 })
    const next = jest.fn()
    const { res: r1, set: set1 } = createMockRes()
    const { res: r2 } = createMockRes()
    const { res: r3, status: s3, set: set3 } = createMockRes()

    await limiter({ user: { userId: 'rl-u1' }, baseUrl: '/api/v1', path: '/Search/', originalUrl: '/api/v1/Search/?q=1' } as unknown as Request, r1, next)
    await limiter({ user: { userId: 'rl-u1' }, baseUrl: '/api/v1', path: '//search', originalUrl: '/api/v1/search?q=2' } as unknown as Request, r2, next)
    await limiter({ user: { userId: 'rl-u1' }, baseUrl: '/api/v1', path: '/search', originalUrl: '/api/v1/search?q=3' } as unknown as Request, r3, next)

    expect(next).toHaveBeenCalledTimes(2)
    expect(set1).toHaveBeenCalledWith('X-RateLimit-Limit', '2')
    expect(set1).toHaveBeenCalledWith('X-RateLimit-Remaining', '1')
    expect(s3).toHaveBeenCalledWith(429)
    expect(set3).toHaveBeenCalledWith('X-RateLimit-Remaining', '0')
    expect(set3).toHaveBeenCalledWith('Retry-After', expect.any(String))
  })

  it('NotificationService clamps pagination, validates Prisma NotificationType, uses atomic 404, and floors daysOld >= 1', async () => {
    const { prisma: dbPrisma } = jest.requireMock('../../config/database') as {
      prisma: { notification: Record<string, jest.Mock> }
    }
    const svc = new NotificationService()
    dbPrisma.notification.findMany.mockResolvedValue([])
    dbPrisma.notification.count.mockResolvedValue(0)

    const out = await svc.getUserNotifications('u1', -5, 500, { type: ' info ' })
    expect(out.page).toBe(1)
    expect(out.limit).toBe(100)
    expect(dbPrisma.notification.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 0, take: 100 })
    )

    // Non-Prisma legacy enum name and array type must both return 400
    await expect(svc.getUserNotifications('u1', 1, 10, { type: 'LEVEL_UP' })).rejects.toMatchObject({
      statusCode: 400,
    })
    await expect(
      svc.getUserNotifications('u1', 1, 10, { type: ['INFO', 'ERROR'] as unknown as string })
    ).rejects.toMatchObject({ statusCode: 400 })

    dbPrisma.notification.updateMany.mockResolvedValue({ count: 0 })
    dbPrisma.notification.deleteMany.mockResolvedValue({ count: 0 })
    await expect(svc.markAsRead('n1', 'u1')).rejects.toBeInstanceOf(AppError)
    await expect(svc.deleteNotification('n1', 'u1')).rejects.toMatchObject({ statusCode: 404 })

    dbPrisma.notification.deleteMany.mockClear()
    const before = Date.now()
    await svc.deleteOldNotifications(-30)
    const cutoff = dbPrisma.notification.deleteMany.mock.calls[0][0].where.createdAt.lt as Date
    expect(cutoff.getTime()).toBeLessThan(before - 12 * 3600_000)
  })

  it('DomainEventBus survives circular payloads, keeps audit log JSON-serializable, and redacts email', async () => {
    const handler = jest.fn()
    domainEvents.on('LEVEL_UP', handler)
    const circular: Record<string, unknown> = { userId: 'u1', previousLevel: 1, newLevel: 2, totalXP: 400 }
    circular.self = circular

    await expect(domainEvents.emit('LEVEL_UP', circular as never)).resolves.not.toThrow()
    expect(handler).toHaveBeenCalledTimes(1)
    expect(() => JSON.stringify(domainEvents.getInMemoryAuditLog())).not.toThrow()

    await domainEvents.emit('USER_REGISTERED', { userId: 'u1', email: 'secret@example.com' })
    expect(JSON.stringify(domainEvents.getInMemoryAuditLog())).not.toContain('secret@example.com')
  })
})
