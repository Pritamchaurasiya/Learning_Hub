import { prisma } from '../prismaClient'
import type { Prisma } from '@prisma/client'
import { AppError } from '../middleware/errorHandler'
import logger from '../utils/logger'
import { CodeSandboxService } from './CodeSandboxService'
import { domainEvents } from './DomainEventBus'
import { webSocketService } from './WebSocketService'

export interface ContestDTO {
  contest_id: string
  title: string
  slug: string
  description?: string | null
  start_time: string
  end_time: string
  duration: number
  status: 'upcoming' | 'active' | 'completed'
  participants: number
  problem_count: number
  is_registered?: boolean
  prize?: string | null
  difficulty: 'easy' | 'medium' | 'hard' | 'mixed' | 'adaptive'
  freeze_minutes: number
  is_frozen: boolean
}

export interface ContestLeaderboardEntry {
  rank: number
  userId: string
  user: string
  score: number
  penalty_seconds: number
  problems_solved: number
  finish_time: string | null
  is_disqualified: boolean
}

function details(userId?: string) {
  return {
    _count: { select: { participants: true } },
    test: { select: { _count: { select: { questions: true } } } },
    participants: userId ? { where: { userId }, select: { id: true } } : false,
  } satisfies Prisma.ContestInclude
}

type PublishedContest = Prisma.ContestGetPayload<{ include: ReturnType<typeof details> }>

function present(c: PublishedContest): ContestDTO {
  const now = Date.now()
  const end = c.endTime.getTime()
  const status = now < c.startTime.getTime() ? 'upcoming' : now >= end ? 'completed' : 'active'
  return {
    contest_id: c.id,
    title: c.title,
    slug: c.slug,
    description: c.description,
    start_time: c.startTime.toISOString(),
    end_time: c.endTime.toISOString(),
    duration: c.durationMinutes,
    status,
    participants: c._count.participants,
    problem_count: c.test?._count.questions ?? 0,
    is_registered: Boolean(c.participants?.length),
    prize: c.prize,
    difficulty: c.difficulty.toLowerCase() as ContestDTO['difficulty'],
    freeze_minutes: c.freezeMinutes,
    is_frozen: status === 'active' && now >= end - c.freezeMinutes * 60_000,
  }
}

export class ContestService {
  public async getContests(userId?: string): Promise<ContestDTO[]> {
    const contests = await prisma.contest.findMany({
      where: { isPublished: true },
      take: 100,
      include: details(userId),
      orderBy: { startTime: 'desc' },
    })
    return contests.map(present)
  }

