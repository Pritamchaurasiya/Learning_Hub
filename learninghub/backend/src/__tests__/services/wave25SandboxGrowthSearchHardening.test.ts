/**
 * Wave 25 Hardening Regression Tests
 * Covers: problemsController, CodeSandboxService, GrowthEngineService,
 * SearchService, ProctoringEngineService, DuelService, SubscriptionService
 */
import { Request, Response } from 'express'
import { listProblems, runSolution, submitSolution, getSubmissions } from '../../controllers/problemsController'
import { createCheckout as createCheckoutController } from '../../controllers/subscriptionsController'
import { CodeSandboxService } from '../../services/CodeSandboxService'
import { GrowthEngineService } from '../../services/GrowthEngineService'
import SearchService, { searchService } from '../../services/SearchService'
import { ProctoringEngineService } from '../../services/ProctoringEngineService'
import { DuelEngine } from '../../services/DuelService'
import { SubscriptionService } from '../../services/SubscriptionService'
import { AppError } from '../../middleware/errorHandler'
import { prisma } from '../../prismaClient'
import { cacheService } from '../../services/CacheService'

jest.mock('../../prismaClient', () => ({
  prisma: {
    problem: { count: jest.fn(), findMany: jest.fn(), findFirst: jest.fn() },
    problemSubmission: { findMany: jest.fn(), create: jest.fn(), findFirst: jest.fn() },
    test: { findMany: jest.fn(), count: jest.fn() },
    exam: { findMany: jest.fn(), count: jest.fn() },
    subject: { findMany: jest.fn() },
    user: { findUnique: jest.fn(), updateMany: jest.fn(), update: jest.fn() },
    dailyGoal: { findUnique: jest.fn(), create: jest.fn(), update: jest.fn() },
    userExamPreference: { findUnique: jest.fn() },
    dbSubscriptionTier: { findUnique: jest.fn() },
    dbSubscription: { findFirst: jest.fn() },
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
  },
}))

