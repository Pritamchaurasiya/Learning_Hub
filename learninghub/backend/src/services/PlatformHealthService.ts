/**
 * PlatformHealthService
 *
 * Real-time platform health monitoring for admin dashboard:
 *  - Active user counts (1h, 24h, 7d, 30d)
 *  - Test engagement metrics
 *  - Content quality indicators
 *  - System resource indicators
 *  - DAU/MAU ratio
 *  - Churn risk signals
 */

import { prisma } from '../prismaClient'
import logger from '../utils/logger'

// ─── Types ───────────────────────────────────────────────────────────────────

export interface PlatformHealth {
  activeUsers: {
    last1h: number
    last24h: number
    last7d: number
    last30d: number
    dauMauRatio: number // Daily Active / Monthly Active (benchmark: 20-30%)
  }
  testEngagement: {
    testsCompletedToday: number
    testsCompletedWeek: number
    avgTestScore: number
    passRate: number
    avgTimePerTest: number // seconds
    activeTestsNow: number // IN_PROGRESS
  }
  contentQuality: {
    totalQuestions: number
    tooHardQuestions: number // < 30% correct rate
    tooEasyQuestions: number // > 95% correct rate
    lowCompletionTests: number // Tests with < 50% completion rate
    aiGeneratedQuestions: number
    manualQuestions: number
  }
  userGrowth: {
    newUsersToday: number
    newUsersWeek: number
    newUsersMonth: number
    totalUsers: number
    verifiedUsers: number
  }
  systemHealth: {
    databaseStatus: 'healthy' | 'degraded' | 'down'
    uptimeSeconds: number
    memoryUsageMB: number
    activeConnections: number
    idleConnections: number
    waitingRequests: number
  }
}

export interface ContentQualityDetail {
  questionId: string
  questionText: string
  testTitle: string
  totalAttempts: number
  correctRate: number
  issue: 'too_hard' | 'too_easy' | 'low_discrimination'
}

export interface ChurnRiskUser {
  userId: string
  email: string
  username: string | null
  lastActive: Date
  daysSinceActive: number
  streak: number
  totalTests: number
  riskLevel: 'high' | 'medium' | 'low'
}

// ─── Service ─────────────────────────────────────────────────────────────────

export class PlatformHealthService {
  /**
   * Get comprehensive platform health metrics.
   */
  async getHealth(): Promise<PlatformHealth> {
    const now = Date.now()
    const hour = new Date(now - 60 * 60 * 1000)
    const day = new Date(now - 24 * 60 * 60 * 1000)
    const week = new Date(now - 7 * 24 * 60 * 60 * 1000)
    const month = new Date(now - 30 * 24 * 60 * 60 * 1000)

    const [activeUsers, testEngagement, contentQuality, userGrowth, systemHealth] =
      await Promise.all([
        this.getActiveUserCounts(hour, day, week, month),
        this.getTestEngagement(day, week),
        this.getContentQuality(),
        this.getUserGrowth(day, week, month),
        this.getSystemHealth(),
      ])

    return {
      activeUsers,
      testEngagement,
      contentQuality,
      userGrowth,
      systemHealth,
    }
  }

  /**
   * Get active user counts at different time windows.
   */
  private async getActiveUserCounts(hour: Date, day: Date, week: Date, month: Date) {
    const [last1h, last24h, last7d, last30d] = await Promise.all([
      prisma.user.count({
        where: { lastActive: { gte: hour }, deletedAt: null },
      }),
      prisma.user.count({
        where: { lastActive: { gte: day }, deletedAt: null },
      }),
      prisma.user.count({
        where: { lastActive: { gte: week }, deletedAt: null },
      }),
      prisma.user.count({
        where: { lastActive: { gte: month }, deletedAt: null },
      }),
    ])

    const dauMauRatio = last30d > 0 ? Math.round((last24h / last30d) * 100) : 0

    return { last1h, last24h, last7d, last30d, dauMauRatio }
  }

