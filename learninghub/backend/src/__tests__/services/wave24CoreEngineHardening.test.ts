/**
 * Wave 24 Core Engine, Cache, Query Optimization, and Repository Regression Tests
 */
import { CacheService } from '../../services/CacheService'
import { CatAdaptiveService } from '../../services/CatAdaptiveService'
import { QueryOptimizationService } from '../../services/QueryOptimizationService'
import { RecommendationService } from '../../services/RecommendationService'
import { TestEngineService } from '../../services/TestEngineService'
import { RevisionService } from '../../services/RevisionService'
import { ContestService } from '../../services/ContestService'
import { UserRepository } from '../../repositories/UserRepository'
import { prisma } from '../../prismaClient'
import { conductorClient } from '../../services/ml/ConductorClient'
import { cacheService } from '../../services/CacheService'
import { AppError } from '../../middleware/errorHandler'

jest.mock('../../prismaClient', () => ({
  prisma: {
    question: { findUnique: jest.fn(), findMany: jest.fn() },
    testResult: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      count: jest.fn(),
    },
    testAttemptAnswer: { findUnique: jest.fn(), upsert: jest.fn() },
    test: { findUnique: jest.fn(), findMany: jest.fn(), count: jest.fn() },
    user: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      count: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    topicPerformance: { findMany: jest.fn(), findUnique: jest.fn() },
    userExamPreference: { findUnique: jest.fn() },
    revisionCard: { findFirst: jest.fn(), findMany: jest.fn(), updateMany: jest.fn() },
    contest: { findFirst: jest.fn() },
    contestParticipant: { findMany: jest.fn() },
    questionBookmark: { findUnique: jest.fn(), findMany: jest.fn(), create: jest.fn() },
    $transaction: jest.fn(),
  },
}))

jest.mock('../../services/ml/ConductorClient', () => ({
  conductorClient: {
    getDktRecommendations: jest.fn(),
  },
}))

jest.mock('../../services/CacheService', () => {
  const actual = jest.requireActual('../../services/CacheService') as {
    CacheService: new () => import('../../services/CacheService').CacheService
  }
  return {
    CacheService: actual.CacheService,
    cacheService: new actual.CacheService(),
  }
})

jest.mock('../../utils/logger', () => ({
  __esModule: true,
  default: {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
    audit: jest.fn(),
  },
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
  audit: jest.fn(),
}))

