import { prisma } from '../prismaClient'
import type { Prisma } from '@prisma/client'
import { AppError } from '../middleware/errorHandler'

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
    const safePage = Number.isFinite(page) ? Math.min(100_000, Math.max(1, Math.floor(page))) : 1
    const safeLimit = Number.isFinite(limit) ? Math.min(100, Math.max(1, Math.floor(limit))) : 100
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

  public getServerTime() {
    const now = Date.now()
    return {
      serverTime: now,
      serverTimeIso: new Date(now).toISOString(),
    }
  }
}

export const contestService = new ContestService()
