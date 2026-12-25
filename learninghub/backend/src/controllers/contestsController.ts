import { z } from 'zod'
import { Request, Response } from 'express'
import { contestService } from '../services/ContestService'
import { asyncHandler } from '../utils/errorHandler'
import { sendSuccess, sendNotFound, sendValidationError } from '../utils/responseHelper'
import { prisma } from '../prismaClient'
import { domainEvents } from '../services/DomainEventBus'

export const listContests = asyncHandler(async (req: Request, res: Response) => {
  const userId = req.user?.userId
  const contests = await contestService.getContests(userId)
  sendSuccess(res, contests, undefined, 200, { count: contests.length })
})

export const getContest = asyncHandler(async (req: Request, res: Response) => {
  const id = z.string().trim().min(1).max(160).parse(req.params.id)
  const userId = req.user?.userId
  const contest = await contestService.getContestById(id, userId)
  if (!contest) {
    sendNotFound(res, 'Contest not found')
    return
  }
  sendSuccess(res, contest)
})

export const getLeaderboard = asyncHandler(async (req: Request, res: Response) => {
  const id = z.string().trim().min(1).max(160).parse(req.params.id)
  const page = z.coerce.number().int().min(1).max(100000).catch(1).parse(req.query.page)
  const limit = z.coerce.number().int().min(1).max(100).catch(100).parse(req.query.limit)
  const result = await contestService.getLeaderboardPaginated(id, page, limit)
  sendSuccess(res, result.data, undefined, 200, result.meta)
})

export const registerContest = asyncHandler(async (req: Request, res: Response) => {
  const id = z.string().trim().min(1).max(160).parse(req.params.id)
  const userId = req.user?.userId
  if (!userId) {
    sendValidationError(res, 'Authentication required to register for contests')
    return
  }
  const result = await contestService.register(id, userId)
  if (result.created)
    void domainEvents.emit('CONTEST_REGISTERED', {
      contestId: id,
      userId,
      registeredAt: new Date().toISOString(),
    })
  sendSuccess(res, result, 'Registered for contest successfully')
})

export const getContestResults = asyncHandler(async (req: Request, res: Response) => {
  const id = z.string().trim().min(1).max(160).parse(req.params.id)
  const userId = req.user?.userId

  if (!userId) return sendSuccess(res, [])
  const rows = await prisma.contestParticipant.findMany({
    where: {
      userId,
      ...(id === 'global' ? {} : { contestId: id }),
      contest: { isPublished: true },
      completedAt: { not: null },
      isDisqualified: false,
    },
    include: { contest: { select: { title: true } } },
    take: 100,
    orderBy: { completedAt: 'desc' },
  })
  sendSuccess(
    res,
    rows.map(row => ({
      contestId: row.contestId,
      contestTitle: row.contest.title,
      rank: row.rank,
      score: Math.round(row.score),
      penaltySeconds: row.penaltySeconds,
      solved: row.solvedCount,
      completedAt: row.completedAt,
      time:
        row.completedAt && row.startedAt
          ? Math.max(0, Math.floor((row.completedAt.getTime() - row.startedAt.getTime()) / 1000))
          : null,
    }))
  )
})

export const PROCTOR_EVENT_TYPES = [
  'TAB_SWITCH',
  'TAB_BLUR',
  'WINDOW_BLUR',
  'FULLSCREEN_EXIT',
  'COPY_PASTE',
  'DEV_TOOLS',
  'DEV_TOOLS_OPEN',
  'MULTIPLE_FACES',
  'MULTIPLE_FACES_DETECTED',
  'TAB_SWITCH_ATTEMPT',
] as const

export const logProctorEvent = asyncHandler(async (req: Request, res: Response) => {
  const id = z.string().trim().min(1).max(160).parse(req.params.id)
  const userId = req.user!.userId
  const parsed = z
    .object({
      event_type: z.enum(PROCTOR_EVENT_TYPES).optional(),
      metadata: z
        .record(
          z.string().max(80),
          z.union([z.string().max(500), z.number(), z.boolean(), z.null()])
        )
        .optional(),
    })
    .safeParse(req.body)

  if (!parsed.success) {
    sendValidationError(res, 'Unsupported proctor event_type')
    return
  }

  const { event_type, metadata } = parsed.data

  if (!event_type) {
    sendValidationError(res, 'event_type is required')
    return
  }

  const result = await contestService.logProctorEvent(id, userId, event_type, metadata)
  void domainEvents.emit('PROCTOR_ALERT_TRIGGERED', {
    contestId: id,
    userId,
    eventType: event_type,
    metadata,
    timestamp: new Date().toISOString(),
  })
  sendSuccess(res, result, 'Proctor event recorded')
})

export const submitContestSolution = asyncHandler(async (req: Request, res: Response) => {
  const contestId = (req.params.id || req.body.contestId) as string
  const userId = req.user!.userId
  const { problem_id, problemId, solution, code, language } = req.body

  const resolvedProblemId = (problem_id || problemId || '') as string
  const resolvedCode = (code || solution || '') as string
  const resolvedLang = (language || 'javascript') as string

  if (!contestId) {
    sendValidationError(res, 'contestId is required')
    return
  }
  if (!resolvedCode) {
    sendValidationError(res, 'Solution code is required')
    return
  }

  const result = await contestService.processSubmission(
    contestId,
    userId,
    resolvedProblemId,
    resolvedCode,
    resolvedLang
  )

  sendSuccess(res, result, 'Contest solution evaluated')
})

export const getUserContestHistory = asyncHandler(async (req: Request, res: Response) => {
  const userId = req.user!.userId
  const history = await contestService.getUserContestHistory(userId)
  sendSuccess(res, history)
})

export const getTimeSync = asyncHandler(async (_req: Request, res: Response) => {
  const time = contestService.getServerTime()
  sendSuccess(res, time)
})