describe('Wave 24 Core Engine & Cache Hardening', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  describe('CacheService memory safety & single-flight coalescing', () => {
    it('does NOT flushAll security keys when deletePattern runs over >500 keys in memory mode', async () => {
      const cache = new CacheService()
      // Seed security entry (unversioned) + >500 versioned entries
      await cache.set('bl:user:victim-1', '1', 300)
      await cache.set('mfa:used:jti-123', '1', 300)
      for (let i = 0; i < 550; i++) {
        await cache.set(cache.generateKey('dashboard', 'trend', 'u1', String(i)), { i }, 300)
      }
      await cache.set(cache.generateKey('other', 'keep', '1'), 'ok', 300)

      await cache.deletePattern('dashboard:trend:u1:*')

      expect(await cache.get('bl:user:victim-1')).toBe('1')
      expect(await cache.get('mfa:used:jti-123')).toBe('1')
      expect(await cache.get(cache.generateKey('other', 'keep', '1'))).toBe('ok')
      expect(await cache.get(cache.generateKey('dashboard', 'trend', 'u1', '0'))).toBeNull()
    })

    it('coalesces concurrent getOrSet calls in memory-only mode (single-flight)', async () => {
      const cache = new CacheService()
      const factory = jest.fn(async () => {
        await new Promise(resolve => setTimeout(resolve, 25))
        return { computed: true }
      })

      const results = await Promise.all([
        cache.getOrSet('sf:key', factory, 60),
        cache.getOrSet('sf:key', factory, 60),
        cache.getOrSet('sf:key', factory, 60),
      ])

      expect(factory).toHaveBeenCalledTimes(1)
      expect(results).toEqual([{ computed: true }, { computed: true }, { computed: true }])
    })

    it('preserves remaining TTL on memory increment()', async () => {
      const cache = new CacheService()
      await cache.set('cnt:1', 1, 120)
      const beforeTtl = (cache as unknown as { memoryCache: { getTtl: (k: string) => number | undefined } }).memoryCache.getTtl('cnt:1')
      expect(beforeTtl).toBeGreaterThan(Date.now())

      const next = await cache.increment('cnt:1', 2)
      const afterTtl = (cache as unknown as { memoryCache: { getTtl: (k: string) => number | undefined } }).memoryCache.getTtl('cnt:1')

      expect(next).toBe(3)
      // Must retain original ~120s TTL instead of resetting to NodeCache stdTTL (300s)
      expect(afterTtl).toBeGreaterThan(Date.now())
      expect(afterTtl!).toBeLessThanOrEqual(beforeTtl! + 1500)
    })

    it('preserves infinite TTL (0) on memory increment()', async () => {
      const cache = new CacheService()
      await cache.set('cnt:inf', 5, 0)
      expect(await cache.increment('cnt:inf', 3)).toBe(8)
      const afterTtl = (cache as unknown as { memoryCache: { getTtl: (k: string) => number | undefined } }).memoryCache.getTtl('cnt:inf')
      expect(afterTtl).toBe(0)
    })

    it('includes examId in recommendationTestKey even when limit is undefined', () => {
      const cache = new CacheService()
      expect(cache.recommendationTestKey('u1', undefined, 'jee-main')).not.toBe(
        cache.recommendationTestKey('u1', undefined, 'neet-ug')
      )
    })

    it('evicts corrupt JSON without tearing down the Redis client', async () => {
      const cache = new CacheService()
      const mockClient = {
        get: jest.fn().mockResolvedValue('{bad json'),
        del: jest.fn().mockResolvedValue(1),
        disconnect: jest.fn().mockResolvedValue(undefined),
        isReady: true,
      }
      ;(cache as unknown as { client: typeof mockClient }).client = mockClient

      const value = await cache.get('corrupt:key')

      expect(value).toBeNull()
      expect(mockClient.del).toHaveBeenCalledWith('corrupt:key')
      expect(mockClient.disconnect).not.toHaveBeenCalled()
    })
  })

  describe('CatAdaptiveService psychometric & O(1) hardening', () => {
    it('skips DB questions lacking an isCorrect option instead of defaulting to options[0]', async () => {
      const cat = new CatAdaptiveService()
      ;(prisma.question.findMany as jest.Mock).mockResolvedValue([
        {
          id: 'bad-q-no-correct',
          text: 'No correct option',
          difficulty: 0.5,
          bloomLevel: 'APPLY',
          explanation: 'n/a',
          options: [
            { id: 'o1', text: 'A', isCorrect: false },
            { id: 'o2', text: 'B', isCorrect: false },
          ],
          topic: { name: 'TopicA', subject: { name: 'Physics' } },
        },
        {
          id: 'good-q-1',
          text: 'Has correct option',
          difficulty: 0.6,
          bloomLevel: 'ANALYZE',
          explanation: 'ok',
          options: [
            { id: 'o3', text: 'Wrong', isCorrect: false },
            { id: 'o4', text: 'Right', isCorrect: true },
          ],
          topic: { name: 'TopicB', subject: { name: 'Physics' } },
        },
      ])

      const added = await cat.loadDbQuestions()
      const ids = cat.getItemBankSummary().map(i => i.id)

      expect(added).toBe(1)
      expect(ids).not.toContain('bad-q-no-correct')
      expect(ids).toContain('good-q-1')
    })

    it('keeps EAP ability finite under extreme discrimination/difficulty', () => {
      const cat = new CatAdaptiveService()
      const extremeItem = {
        id: 'ext',
        text: 'Extreme',
        subject: 'Math',
        topic: 'Limits',
        options: [],
        correctOptionId: 'a',
        a: 25,
        b: -10,
        c: 0,
        explanation: '',
        bloomLevel: 'EVALUATE' as const,
      }
      const res = cat.estimateAbilityEAP([false, false, true], [extremeItem, extremeItem, extremeItem])
      expect(Number.isFinite(res.theta)).toBe(true)
      expect(Number.isFinite(res.sem)).toBe(true)
    })
  })

  describe('TestEngineService grading & AppError hardening', () => {
    it('does NOT award true when both correctOption and selectedOptionId are undefined', async () => {
      const service = new TestEngineService()
      ;(prisma.question.findUnique as jest.Mock).mockResolvedValue({
        id: 'q-broken',
        points: 10,
        explanation: '',
        tags: ['Math'],
        options: [{ id: 'o1', text: 'A', isCorrect: false }],
        topic: { name: 'Math' },
        test: { id: 't1', mode: 'PRACTICE', difficulty: 'EASY', timeLimit: 30 },
      })
      ;(prisma.$transaction as jest.Mock).mockImplementation(async (cb: Function) =>
        cb({
          testResult: {
            findFirst: jest.fn().mockResolvedValue({ id: 'tr1', score: 0, totalPoints: 0 }),
            update: jest.fn().mockResolvedValue({ score: 0, totalPoints: 10 }),
          },
          testAttemptAnswer: {
            findUnique: jest.fn().mockResolvedValue(null),
            upsert: jest.fn().mockResolvedValue({}),
          },
        })
      )

      const res = await service.submitPracticeAnswer({
        userId: 'u1',
        testId: 't1',
        questionId: 'q-broken',
        selectedOptionId: undefined,
      })

      expect(res.isCorrect).toBe(false)
      expect(res.points).toBe(0)
    })

    it('throws AppError(404) instead of plain Error for missing question', async () => {
      const service = new TestEngineService()
      ;(prisma.question.findUnique as jest.Mock).mockResolvedValue(null)

      await expect(
        service.submitPracticeAnswer({
          userId: 'u1',
          testId: 't1',
          questionId: 'missing',
          selectedOptionId: 'o1',
        })
      ).rejects.toMatchObject({ statusCode: 404, message: 'Question not found' })
      await expect(
        service.submitPracticeAnswer({
          userId: 'u1',
          testId: 't1',
          questionId: 'missing',
          selectedOptionId: 'o1',
        })
      ).rejects.toBeInstanceOf(AppError)
    })

    it('clamps page and limit in getAttemptHistory', async () => {
      const service = new TestEngineService()
      ;(prisma.testResult.findMany as jest.Mock).mockResolvedValue([])
      ;(prisma.testResult.count as jest.Mock).mockResolvedValue(0)

      await service.getAttemptHistory('u1', { page: -3, limit: 999 })

      expect(prisma.testResult.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ skip: 0, take: 100 })
      )
    })

    it('rejects partial single-string answer on MSQ with multiple correct options', async () => {
      const service = new TestEngineService()
      ;(prisma.question.findUnique as jest.Mock).mockResolvedValue({
        id: 'q-msq',
        points: 10,
        explanation: '',
        tags: ['CS'],
        options: [
          { id: 'o1', text: 'A', isCorrect: true },
          { id: 'o2', text: 'B', isCorrect: true },
          { id: 'o3', text: 'C', isCorrect: false },
        ],
        topic: { name: 'Graphs', subject: { name: 'CS' } },
        test: { id: 't1', mode: 'PRACTICE', difficulty: 'MEDIUM', timeLimit: 30 },
      })
      ;(prisma.$transaction as jest.Mock).mockImplementation(async (cb: Function) =>
        cb({
          testResult: {
            findFirst: jest.fn().mockResolvedValue({ id: 'tr1', score: 0, totalPoints: 0 }),
            update: jest.fn().mockResolvedValue({ score: 0, totalPoints: 10 }),
          },
          testAttemptAnswer: {
            findUnique: jest.fn().mockResolvedValue(null),
            upsert: jest.fn().mockResolvedValue({}),
          },
        })
      )

      const partial = await service.submitPracticeAnswer({
        userId: 'u1',
        testId: 't1',
        questionId: 'q-msq',
        selectedOptionId: 'o1',
      })
      expect(partial.isCorrect).toBe(false)
      expect(partial.points).toBe(0)
    })

    it('retries concurrent P2002 race on attemptNumber when starting practice', async () => {
      const service = new TestEngineService()
      ;(prisma.question.findUnique as jest.Mock).mockResolvedValue({
        id: 'q-race',
        points: 5,
        explanation: 'ok',
        tags: ['Math'],
        options: [{ id: 'o1', text: '1', isCorrect: true }],
        topic: { name: 'Algebra', subject: { name: 'Math' } },
        test: { id: 't1', mode: 'PRACTICE', difficulty: 'EASY', timeLimit: 30 },
      })
      let calls = 0
      ;(prisma.$transaction as jest.Mock).mockImplementation(async (cb: Function) => {
        calls++
        if (calls === 1) {
          throw Object.assign(new Error('Unique constraint failed'), {
            code: 'P2002',
            meta: { target: ['userId', 'testId', 'attemptNumber'] },
          })
        }
        return cb({
          testResult: {
            findFirst: jest.fn().mockResolvedValue({ id: 'tr1', score: 0, totalPoints: 0 }),
            update: jest.fn().mockResolvedValue({ score: 5, totalPoints: 5 }),
          },
          testAttemptAnswer: {
            findUnique: jest.fn().mockResolvedValue(null),
            upsert: jest.fn().mockResolvedValue({}),
          },
        })
      })

      const res = await service.submitPracticeAnswer({
        userId: 'u1',
        testId: 't1',
        questionId: 'q-race',
        selectedOptionId: 'o1',
      })
      expect(calls).toBe(2)
      expect(res.isCorrect).toBe(true)
    })
  })

  describe('QueryOptimizationService bounds & cursor hygiene', () => {
    it('sanitizes invalid cursor and clamps limit in getLeaderboard', async () => {
      const getSpy = jest.spyOn(cacheService, 'get').mockResolvedValue(null)
      const setSpy = jest.spyOn(cacheService, 'set').mockResolvedValue(undefined)
      ;(prisma.user.findMany as jest.Mock).mockResolvedValue([])
      ;(prisma.user.count as jest.Mock).mockResolvedValue(0)

      const service = new QueryOptimizationService()
      await service.getLeaderboard({
        limit: -10,
        timeframe: 'bogus-timeframe' as 'all',
        cursor: '999999999999:overflow-id',
      })

      expect(getSpy).toHaveBeenCalledWith(expect.stringContaining('leaderboard:all-1-first'))
      expect(prisma.user.findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 2 }))
      getSpy.mockRestore()
      setSpy.mockRestore()
    })

    it('clamps days, fetches newest 2000 desc then reverses, and excludes null completedAt from summary', async () => {
      ;(prisma.testResult.findMany as jest.Mock).mockResolvedValue([
        { percentage: 90, completedAt: new Date('2026-12-02T10:00:00Z'), test: { title: 'T2', difficulty: 'EASY' } },
        { percentage: 50, completedAt: null, test: { title: 'T-null', difficulty: 'EASY' } },
        { percentage: 70, completedAt: new Date('2026-12-01T10:00:00Z'), test: { title: 'T1', difficulty: 'EASY' } },
      ])

      const service = new QueryOptimizationService()
      const res = await service.getPerformanceTrend('u1', 9999)

      expect(prisma.testResult.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ orderBy: { completedAt: 'desc' }, take: 2000 })
      )
      expect(res.trend).toEqual([
        { date: '2026-12-01', average_score: 70, tests_taken: 1 },
        { date: '2026-12-02', average_score: 90, tests_taken: 1 },
      ])
      expect(res.summary.total_tests).toBe(2)
      expect(res.summary.average_score).toBe(80)
      expect(res.summary.improvement).toBe(20)
    })
  })

  describe('RecommendationService, RevisionService, ContestService & UserRepository', () => {
    it('falls back to heuristics for topics absent from ML recommendations', async () => {
      const getOrSetSpy = jest
        .spyOn(cacheService, 'getOrSet')
        .mockImplementation((_k, cb) => cb())
      ;(conductorClient.getDktRecommendations as jest.Mock).mockResolvedValue([
        { topic_name: 'Graphs', priority: 90, expected_accuracy: 35 },
        { topic_name: 'Graphs', priority: 40, expected_accuracy: 80 },
      ])
      ;(prisma.topicPerformance.findMany as jest.Mock).mockResolvedValue([
        {
          topicName: 'Graphs',
          subjectName: 'CS',
          accuracy: 40,
          totalAttempts: 5,
          lastAttemptAt: new Date(Date.now() - 10 * 86400_000),
        },
        {
          topicName: 'Algebra',
          subjectName: 'Math',
          accuracy: 50,
          totalAttempts: 3,
          lastAttemptAt: new Date(Date.now() - 30 * 86400_000),
        },
      ])

      const service = new RecommendationService()
      const recs = await service.getSpacedRepetitionRecommendations('u1', 5)

      expect(recs.map(r => r.topicName)).toEqual(['Algebra', 'Graphs'])
      expect(recs[0].reason).toContain('Due for review')
      expect(recs[1].reason).toContain('ML predicts')
      getOrSetSpy.mockRestore()
    })

    it('floors Easy interval_days at >= 1 even if legacy row had interval_days = 0', async () => {
      ;(prisma.revisionCard.findFirst as jest.Mock).mockResolvedValue({
        id: 'c1',
        userId: 'u1',
        fingerprint: 'fp',
        front: 'F',
        back: 'B',
        explanation: '',
        topic: 'T',
        subject: 'S',
        card_type: 'CONCEPT',
        difficulty: 0.5,
        interval_days: 0,
        ease_factor: 2.5,
        repetitions: 3,
        lapses: 0,
        stability: 1,
        revision: 1,
        last_quality: 4,
        last_reviewed_at: null,
        next_review_at: new Date(),
        created_at: new Date(),
      })
      ;(prisma.revisionCard.updateMany as jest.Mock).mockResolvedValue({ count: 1 })

      const service = new RevisionService()
      const out = await service.recordReview('u1', 'c1', 5, 1)
      expect(out.card.interval_days).toBeGreaterThanOrEqual(1)
    })

    it('guards NaN page/limit in ContestService.getLeaderboardPaginated', async () => {
      ;(prisma.contest.findFirst as jest.Mock).mockResolvedValue({
        startTime: new Date(Date.now() - 3600_000),
        endTime: new Date(Date.now() + 3600_000),
        freezeMinutes: 0,
      })
      ;(prisma.contestParticipant.findMany as jest.Mock).mockResolvedValue([])

      const service = new ContestService()
      const out = await service.getLeaderboardPaginated('c1', Number.NaN, Number.NaN)
      expect(out.meta.page).toBe(1)
      expect(out.meta.limit).toBe(100)
      expect(prisma.contestParticipant.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ skip: 0, take: 101 })
      )
    })

    it('uses atomic xp increment inside transaction in UserRepository.addXp', async () => {
      const txMock = {
        user: {
          update: jest.fn().mockResolvedValue({ xp: 450, level: 1 }),
        },
      }
      ;(prisma.$transaction as jest.Mock).mockImplementation(async (cb: Function) => cb(txMock))

      const repo = new UserRepository(prisma)
      const res = await repo.addXp('u1', 50)

      expect(res).toEqual({ newXp: 450, newLevel: 2 })
      expect(txMock.user.update).toHaveBeenNthCalledWith(1, {
        where: { id: 'u1' },
        data: { xp: { increment: 50 } },
        select: { xp: true, level: true },
      })
      expect(txMock.user.update).toHaveBeenNthCalledWith(2, {
        where: { id: 'u1' },
        data: { level: 2 },
      })
    })

    it('combines search and isActive:true via AND without overwriting OR', async () => {
      ;(prisma.user.count as jest.Mock).mockResolvedValue(0)
      ;(prisma.user.findMany as jest.Mock).mockResolvedValue([])

      const repo = new UserRepository(prisma)
      await repo.findManyList({ search: 'alice', isActive: true })

      const call = (prisma.user.findMany as jest.Mock).mock.calls[0][0]
      expect(Array.isArray(call.where.AND)).toBe(true)
      expect(call.where.AND).toHaveLength(2)
      expect(call.where.OR).toBeUndefined()
    })

    it('raises longestStreak atomically via conditional updateMany in UserRepository.updateStreak', async () => {
      const txMock = {
        user: {
          update: jest.fn().mockResolvedValue({}),
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        },
      }
      ;(prisma.$transaction as jest.Mock).mockImplementation(async (cb: Function) => cb(txMock))

      const repo = new UserRepository(prisma)
      await repo.updateStreak('u1', 7)

      expect(txMock.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'u1' },
          data: expect.objectContaining({ streak: 7 }),
        })
      )
      expect(txMock.user.updateMany).toHaveBeenCalledWith({
        where: { id: 'u1', longestStreak: { lt: 7 } },
        data: { longestStreak: 7 },
      })
    })
  })
})