  public async getContestById(idOrSlug: string, userId?: string): Promise<ContestDTO | null> {
    const contest = await prisma.contest.findFirst({
      where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }], isPublished: true },
      include: details(userId),
    })
    return contest ? present(contest) : null
  }

  public async register(contestId: string, userId: string) {
    return prisma.$transaction(async tx => {
      const contest = await tx.contest.findFirst({
        where: { id: contestId, isPublished: true },
        include: details(userId),
      })
      if (!contest) throw new AppError('Contest not found', 404)
      if (contest.endTime.getTime() <= Date.now()) throw new AppError('Contest has ended', 409)
      const created = await tx.contestParticipant.createMany({
        data: [{ contestId, userId }],
        skipDuplicates: true,
      })
      const participant = await tx.contestParticipant.findUniqueOrThrow({
        where: { contestId_userId: { contestId, userId } },
        select: { id: true, isDisqualified: true },
      })
      if (participant.isDisqualified) throw new AppError('Registration unavailable', 403)
      return {
        success: true,
        registered: true,
        created: created.count === 1,
        participantId: participant.id,
        contestId,
        userId,
        contest: {
          ...present(contest),
          participants: contest._count.participants + created.count,
          is_registered: true,
        },
      }
    })
  }

  public async getLeaderboardPaginated(contestId: string, page = 1, limit = 100) {
    const safePage = Math.max(1, Math.floor(page))
    const safeLimit = Math.min(100, Math.max(1, Math.floor(limit)))
    const contest = await prisma.contest.findFirst({
      where: { id: contestId, isPublished: true },
      select: { startTime: true, endTime: true, freezeMinutes: true },
    })
    if (!contest) {
      throw new AppError('Contest not found', 404)
    }
    const now = Date.now()
    const start = contest.startTime.getTime()
    const end = contest.endTime.getTime()
    const freezeMinutes = contest.freezeMinutes
    const freezeStart = Math.max(start, end - freezeMinutes * 60_000)
    const isFrozen = now >= start && now < end && freezeMinutes > 0 && now >= freezeStart
    if (isFrozen) {
      return {
        data: [] as ContestLeaderboardEntry[],
        meta: {
          page: safePage,
          limit: safeLimit,
          count: 0,
          hasNext: false,
          is_frozen: true,
          frozen_at: new Date(freezeStart).toISOString(),
        },
      }
    }

    const skip = (safePage - 1) * safeLimit
    const participants = await prisma.contestParticipant.findMany({
      where: { contestId, isDisqualified: false, contest: { isPublished: true } },
      include: { user: { select: { username: true } } },
      orderBy: [
        { score: 'desc' },
        { penaltySeconds: 'asc' },
        { registeredAt: 'asc' },
        { id: 'asc' },
      ],
      skip,
      take: safeLimit + 1,
    })
    const data: ContestLeaderboardEntry[] = participants.slice(0, safeLimit).map((p, idx) => ({
      rank: skip + idx + 1,
      userId: p.userId,
      user: p.user.username || `Competitor #${skip + idx + 1}`,
      score: Math.round(p.score),
      penalty_seconds: p.penaltySeconds,
      problems_solved: p.solvedCount,
      finish_time: p.completedAt?.toISOString() ?? null,
      is_disqualified: p.isDisqualified,
    }))
    return {
      data,
      meta: {
        page: safePage,
        limit: safeLimit,
        count: data.length,
        hasNext: participants.length > safeLimit,
        is_frozen: false,
      },
    }
  }

  public async logProctorEvent(
    contestId: string,
    userId: string,
    eventType: string,
    metadata?: Prisma.InputJsonObject
  ) {
    const participant = await prisma.contestParticipant.findFirst({
      where: { contestId, userId, contest: { isPublished: true } },
      select: { id: true },
    })
    if (!participant) throw new AppError('Contest registration required', 403)
    const event = await prisma.contestProctorEvent.create({
      data: { contestId, userId, eventType, metadata },
    })
    const count = await prisma.contestProctorEvent.count({
      where: { contestId, userId, eventType: 'TAB_SWITCH' },
    })
    return { recorded: true, eventId: event.id, violationCount: count }
  }

  /**
   * Judge a contest problem submission, persist the score and broadcast
   * leaderboard updates to connected contestants.
   */
  public async processSubmission(
    contestId: string,
    userId: string,
    problemId: string,
    code: string,
    language: string
  ): Promise<{
    accepted: boolean
    score: number
    feedback: string
    passedTests: number
    totalTests: number
    penaltySeconds: number
  }> {
    const contest = await prisma.contest.findFirst({
      where: { id: contestId, isPublished: true },
    })
    if (!contest) {
      throw new AppError('Contest not found', 404)
    }

    const startTime = contest.startTime
    const endTime = contest.endTime
    const now = Date.now()

    if (now < startTime.getTime()) {
      throw new AppError('Contest has not started yet', 400)
    }
    if (now > endTime.getTime()) {
      throw new AppError('Contest has already ended', 400)
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let testCases: any[] = []
    let problemPoints = 100

    if (problemId) {
      const problem = await prisma.problem.findFirst({
        where: { OR: [{ id: problemId }, { slug: problemId }] },
      })
      if (problem) {
        problemPoints = problem.points || 100
        if (problem.testCases) {
          try {
            testCases = JSON.parse(problem.testCases)
          } catch {
            testCases = []
          }
        }
      }
    }

    if (!Array.isArray(testCases) || testCases.length === 0) {
      testCases = [{ input: '', output: '' }]
    }

    const execution = await CodeSandboxService.execute({
      code,
      language: language || 'javascript',
      testCases,
      timeLimit: 5000,
      memoryLimit: 256,
    })

    const isAccepted = execution.status === 'accepted'
    const awardedScore = isAccepted
      ? problemPoints
      : Math.floor(problemPoints * (execution.testCasesPassed / (execution.testCasesTotal || 1)))

    const elapsedSeconds = Math.max(0, Math.floor((now - startTime.getTime()) / 1000))

    const currentParticipant = await prisma.contestParticipant.upsert({
      where: { contestId_userId: { contestId: contest.id, userId } },
      create: {
        contestId: contest.id,
        userId,
        score: awardedScore,
        solvedCount: isAccepted ? 1 : 0,
        penaltySeconds: isAccepted ? elapsedSeconds : 0,
        startedAt: new Date(startTime),
        completedAt: isAccepted ? new Date(now) : null,
      },
      update: {
        score: { increment: awardedScore },
        solvedCount: isAccepted ? { increment: 1 } : undefined,
        penaltySeconds: isAccepted ? { increment: elapsedSeconds } : undefined,
        completedAt: isAccepted ? new Date(now) : undefined,
      },
    })

    void domainEvents.emit('CONTEST_SCORE_UPDATED', {
      contestId: contest.id,
      userId,
      score: currentParticipant.score,
      solvedCount: currentParticipant.solvedCount,
    })

    try {
      const { data: topEntries } = await this.getLeaderboardPaginated(contest.id, 1, 25)
      webSocketService.broadcastToRoom(`contest-${contest.id}`, 'contest_leaderboard_update', {
        contestId: contest.id,
        leaderboard: topEntries,
      })
      webSocketService.broadcastToRoom(`contest-${contest.id}`, 'ranking_update', {
        contestId: contest.id,
        leaderboard: topEntries,
      })
    } catch (err) {
      logger.warn('[ContestService] Broadcast failed', { error: String(err) })
    }

    return {
      accepted: isAccepted,
      score: awardedScore,
      feedback:
        execution.message ||
        (isAccepted
          ? 'Solution Accepted! Points awarded.'
          : `Solution evaluated: ${execution.testCasesPassed}/${execution.testCasesTotal} test cases passed`),
      passedTests: execution.testCasesPassed,
      totalTests: execution.testCasesTotal,
      penaltySeconds: elapsedSeconds,
    }
  }

  /**
   * Retrieves user's participation history across all contests.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  public async getUserContestHistory(userId: string): Promise<any[]> {
    try {
      const participants = await prisma.contestParticipant.findMany({
        where: { userId },
        include: {
          contest: {
            select: { id: true, title: true, durationMinutes: true },
          },
        },
        orderBy: { registeredAt: 'desc' },
      })

      if (participants.length > 0) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        return participants.map((p: any) => ({
          contestId: p.contestId,
          contestTitle: p.contest?.title || 'Algorithm Contest',
          rank: p.rank ?? 1,
          score: Math.round(p.score),
          penaltySeconds: p.penaltySeconds,
          solved: p.solvedCount,
          time: p.penaltySeconds,
          completedAt: p.completedAt,
        }))
      }
    } catch {
      // Fallback
    }

    return []
  }

  public getServerTime() {
    const now = Date.now()
    return {
      serverTime: now,
      serverTimeIso: new Date(now).toISOString(),
    }
  }
}

export const contestService = new ContestService()