  /**
   * Get test engagement metrics using DB aggregates (no unbounded findMany or 24h/midnight overlap).
   */
  private async getTestEngagement(day: Date, week: Date) {
    const [testsCompletedToday, weekAggregate, weekPassedCount, activeTests] = await Promise.all([
      prisma.testResult.count({
        where: { status: 'COMPLETED', completedAt: { gte: day } },
      }),
      prisma.testResult.aggregate({
        where: { status: 'COMPLETED', completedAt: { gte: week } },
        _count: { _all: true },
        _avg: { percentage: true, timeTaken: true },
      }),
      prisma.testResult.count({
        where: { status: 'COMPLETED', completedAt: { gte: week }, passed: true },
      }),
      prisma.testResult.count({
        where: { status: 'IN_PROGRESS' },
      }),
    ])

    const testsCompletedWeek = weekAggregate?._count?._all ?? 0
    const avgPercentage = weekAggregate?._avg?.percentage ?? 0
    const avgTimeTaken = weekAggregate?._avg?.timeTaken ?? 0
    const avgScore = Number.isFinite(avgPercentage) ? Math.round(avgPercentage) : 0
    const avgTime = Number.isFinite(avgTimeTaken) ? Math.round(avgTimeTaken) : 0
    const passRate =
      testsCompletedWeek > 0 ? Math.round((weekPassedCount / testsCompletedWeek) * 100) : 0

    return {
      testsCompletedToday,
      testsCompletedWeek,
      avgTestScore: avgScore,
      passRate,
      avgTimePerTest: avgTime,
      activeTestsNow: activeTests,
    }
  }

  /**
   * Get content quality indicators.
   */
  private async getContentQuality() {
    const [totalQuestions, aiGenerated] = await Promise.all([
      prisma.question.count(),
      prisma.question.count({ where: { isAiGenerated: true } }),
    ])

    // Find questions with extreme correct rates using topic performance
    // This is an approximation — detailed question-level stats would require
    // analyzing all questionResults from TestResult records
    const tooHardTopics = await prisma.topicPerformance.count({
      where: { accuracy: { lt: 30 }, totalAttempts: { gte: 10 } },
    })
    const tooEasyTopics = await prisma.topicPerformance.count({
      where: { accuracy: { gt: 95 }, totalAttempts: { gte: 10 } },
    })

    let lowCompletionTests: [{ count: bigint }] = [{ count: BigInt(0) }]
    try {
      lowCompletionTests = await prisma.$queryRaw<[{ count: bigint }]>`
        SELECT COUNT(*)::bigint AS count
        FROM (
          SELECT t.id
          FROM "tests" t
          INNER JOIN "test_results" tr ON tr."testId" = t.id
          WHERE t."isPublished" = true
            AND t."deletedAt" IS NULL
          GROUP BY t.id
          HAVING COUNT(*) >= 5
            AND COUNT(*) FILTER (WHERE tr.status = 'COMPLETED') < COUNT(*) * 0.5
        ) low_completion
      `
    } catch (error) {
      logger.warn(
        `[PlatformHealthService] lowCompletionTests query failed: ${error instanceof Error ? error.message : String(error)}`
      )
      lowCompletionTests = [{ count: BigInt(0) }]
    }
    return {
      totalQuestions,
      tooHardQuestions: tooHardTopics,
      tooEasyQuestions: tooEasyTopics,
      lowCompletionTests: Number(lowCompletionTests?.[0]?.count ?? 0),
      aiGeneratedQuestions: aiGenerated,
      manualQuestions: Math.max(0, totalQuestions - aiGenerated),
    }
  }

  /**
   * Get user growth metrics.
   */
  private async getUserGrowth(day: Date, week: Date, month: Date) {
    const [newToday, newWeek, newMonth, total, verified] = await Promise.all([
      prisma.user.count({ where: { createdAt: { gte: day }, deletedAt: null } }),
      prisma.user.count({ where: { createdAt: { gte: week }, deletedAt: null } }),
      prisma.user.count({ where: { createdAt: { gte: month }, deletedAt: null } }),
      prisma.user.count({ where: { deletedAt: null } }),
      prisma.user.count({ where: { emailVerified: true, deletedAt: null } }),
    ])

    return {
      newUsersToday: newToday,
      newUsersWeek: newWeek,
      newUsersMonth: newMonth,
      totalUsers: total,
      verifiedUsers: verified,
    }
  }

