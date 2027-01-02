import { Request, Response } from 'express'
import { mockDeep, DeepMockProxy } from 'jest-mock-extended'

jest.mock('../../services/ContestService', () => ({
  contestService: {
    getContests: jest.fn(),
    getContestById: jest.fn(),
    getLeaderboardPaginated: jest.fn(),
    register: jest.fn(),
    logProctorEvent: jest.fn(),
    getServerTime: jest.fn(),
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

import {
  corsOptions,
  parseDurationToSeconds,
  getUserBlacklistTtlSeconds,
  jwtConfig,
} from '../../config/security'
import {
  getContest,
  getLeaderboard,
  registerContest,
  logProctorEvent,
} from '../../controllers/contestsController'
import { contestService } from '../../services/ContestService'
import { PlatformHealthService } from '../../services/PlatformHealthService'
import { prisma } from '../../prismaClient'

function makeReqRes() {
  const json = jest.fn().mockReturnThis()
  const status = jest.fn().mockReturnValue({ json })
  const req = mockDeep<Request>() as DeepMockProxy<Request>
  const res = mockDeep<Response>() as DeepMockProxy<Response>
  res.status = status as unknown as Response['status']
  res.json = json as unknown as Response['json']
  req.params = {}
  req.query = {}
  req.body = {}
  return { req, res, status, json }
}

describe('Wave 29 Dynamic Blacklist TTL, CORS Headers, Contests & PlatformHealthService', () => {
  const originalAccessExpiresIn = jwtConfig.accessExpiresIn

  afterEach(() => {
    jwtConfig.accessExpiresIn = originalAccessExpiresIn
    jest.clearAllMocks()
  })

  it('adds session ID headers to corsOptions.allowedHeaders', () => {
    expect(corsOptions.allowedHeaders).toContain('X-Auth-Session-ID')
    expect(corsOptions.allowedHeaders).toContain('X-User-Session-ID')
  })

  it('parses JWT durations accurately and derives dynamic bl:user TTL with cap and floor', () => {
    expect(parseDurationToSeconds('15m', 900)).toBe(900)
    expect(parseDurationToSeconds('1.5h', 900)).toBe(5400)
    expect(parseDurationToSeconds('2 hours', 900)).toBe(7200)
    expect(parseDurationToSeconds('300000ms', 900)).toBe(300)
    expect(parseDurationToSeconds('3d', 900)).toBe(259_200)
    expect(parseDurationToSeconds('60d', 900)).toBe(60 * 86_400)
    expect(parseDurationToSeconds('1w', 900)).toBe(604_800)
    expect(parseDurationToSeconds('1y', 900)).toBe(31_557_600)
    expect(parseDurationToSeconds('120', 900)).toBe(120)
    expect(parseDurationToSeconds('999d', 900)).toBe(366 * 86_400)
    expect(parseDurationToSeconds('invalid', 900)).toBe(900)
    expect(parseDurationToSeconds('-5m', 900)).toBe(900)

    jwtConfig.accessExpiresIn = '2d'
    expect(getUserBlacklistTtlSeconds(900)).toBe(172_800)
    expect(getUserBlacklistTtlSeconds(86_400)).toBe(172_800)
    expect(getUserBlacklistTtlSeconds(Number.POSITIVE_INFINITY)).toBe(366 * 86_400)

    jwtConfig.accessExpiresIn = '5m'
    expect(getUserBlacklistTtlSeconds(900)).toBe(900)
    expect(getUserBlacklistTtlSeconds(86_400)).toBe(86_400)
  })

  it('hardens contestsController ID validation, leaderboard clamping, auth 401, and proctor metadata', async () => {
    // Control char in contest ID -> 400
    const badId = makeReqRes()
    badId.req.params = { id: 'contest\u0000id' }
    await getContest(badId.req, badId.res, jest.fn())
    expect(badId.status).toHaveBeenCalledWith(400)

    // Oversized page clamps to 100_000 instead of resetting to 1
    const lb = makeReqRes()
    lb.req.params = { id: 'c-1' }
    lb.req.query = { page: '999999', limit: '500' }
    ;(contestService.getLeaderboardPaginated as jest.Mock).mockResolvedValue({
      data: [],
      meta: { count: 0, page: 100_000, limit: 100, hasNext: false },
    })
    await getLeaderboard(lb.req, lb.res, jest.fn())
    expect(contestService.getLeaderboardPaginated).toHaveBeenCalledWith('c-1', 100_000, 100)

    // Array query param falls back safely
    const lbArr = makeReqRes()
    lbArr.req.params = { id: 'c-1' }
    lbArr.req.query = { page: ['5'] as unknown as string, limit: '10abc' }
    await getLeaderboard(lbArr.req, lbArr.res, jest.fn())
    expect(contestService.getLeaderboardPaginated).toHaveBeenLastCalledWith('c-1', 1, 100)

    // Unauthenticated registerContest -> 401 NO_TOKEN
    const unauthReg = makeReqRes()
    unauthReg.req.params = { id: 'c-1' }
    unauthReg.req.user = undefined
    await registerContest(unauthReg.req, unauthReg.res, jest.fn())
    expect(unauthReg.status).toHaveBeenCalledWith(401)
    expect(unauthReg.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'NO_TOKEN' }))

    // Unauthenticated logProctorEvent -> 401 instead of crashing on req.user!
    const unauthProc = makeReqRes()
    unauthProc.req.params = { id: 'c-1' }
    unauthProc.req.user = undefined
    unauthProc.req.body = { event_type: 'TAB_BLUR' }
    await logProctorEvent(unauthProc.req, unauthProc.res, jest.fn())
    expect(unauthProc.status).toHaveBeenCalledWith(401)

    // Excess metadata keys (> 20) rejected
    const tooManyKeys: Record<string, string> = {}
    for (let i = 0; i < 25; i++) tooManyKeys[`k${i}`] = 'v'
    const badMeta = makeReqRes()
    badMeta.req.params = { id: 'c-1' }
    badMeta.req.user = { userId: 'u-1', email: 'a@b.com', role: 'STUDENT' }
    badMeta.req.body = { event_type: 'TAB_BLUR', metadata: tooManyKeys }
    await logProctorEvent(badMeta.req, badMeta.res, jest.fn())
    expect(badMeta.status).toHaveBeenCalledWith(400)
    expect(badMeta.json).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Metadata exceeds maximum key count' })
    )

    // Non-finite metadata number rejected
    const nanMeta = makeReqRes()
    nanMeta.req.params = { id: 'c-1' }
    nanMeta.req.user = { userId: 'u-1', email: 'a@b.com', role: 'STUDENT' }
    nanMeta.req.body = { event_type: 'TAB_BLUR', metadata: { duration: Number.POSITIVE_INFINITY } }
    await logProctorEvent(nanMeta.req, nanMeta.res, jest.fn())
    expect(nanMeta.status).toHaveBeenCalledWith(400)

    // Prototype pollution key rejected before Zod z.record strips it
    const protoMeta = makeReqRes()
    protoMeta.req.params = { id: 'c-1' }
    protoMeta.req.user = { userId: 'u-1', email: 'a@b.com', role: 'STUDENT' }
    protoMeta.req.body = {
      event_type: 'TAB_BLUR',
      metadata: JSON.parse('{"__proto__":"polluted"}'),
    }
    await logProctorEvent(protoMeta.req, protoMeta.res, jest.fn())
    expect(protoMeta.status).toHaveBeenCalledWith(400)
    expect(protoMeta.json).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Invalid metadata key' })
    )
  })

  it('PlatformHealthService uses DB aggregates, reads Prisma gauges, and clamps churn risk limit', async () => {
    const svc = new PlatformHealthService()
    ;(prisma.user.count as jest.Mock).mockResolvedValue(10)
    ;(prisma.testResult.count as jest.Mock)
      .mockResolvedValueOnce(4) // testsCompletedToday
      .mockResolvedValueOnce(15) // weekPassedCount
      .mockResolvedValueOnce(2) // activeTestsNow
    ;(prisma.testResult.aggregate as jest.Mock).mockResolvedValue({
      _count: { _all: 20 },
      _avg: { percentage: 78.4, timeTaken: 612.8 },
    })
    ;(prisma.question.count as jest.Mock).mockResolvedValue(50)
    ;(prisma.topicPerformance.count as jest.Mock).mockResolvedValue(3)
    ;(prisma.$queryRaw as jest.Mock).mockResolvedValue([{ count: BigInt(2) }])
    ;(prisma.$metrics.json as jest.Mock).mockResolvedValue({
      gauges: [
        { key: 'prisma_pool_connections_busy', value: 4 },
        { key: 'prisma_pool_connections_idle', value: 6 },
      ],
      counters: [{ key: 'prisma_client_queries_wait', value: 12 }],
    })

    const health = await svc.getHealth()
    expect(prisma.testResult.findMany).not.toHaveBeenCalled()
    expect(health.testEngagement).toEqual({
      testsCompletedToday: 4,
      testsCompletedWeek: 20,
      avgTestScore: 78,
      passRate: 75,
      avgTimePerTest: 613,
      activeTestsNow: 2,
    })
    expect(health.contentQuality.lowCompletionTests).toBe(2)
    expect(health.systemHealth.activeConnections).toBe(4)
    expect(health.systemHealth.idleConnections).toBe(6)
    expect(health.systemHealth.waitingRequests).toBe(12)
    expect(health.systemHealth.databaseStatus).toBe('degraded')

    // Even when $metrics.json() succeeds, a failed SELECT 1 ping marks databaseStatus 'down'
    ;(prisma.$queryRaw as jest.Mock).mockImplementation(async (strings: TemplateStringsArray) => {
      if (strings.join('').includes('SELECT 1')) {
        throw new Error('DB down')
      }
      return [{ count: BigInt(0) }]
    })
    const downHealth = await svc.getHealth()
    expect(downHealth.systemHealth.databaseStatus).toBe('down')

    // Guard manualQuestions against concurrent count drift
    ;(prisma.question.count as jest.Mock)
      .mockResolvedValueOnce(10) // totalQuestions
      .mockResolvedValueOnce(12) // aiGenerated
    ;(prisma.$queryRaw as jest.Mock).mockResolvedValue([{ count: BigInt(0) }])
    const driftHealth = await svc.getHealth()
    expect(driftHealth.contentQuality.manualQuestions).toBe(0)

    // Clamp churn risk limit
    ;(prisma.user.findMany as jest.Mock).mockResolvedValue([])
    await svc.getChurnRiskUsers(999_999)
    expect(prisma.user.findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 200 }))
    await svc.getChurnRiskUsers(-10)
    expect(prisma.user.findMany).toHaveBeenLastCalledWith(expect.objectContaining({ take: 1 }))
  })
})