jest.mock('../../services/CacheService', () => ({
  cacheService: {
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue(undefined),
    delete: jest.fn().mockResolvedValue(undefined),
    deletePattern: jest.fn().mockResolvedValue(undefined),
    generateKey: jest.fn((...parts: unknown[]) => `v1:${parts.filter(p => p != null).join(':')}`),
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
  return { res: { status, json } as unknown as Response, status, json }
}

describe('Wave 25 Sandbox, Problems, Growth, Search & Billing Hardening', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    ;(cacheService.get as jest.Mock).mockResolvedValue(null)
  })

  describe('problemsController', () => {
    it('rejects invalid difficulty, array filters, and bogus status with 400 before hitting DB', async () => {
      const { res: r1, status: s1 } = createMockRes()
      await listProblems(
        { query: { difficulty: 'IMPOSSIBLE' }, user: { userId: 'u1' } } as unknown as Request,
        r1,
        jest.fn()
      )
      expect(s1).toHaveBeenCalledWith(400)
      expect(prisma.problem.findMany).not.toHaveBeenCalled()

      const { res: r2, status: s2 } = createMockRes()
      await listProblems(
        { query: { status: 'BOGUS' }, user: { userId: 'u1' } } as unknown as Request,
        r2,
        jest.fn()
      )
      expect(s2).toHaveBeenCalledWith(400)

      const { res: r3, status: s3 } = createMockRes()
      await listProblems(
        { query: { difficulty: ['EASY', 'HARD'] }, user: { userId: 'u1' } } as unknown as Request,
        r3,
        jest.fn()
      )
      expect(s3).toHaveBeenCalledWith(400)
    })

    it('maps EASY to BEGINNER and accepts native DifficultyLevel enum values', async () => {
      ;(prisma.problem.count as jest.Mock).mockResolvedValue(0)
      ;(prisma.problem.findMany as jest.Mock).mockResolvedValue([])

      const { res: r1 } = createMockRes()
      await listProblems({ query: { difficulty: 'EASY' } } as unknown as Request, r1, jest.fn())
      expect(prisma.problem.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ difficulty: 'BEGINNER' }) })
      )

      const { res: r2 } = createMockRes()
      await listProblems({ query: { difficulty: 'EXPERT' } } as unknown as Request, r2, jest.fn())
      expect(prisma.problem.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ difficulty: 'EXPERT' }) })
      )
    })

    it('hashes long search terms into a bounded user-scoped cache key and deduplicates submissions', async () => {
      ;(prisma.problem.count as jest.Mock).mockResolvedValue(1)
      ;(prisma.problem.findMany as jest.Mock).mockResolvedValue([
        { id: 'p1', title: 'Two Sum', difficulty: 'EASY', points: 10 },
      ])
      ;(prisma.problemSubmission.findMany as jest.Mock).mockResolvedValue([
        { problemId: 'p1', status: 'WRONG_ANSWER' },
        { problemId: 'p1', status: 'ACCEPTED' },
      ])

      const { res, json } = createMockRes()
      await listProblems(
        { query: { search: 'a'.repeat(500) }, user: { userId: 'u1' } } as unknown as Request,
        res,
        jest.fn()
      )

      const keyUsed = (cacheService.get as jest.Mock).mock.calls[0][0] as string
      expect(keyUsed).toMatch(/^v1:problems:user:u1:[a-f0-9]{24}$/)
      expect(prisma.problemSubmission.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ distinct: ['problemId', 'status'] })
      )
      expect(json.mock.calls[0][0].data[0].user_status).toBe('SOLVED')
    })

    it('rejects oversized customInput in runSolution', async () => {
      const { res, status } = createMockRes()
      await runSolution(
        {
          params: { id: 'p1' },
          body: { code: 'print(1)', language: 'python', customInput: 'x'.repeat(70_000) },
          user: { userId: 'u1' },
        } as unknown as Request,
        res,
        jest.fn()
      )
      expect(status).toHaveBeenCalledWith(400)
    })

    it('invalidates only user-scoped problem cache on submitSolution and caps getSubmissions', async () => {
      ;(prisma.problem.findFirst as jest.Mock).mockResolvedValue({
        id: 'p1',
        slug: 'two-sum',
        points: 50,
        testCases: JSON.stringify([{ input: '', output: 'ok' }]),
      })
      jest.spyOn(CodeSandboxService, 'execute').mockResolvedValue({
        status: 'accepted',
        executionTime: 12,
        memoryUsed: 64,
        message: 'ok',
        testCasesPassed: 1,
        testCasesTotal: 1,
      })
      ;(prisma.$transaction as jest.Mock).mockImplementation(async (cb: Function) =>
        cb({
          problemSubmission: {
            create: jest.fn().mockResolvedValue({ id: 'sub1', status: 'ACCEPTED', score: 50 }),
            findFirst: jest.fn().mockResolvedValue({ id: 'prior' }),
          },
        })
      )

      const { res } = createMockRes()
      await submitSolution(
        {
          params: { id: 'p1' },
          body: { code: 'console.log("ok")', language: 'javascript' },
          user: { userId: 'u42' },
        } as unknown as Request,
        res,
        jest.fn()
      )
      expect(cacheService.deletePattern).toHaveBeenCalledWith('problems:user:u42:*')

      ;(prisma.problemSubmission.findMany as jest.Mock).mockResolvedValue([])
      const { res: r2 } = createMockRes()
      await getSubmissions(
        { params: { id: 'two-sum' }, user: { userId: 'u42' } } as unknown as Request,
        r2,
        jest.fn()
      )
      expect(prisma.problemSubmission.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { problemId: 'p1', userId: 'u42' }, take: 100 })
      )

      // Soft-deleted / missing problem returns 404 instead of leaking submissions
      ;(prisma.problem.findFirst as jest.Mock).mockResolvedValue(null)
      const { res: r3, status: s3 } = createMockRes()
      await getSubmissions(
        { params: { id: 'deleted-id' }, user: { userId: 'u42' } } as unknown as Request,
        r3,
        jest.fn()
      )
      expect(s3).toHaveBeenCalledWith(404)
    })
  })

  describe('CodeSandboxService circuit breaker isolation', () => {
    it('does NOT trip circuit breaker on user stderr containing "failed" or HTTP 400, trips on 5xx, and strips isInfraError', async () => {
      const svc = CodeSandboxService as unknown as {
        consecutiveFailures: number
        circuitOpenUntil: number
      }
      svc.consecutiveFailures = 0
      svc.circuitOpenUntil = 0
      const origFetch = global.fetch

      try {
        global.fetch = jest.fn().mockResolvedValue({
          ok: true,
          json: async () => ({
            run: { code: 1, stderr: 'AssertionError: test failed', stdout: '', time: '5', memory: '1024' },
          }),
        }) as unknown as typeof fetch

        for (let i = 0; i < 6; i++) {
          const out = await CodeSandboxService.execute({
            code: `raise Exception("failed ${i}")`,
            language: 'python',
            testCases: [{ input: '', output: '1' }],
          })
          expect(out.status).toBe('runtime_error')
          expect('isInfraError' in out).toBe(false)
        }
        expect(svc.consecutiveFailures).toBe(0)
        expect(svc.circuitOpenUntil).toBe(0)
        expect(cacheService.set).toHaveBeenCalled()

        // HTTP 400 must not trip the global circuit breaker
        ;(cacheService.set as jest.Mock).mockClear()
        global.fetch = jest.fn().mockResolvedValue({
          ok: false,
          status: 400,
          statusText: 'Bad Request',
        }) as unknown as typeof fetch
        for (let i = 0; i < 6; i++) {
          await CodeSandboxService.execute({
            code: `print("bad-400-${i}")`,
            language: 'python',
            testCases: [{ input: '', output: '1' }],
          })
        }
        expect(svc.circuitOpenUntil).toBe(0)

        // 5 consecutive HTTP 503 responses trip breaker and skip caching
        ;(cacheService.set as jest.Mock).mockClear()
        global.fetch = jest.fn().mockResolvedValue({
          ok: false,
          status: 503,
          statusText: 'Service Unavailable',
        }) as unknown as typeof fetch
        for (let i = 0; i < 5; i++) {
          const out = await CodeSandboxService.execute({
            code: `print("down-${i}")`,
            language: 'python',
            testCases: [{ input: '', output: '1' }],
          })
          expect('isInfraError' in out).toBe(false)
        }
        expect(svc.circuitOpenUntil).toBeGreaterThan(Date.now())
        expect(cacheService.set).not.toHaveBeenCalled()
      } finally {
        global.fetch = origFetch
        svc.consecutiveFailures = 0
        svc.circuitOpenUntil = 0
      }
    })
  })

  describe('GrowthEngineService streak retry safety', () => {
    it('recomputes streak from refreshed lastActive on retry instead of double-incrementing', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-27T12:00:00Z'))
      try {
        const svc = new GrowthEngineService()
        ;(prisma.user.findUnique as jest.Mock)
          .mockResolvedValueOnce({
            streak: 5,
            longestStreak: 5,
            lastActive: new Date('2026-12-26T12:00:00Z'), // yesterday
          })
          .mockResolvedValueOnce({
            streak: 6,
            longestStreak: 6,
            lastActive: new Date('2026-12-27T11:59:59Z'), // already updated today by concurrent call
          })
        ;(prisma.user.updateMany as jest.Mock).mockResolvedValueOnce({ count: 0 })

        const res = await svc.checkAndUpdateStreak('u1')
        expect(res.currentStreak).toBe(6)
        expect(res.longestStreak).toBe(6)
        expect(res.streakMaintained).toBe(true)
        // Must NOT issue a redundant backwards updateMany once refreshed lastActive is today
        expect(prisma.user.updateMany).toHaveBeenCalledTimes(1)
        expect(prisma.user.updateMany).toHaveBeenCalledWith(
          expect.objectContaining({
            where: expect.objectContaining({
              id: 'u1',
              streak: 5,
              lastActive: new Date('2026-12-26T12:00:00Z'),
            }),
          })
        )
      } finally {
        jest.useRealTimers()
      }
    })
  })

  describe('SearchService bounds', () => {
    it('truncates long query strings, clamps NaN/huge page & limit, and handles regex metacharacters safely', async () => {
      ;(prisma.$queryRaw as jest.Mock).mockResolvedValue([])
      ;(prisma.test.findMany as jest.Mock).mockResolvedValue([])
      ;(prisma.test.count as jest.Mock).mockResolvedValue(0)
      ;(prisma.problem.findMany as jest.Mock).mockResolvedValue([])
      ;(prisma.problem.count as jest.Mock).mockResolvedValue(0)
      ;(prisma.exam.findMany as jest.Mock).mockResolvedValue([])
      ;(prisma.exam.count as jest.Mock).mockResolvedValue(0)
      ;(prisma.subject.findMany as jest.Mock).mockResolvedValue([])

      const res = await searchService.search({ q: 'z'.repeat(1000), page: Number.NaN, limit: 500 })
      expect(res.meta.page).toBe(1)
      expect(res.meta.limit).toBe(50)
      const queryArg = (prisma.test.findMany as jest.Mock).mock.calls[0][0].where.OR[0].title.contains
      expect(queryArg.length).toBe(200)

      // Regex metacharacters in calculateTextScore must never throw SyntaxError or backtrack
      const score = (
        SearchService as unknown as { calculateTextScore: (q: string, t: string) => number }
      ).calculateTextScore('[unclosed (a+)+', 'testing [unclosed (a+)+ text')
      expect(score).toBeGreaterThan(0)
    })
  })

  describe('ProctoringEngineService, DuelEngine & SubscriptionService', () => {
    it('preserves finalized report, blocks post-finalize incidents, and evicts COMPLETED before ACTIVE sessions', () => {
      const proc = new ProctoringEngineService()
      const active = proc.startSession({ userId: 'active-user', testAttemptId: 'a0', examTitle: 'Active' })
      const completed = proc.startSession({ userId: 'done-user', testAttemptId: 'a1', examTitle: 'Done' })
      const r1 = proc.finalizeSession(completed.sessionId)
      const r2 = proc.finalizeSession(completed.sessionId)
      expect(r2.cryptographicAuditHash).toBe(r1.cryptographicAuditHash)
      expect(() =>
        proc.logIncident(completed.sessionId, {
          type: 'TAB_SWITCH_ATTEMPT',
          severity: 'HIGH',
          confidence: 1,
          description: 'late',
        })
      ).toThrow('finalized')

      // Fill exactly to capacity (active + completed + 1998 = 2000), then add 1 more -> must evict completed, keep active
      for (let i = 0; i < 1999; i++) {
        proc.startSession({ userId: `u-${i}`, testAttemptId: `a-${i}`, examTitle: 'Mock' })
      }
      const sessions = (proc as unknown as { sessions: Map<string, unknown> }).sessions
      expect(sessions.size).toBeLessThanOrEqual(2000)
      expect(sessions.has(active.sessionId)).toBe(true)
      expect(sessions.has(completed.sessionId)).toBe(false)
    })

    it('bounds DuelEngine profile map while preserving active match players and cleans up state', () => {
      const profiles = (DuelEngine as unknown as { userProfiles: Map<string, unknown> }).userProfiles
      const matches = (DuelEngine as unknown as { activeMatches: Map<string, unknown> }).activeMatches
      const userMap = (DuelEngine as unknown as { userToActiveMatch: Map<string, string> }).userToActiveMatch
      const origProfiles = new Map(profiles)
      const origMatches = new Map(matches)
      const origUserMap = new Map(userMap)
      try {
        const match = DuelEngine.spawnGhostMatch('duel-active-vip', 'VIP')
        expect(match.problem.id).toBeDefined()
        for (let i = 0; i < 5010; i++) {
          DuelEngine.getOrCreateProfile(`duel-cap-${i}`, `User${i}`)
        }
        expect(profiles.size).toBeLessThanOrEqual(5000)
        expect(profiles.has('duel-active-vip')).toBe(true)
      } finally {
        profiles.clear()
        origProfiles.forEach((v, k) => profiles.set(k, v))
        matches.clear()
        origMatches.forEach((v, k) => matches.set(k, v))
        userMap.clear()
        origUserMap.forEach((v, k) => userMap.set(k, v))
      }
    })

    it('throws AppError(400/409/503) in SubscriptionService and propagates 409 via controller', async () => {
      ;(prisma.dbSubscriptionTier.findUnique as jest.Mock).mockResolvedValue(null)
      const svc = new SubscriptionService()
      await expect(svc.createCheckout('u1', 'nonexistent')).rejects.toBeInstanceOf(AppError)
      await expect(svc.createCheckout('u1', 'nonexistent')).rejects.toMatchObject({ statusCode: 400 })

      ;(prisma.dbSubscriptionTier.findUnique as jest.Mock).mockResolvedValue({
        id: 't-pro',
        slug: 'pro',
        isActive: true,
        price: 19,
      })
      ;(prisma.dbSubscription.findFirst as jest.Mock).mockResolvedValue({ id: 'existing' })
      await expect(svc.createCheckout('u1', 'pro')).rejects.toMatchObject({ statusCode: 409 })

      const next = jest.fn()
      const { res, status, json } = createMockRes()
      await createCheckoutController(
        { user: { userId: 'u1' }, body: { tierId: 'pro' } } as unknown as Request,
        res,
        next
      )
      // tests/setup.ts mocks asyncHandler to write error.statusCode directly when next is a jest.fn()
      expect(status).toHaveBeenCalledWith(409)
      expect(json).toHaveBeenCalledWith(
        expect.objectContaining({ message: expect.stringContaining('already have') })
      )

      const origEnv = process.env.NODE_ENV
      process.env.NODE_ENV = 'production'
      try {
        ;(prisma.dbSubscription.findFirst as jest.Mock).mockResolvedValue(null)
        await expect(svc.createCheckout('u1', 'pro')).rejects.toMatchObject({ statusCode: 503 })
      } finally {
        process.env.NODE_ENV = origEnv
      }
    })
  })
})