  /**
   * Get system health metrics including database connection pool stats.
   */
  private async getSystemHealth() {
    const memUsage = process.memoryUsage()

    let activeConnections = 0
    let idleConnections = 0
    let waitingRequests = 0
    let databaseStatus: 'healthy' | 'degraded' | 'down' = 'healthy'

    const [metricsResult, pingResult] = await Promise.allSettled([
      prisma.$metrics.json(),
      prisma.$queryRaw`SELECT 1`,
    ])

    if (metricsResult.status === 'fulfilled') {
      // Prisma metrics expose pool busy/idle as gauges (fall back to counters for older mock shapes).
      const metrics = metricsResult.value
      const counters = Array.isArray(metrics?.counters) ? metrics.counters : []
      const gauges = Array.isArray(metrics?.gauges) ? metrics.gauges : []
      const readMetric = (key: string): number => {
        const match =
          gauges.find((m: { key: string; value: number }) => m.key === key) ??
          counters.find((m: { key: string; value: number }) => m.key === key)
        return typeof match?.value === 'number' && Number.isFinite(match.value) ? match.value : 0
      }

      activeConnections = readMetric('prisma_pool_connections_busy')
      idleConnections = readMetric('prisma_pool_connections_idle')
      waitingRequests = readMetric('prisma_client_queries_wait')

      if (waitingRequests > 10) databaseStatus = 'degraded'
    } else {
      logger.warn(
        `[PlatformHealthService] Prisma metrics unavailable: ${metricsResult.reason instanceof Error ? metricsResult.reason.message : String(metricsResult.reason)}`
      )
    }

    // Always verify live DB connectivity directly (in-memory $metrics succeeds even when DB is down).
    if (pingResult.status === 'rejected') {
      databaseStatus = 'down'
    }

    return {
      databaseStatus,
      uptimeSeconds: Math.round(process.uptime()),
      memoryUsageMB: Math.round(memUsage.heapUsed / 1024 / 1024),
      activeConnections,
      idleConnections,
      waitingRequests,
    }
  }

  /**
   * Get users at risk of churning.
   */
  async getChurnRiskUsers(limit: number = 20): Promise<ChurnRiskUser[]> {
    const safeLimit = Number.isFinite(limit) ? Math.min(200, Math.max(1, Math.floor(limit))) : 20
    const now = Date.now()
    const sevenDaysAgo = new Date(now - 7 * 24 * 60 * 60 * 1000)

    const users = await prisma.user.findMany({
      where: {
        deletedAt: null,
        lastActive: { lt: sevenDaysAgo },
        // Only users who have been active (not brand new dormant accounts)
        loginCount: { gt: 2 },
      },
      select: {
        id: true,
        email: true,
        username: true,
        lastActive: true,
        streak: true,
        _count: { select: { testResults: true } },
      },
      orderBy: { lastActive: 'asc' },
      take: safeLimit,
    })

    return users.map(
      (user: {
        id: string
        email: string
        username: string | null
        lastActive: Date
        streak: number
        _count: { testResults: number }
      }) => {
        const lastActiveMs =
          user.lastActive instanceof Date && Number.isFinite(user.lastActive.getTime())
            ? user.lastActive.getTime()
            : now
        const daysSinceActive = Math.max(
          0,
          Math.floor((now - lastActiveMs) / (24 * 60 * 60 * 1000))
        )

        let riskLevel: 'high' | 'medium' | 'low'
        if (daysSinceActive > 30) riskLevel = 'high'
        else if (daysSinceActive > 14) riskLevel = 'medium'
        else riskLevel = 'low'

        return {
          userId: user.id,
          email: user.email,
          username: user.username,
          lastActive: user.lastActive,
          daysSinceActive,
          streak: user.streak,
          totalTests: user._count.testResults,
          riskLevel,
        }
      }
    )
  }
}

export const platformHealthService = new PlatformHealthService()
