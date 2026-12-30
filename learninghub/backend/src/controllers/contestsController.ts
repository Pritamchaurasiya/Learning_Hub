import { z } from 'zod'
import { Request, Response } from 'express'
import { contestService } from '../services/ContestService'
import { AppError } from '../middleware/errorHandler'
import { asyncHandler } from '../utils/errorHandler'
import { sendSuccess, sendError, sendNotFound, sendValidationError } from '../utils/responseHelper'
import { prisma } from '../prismaClient'
import { domainEvents } from '../services/DomainEventBus'

const CONTROL_CHAR_REGEX = /[\u0000-\u001F\u007F]/
const FORBIDDEN_METADATA_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
const MAX_METADATA_KEYS = 20

const parseContestId = (raw: unknown): string => {
  if (typeof raw !== 'string') {
    throw new AppError('Invalid contest ID', 400)
  }
  const trimmed = raw.trim()
  if (trimmed.length === 0 || trimmed.length > 160 || CONTROL_CHAR_REGEX.test(trimmed)) {
    throw new AppError('Invalid contest ID', 400)
  }
  return trimmed
}

const parseClampedIntParam = (raw: unknown, fallback: number, min: number, max: number): number => {
  if (typeof raw !== 'string') return fallback
  const trimmed = raw.trim()
  if (!/^-?\d+$/.test(trimmed)) return fallback
  if (trimmed.startsWith('-')) return min
  const normalized = trimmed.replace(/^0+/, '') || '0'
  if (normalized.length > 15) return max
  const parsed = Number.parseInt(normalized, 10)
  if (!Number.isSafeInteger(parsed)) return max
  return Math.min(max, Math.max(min, parsed))
}

export const listContests = asyncHandler(async (req: Request, res: Response) => {
  const userId = req.user?.userId
  const contests = await contestService.getContests(userId)
  sendSuccess(res, contests, undefined, 200, { count: contests.length })
})

export const getContest = asyncHandler(async (req: Request, res: Response) => {
  const id = parseContestId(req.params.id)
  const userId = req.user?.userId
  const contest = await contestService.getContestById(id, userId)
  if (!contest) {
    sendNotFound(res, 'Contest not found')
    return
  }
  sendSuccess(res, contest)
})

export const getLeaderboard = asyncHandler(async (req: Request, res: Response) => {
  const id = parseContestId(req.params.id)
  const page = parseClampedIntParam(req.query.page, 1, 1, 100_000)
  const limit = parseClampedIntParam(req.query.limit, 100, 1, 100)
  const result = await contestService.getLeaderboardPaginated(id, page, limit)
  sendSuccess(res, result.data, undefined, 200, result.meta)
})

export const registerContest = asyncHandler(async (req: Request, res: Response) => {
  const id = parseContestId(req.params.id)
  const userId = req.user?.userId
  if (!userId) {
    sendError(res, 'Authentication required to register for contests', 401, 'NO_TOKEN')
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
  const id = parseContestId(req.params.id)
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
      score: Number.isFinite(row.score) ? Math.round(row.score) : 0,
      penaltySeconds: row.penaltySeconds,
      solved: row.solvedCount,
      completedAt: row.completedAt,
      time:
        row.completedAt &&
        row.startedAt &&
        Number.isFinite(row.completedAt.getTime()) &&
        Number.isFinite(row.startedAt.getTime())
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

const proctorEventSchema = z.object({
  event_type: z.enum(PROCTOR_EVENT_TYPES).optional(),
  metadata: z
    .record(
      z.string().min(1).max(80),
      z.union([z.string().max(500), z.number().finite(), z.boolean(), z.null()])
    )
    .refine(obj => Object.keys(obj).length <= MAX_METADATA_KEYS, {
      message: 'Metadata exceeds maximum key count',
    })
    .refine(obj => Object.keys(obj).every(k => !FORBIDDEN_METADATA_KEYS.has(k)), {
      message: 'Invalid metadata key',
    })
    .optional(),
})

export const logProctorEvent = asyncHandler(async (req: Request, res: Response) => {
  const id = parseContestId(req.params.id)
  const userId = req.user?.userId
  if (!userId) {
    sendError(res, 'Authentication required', 401, 'NO_TOKEN')
    return
  }

  // Inspect raw metadata own property names before Zod z.record() runs, because Zod v4 strips
  // own '__proto__' keys silently prior to executing .refine() checks.
  const rawMetadata =
    req.body && typeof req.body === 'object'
      ? (req.body as Record<string, unknown>).metadata
      : undefined
  if (rawMetadata !== undefined) {
    if (rawMetadata === null || typeof rawMetadata !== 'object' || Array.isArray(rawMetadata)) {
      sendValidationError(res, 'Invalid metadata object')
      return
    }
    const rawKeys = Object.getOwnPropertyNames(rawMetadata)
    if (rawKeys.length > MAX_METADATA_KEYS) {
      sendValidationError(res, 'Metadata exceeds maximum key count')
      return
    }
    if (rawKeys.some(k => FORBIDDEN_METADATA_KEYS.has(k))) {
      sendValidationError(res, 'Invalid metadata key')
      return
    }
  }

  const parsed = proctorEventSchema.safeParse(req.body)

  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]
    const message =
      firstIssue?.path?.[0] === 'metadata'
        ? firstIssue.message || 'Invalid metadata'
        : 'Unsupported proctor event_type'
    sendValidationError(res, message)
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

export const getTimeSync = asyncHandler(async (_req: Request, res: Response) => {
  const time = contestService.getServerTime()
  sendSuccess(res, time)
})
