import { Request, Response, NextFunction } from 'express'
import { NotificationType as PrismaNotificationType } from '@prisma/client'

const mockVerifyAccessToken = jest.fn()
jest.mock('../../utils/auth', () => ({
  verifyAccessToken: (...args: unknown[]) => mockVerifyAccessToken(...args),
}))

const mockCacheGet = jest.fn()
const mockCacheSet = jest.fn()
const mockCacheDelete = jest.fn()
const mockCacheDeleteByPrefix = jest.fn()
jest.mock('../../services/CacheService', () => {
  const actual = jest.requireActual('../../services/CacheService') as typeof import('../../services/CacheService')
  return {
    ...actual,
    cacheService: {
      get: (...args: unknown[]) => mockCacheGet(...args),
      set: (...args: unknown[]) => mockCacheSet(...args),
      delete: (...args: unknown[]) => mockCacheDelete(...args),
      deleteByPrefix: (...args: unknown[]) => mockCacheDeleteByPrefix(...args),
    },
  }
})

jest.mock('../../config/database', () => ({
  prisma: {
    notification: {
      create: jest.fn(),
    },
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

import { prisma } from '../../prismaClient'
import {
  authenticate,
  optionalAuth,
  getCachedUserAccountStatus,
  invalidateUserAccountStatus,
} from '../../middleware/authMiddleware'
import { CacheService } from '../../services/CacheService'
import { NotificationService } from '../../services/NotificationService'
import { getPaginationParams, createPaginatedResponse } from '../../utils/pagination'
import { AppError } from '../../middleware/errorHandler'

function makeReqResNext(headers: Record<string, unknown> = {}) {
  const req = { headers, user: undefined } as unknown as Request
  const json = jest.fn()
  const status = jest.fn().mockReturnValue({ json })
  const res = { status, json } as unknown as Response
  const next = jest.fn() as unknown as NextFunction
  return { req, res, next, status, json }
}

describe('Wave 28 Auth Cache Races, Streams, Prisma Enums & Strict Pagination', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockCacheGet.mockResolvedValue(null)
    mockCacheSet.mockResolvedValue(undefined)
    mockCacheDelete.mockResolvedValue(undefined)
    mockCacheDeleteByPrefix.mockResolvedValue(undefined)
  })

  it('prevents stale in-flight status query from repopulating cache after invalidation', async () => {
    let resolveDb!: (val: { id: string; deletedAt: null; lockedUntil: null }) => void
    ;(prisma.user.findUnique as jest.Mock).mockImplementationOnce(
      () =>
        new Promise(resolve => {
          resolveDb = resolve
        })
    )

    const reqPromise = getCachedUserAccountStatus('u-race')
    // Yield so findUnique is invoked and stored in inFlightStatusPromises
    await Promise.resolve()
    await invalidateUserAccountStatus('u-race')

    resolveDb({ id: 'u-race', deletedAt: null, lockedUntil: null })
    await reqPromise

    expect(mockCacheSet).not.toHaveBeenCalled()
    expect(mockCacheDelete).toHaveBeenCalledWith('auth:user:u-race')
    expect(mockCacheDeleteByPrefix).toHaveBeenCalledWith('session:u-race:')
  })

  it('deletes cache key if invalidation occurs while cacheService.set is already in flight', async () => {
    ;(prisma.user.findUnique as jest.Mock).mockResolvedValueOnce({
      id: 'u-set-race',
      deletedAt: null,
      lockedUntil: null,
    })
    let resolveSet!: () => void
    mockCacheSet.mockImplementationOnce(
      () =>
        new Promise<void>(resolve => {
          resolveSet = resolve
        })
    )

    const reqPromise = getCachedUserAccountStatus('u-set-race')
    await new Promise(r => setTimeout(r, 10))
    await invalidateUserAccountStatus('u-set-race')
    resolveSet()
    await reqPromise

    expect(mockCacheDelete).toHaveBeenCalledTimes(2)
    expect(mockCacheDelete).toHaveBeenLastCalledWith('auth:user:u-set-race')
  })

  it('blocks locked user when lockedUntil is an ISO string or corrupt value from Redis cache', async () => {
    mockVerifyAccessToken.mockReturnValue({ userId: 'u-iso', email: 'a@b.com', role: 'STUDENT', iat: 1000 })
    const futureIso = new Date(Date.now() + 60_000).toISOString()
    mockCacheGet.mockImplementation(async (key: string) => {
      if (key === 'auth:user:u-iso') {
        return { id: 'u-iso', deletedAt: null, lockedUntil: futureIso }
      }
      return null
    })

    const { req, res, next, status, json } = makeReqResNext({ authorization: 'Bearer tok' })
    await authenticate(req, res, next)

    expect(status).toHaveBeenCalledWith(401)
    expect(json).toHaveBeenCalledWith(expect.objectContaining({ code: 'ACCOUNT_LOCKED' }))
    expect(next).not.toHaveBeenCalled()

    // Corrupt lockedUntil must fail closed
    mockCacheGet.mockImplementation(async (key: string) => {
      if (key === 'auth:user:u-iso') {
        return { id: 'u-iso', deletedAt: null, lockedUntil: 'corrupt-date' }
      }
      return null
    })
    const corrupt = makeReqResNext({ authorization: 'Bearer tok' })
    await authenticate(corrupt.req, corrupt.res, corrupt.next)
    expect(corrupt.status).toHaveBeenCalledWith(401)
    expect(corrupt.next).not.toHaveBeenCalled()
  })

  it('enforces bl:user exact-boundary <= check, fails closed on missing iat/legacy strings, and blocks revoked tokens in optionalAuth', async () => {
    const iat = 1700000000
    mockVerifyAccessToken.mockReturnValue({ userId: 'u-bl', email: 'a@b.com', role: 'STUDENT', iat })
    mockCacheGet.mockImplementation(async (key: string) => {
      if (key === 'bl:user:u-bl') return iat * 1000
      return null
    })

    const authCall = makeReqResNext({ authorization: 'Bearer tok' })
    await authenticate(authCall.req, authCall.res, authCall.next)
    expect(authCall.status).toHaveBeenCalledWith(401)
    expect(authCall.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'TOKEN_REVOKED' }))

    const optCall = makeReqResNext({ authorization: 'Bearer tok' })
    await optionalAuth(optCall.req, optCall.res, optCall.next)
    expect(optCall.next).toHaveBeenCalled()
    expect(optCall.req.user).toBeUndefined()

    // Missing iat + non-numeric legacy marker must both fail closed
    mockVerifyAccessToken.mockReturnValue({ userId: 'u-bl', email: 'a@b.com', role: 'STUDENT' })
    mockCacheGet.mockImplementation(async (key: string) => {
      if (key === 'bl:user:u-bl') return 'revoked'
      return null
    })
    const legacyCall = makeReqResNext({ authorization: 'Bearer tok' })
    await authenticate(legacyCall.req, legacyCall.res, legacyCall.next)
    expect(legacyCall.status).toHaveBeenCalledWith(401)
    expect(legacyCall.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'TOKEN_REVOKED' }))
  })

  it('rejects oversized or array x-auth-session-id headers instead of bypassing session checks', async () => {
    mockVerifyAccessToken.mockReturnValue({ userId: 'u-s', email: 'a@b.com', role: 'STUDENT', iat: 1000 })
    mockCacheGet.mockImplementation(async (key: string) => {
      if (key === 'auth:user:u-s') return { id: 'u-s', deletedAt: null, lockedUntil: null }
      return null
    })

    const longHeader = makeReqResNext({
      authorization: 'Bearer tok',
      'x-auth-session-id': 'x'.repeat(300),
    })
    await authenticate(longHeader.req, longHeader.res, longHeader.next)
    expect(longHeader.status).toHaveBeenCalledWith(401)
    expect(longHeader.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'SESSION_EXPIRED' }))

    const arrHeader = makeReqResNext({
      authorization: 'Bearer tok',
      'x-auth-session-id': ['a', 'b'],
    })
    await authenticate(arrHeader.req, arrHeader.res, arrHeader.next)
    expect(arrHeader.status).toHaveBeenCalledWith(401)
    expect(arrHeader.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'SESSION_EXPIRED' }))
  })

  it('CacheService.xAdd applies default MAXLEN ~ trimming, xRead clamps count, and deleteByPrefix escapes globs', async () => {
    const svc = new CacheService()
    const xAddMock = jest.fn().mockResolvedValue('1-0')
    const xReadMock = jest.fn().mockResolvedValue([])
    const scanMock = jest
      .fn()
      .mockResolvedValue({ cursor: '0', keys: ['session:u[1]:a', 'session:u1:b'] })
    const delMock = jest.fn().mockResolvedValue(1)

    ;(svc as unknown as { client: Record<string, unknown> }).client = {
      isReady: true,
      xAdd: xAddMock,
      xRead: xReadMock,
      scan: scanMock,
      del: delMock,
    }

    await svc.xAdd('domain:events:stream', { event: 'PING' })
    expect(xAddMock).toHaveBeenCalledWith(
      'domain:events:stream',
      '*',
      { event: 'PING' },
      { TRIM: { strategy: 'MAXLEN', strategyModifier: '~', threshold: 10_000 } }
    )

    await svc.xAdd('domain:events:stream', { event: 'PING' }, '*', {
      maxLen: -5,
      approximate: false,
    })
    expect(xAddMock).toHaveBeenLastCalledWith(
      'domain:events:stream',
      '*',
      { event: 'PING' },
      { TRIM: { strategy: 'MAXLEN', threshold: 10_000 } }
    )

    await svc.xAdd('domain:events:stream', { event: 'PING' }, '*', { maxLen: Infinity })
    expect(xAddMock).toHaveBeenLastCalledWith(
      'domain:events:stream',
      '*',
      { event: 'PING' },
      { TRIM: { strategy: 'MAXLEN', strategyModifier: '~', threshold: 1_000_000 } }
    )

    await svc.xRead('domain:events:stream', '0-0', 50_000)
    expect(xReadMock).toHaveBeenCalledWith([{ key: 'domain:events:stream', id: '0-0' }], {
      COUNT: 1000,
    })

    await svc.xRead('domain:events:stream', '0-0', -10)
    expect(xReadMock).toHaveBeenLastCalledWith([{ key: 'domain:events:stream', id: '0-0' }], {
      COUNT: 50,
    })

    await svc.deleteByPrefix('session:u[1]:')
    expect(scanMock).toHaveBeenCalledWith('0', { MATCH: 'session:u\\[1\\]:*', COUNT: 100 })
    expect(delMock).toHaveBeenCalledWith(['session:u[1]:a'])
  })

  it('NotificationService convenience methods emit valid Prisma NotificationType values and create() rejects legacy ones', async () => {
    const { prisma: dbPrisma } = jest.requireMock('../../config/database') as {
      prisma: { notification: { create: jest.Mock } }
    }
    const validEnumValues = Object.values(PrismaNotificationType)
    dbPrisma.notification.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: 'n1',
      createdAt: new Date(),
      ...data,
    }))

    const svc = new NotificationService()
    await svc.sendAchievementNotification('u1', 'Badge')
    await svc.sendCourseCompleteNotification('u1', 'Course')
    await svc.sendStreakNotification('u1', 7)
    await svc.sendContestStartNotification('u1', 'Contest')
    await svc.sendContestResultNotification('u1', 'Contest', 3)
    await svc.sendTestResultNotification('u1', 'Test', 90, true)
    await svc.sendTestResultNotification('u1', 'Test', 30, false)
    await svc.sendLevelUpNotification('u1', 5)
    await svc.sendSubscriptionNotification('u1', 'PRO')

    expect(dbPrisma.notification.create).toHaveBeenCalledTimes(9)
    for (const call of dbPrisma.notification.create.mock.calls) {
      expect(validEnumValues).toContain(call[0].data.type)
    }

    await expect(
      svc.create({ userId: 'u1', type: 'LEVEL_UP' as never, title: 't', message: 'm' })
    ).rejects.toBeInstanceOf(AppError)
    await expect(
      svc.create({ userId: 'u1', type: 123 as never, title: 't', message: 'm' })
    ).rejects.toMatchObject({ statusCode: 400 })
  })

  it('strict pagination rejects trailing garbage, scientific notation, and arrays', () => {
    expect(getPaginationParams({ page: '10abc', limit: '1e3' })).toEqual({
      page: 1,
      limit: 20,
      skip: 0,
    })
    expect(getPaginationParams({ page: ['3'], limit: ['50'] })).toEqual({
      page: 1,
      limit: 20,
      skip: 0,
    })
    expect(getPaginationParams({ page: '-5', limit: '200' })).toEqual({
      page: 1,
      limit: 100,
      skip: 0,
    })
    expect(getPaginationParams({ page: '9999999', limit: '10' }).page).toBe(100_000)
    expect(getPaginationParams({ page: '99999999999999999999', limit: '99999999999999999999' })).toEqual({
      page: 100_000,
      limit: 100,
      skip: 9_999_900,
    })
    expect(getPaginationParams({ page: '0000000000000005', limit: '0000000000000010' })).toEqual({
      page: 5,
      limit: 10,
      skip: 40,
    })

    const res = createPaginatedResponse([], -5, -2, 0.5)
    expect(res.meta).toEqual({
      total: 0,
      page: 1,
      limit: 20,
      pages: 0,
      hasNext: false,
      hasPrev: false,
    })
  })
})
