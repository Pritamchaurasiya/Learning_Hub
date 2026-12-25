import { Request, Response } from 'express'
import { z } from 'zod'
import { revisionService } from '../services/RevisionService'
import { sendSuccess } from '../utils/responseHelper'
import { asyncHandler } from '../utils/errorHandler'
import { AppError } from '../middleware/errorHandler'

const noNullBytes = (value: string) => !value.includes('\0')
const safeText = (schema: z.ZodString) => schema.refine(noNullBytes, 'Invalid control character')
const cardTypeFilter = z.preprocess(
  value => (typeof value === 'string' ? value.trim().toUpperCase() : value),
  z.enum(['ALL', 'MISTAKE', 'FORMULA', 'CONCEPT', 'QUESTION']).optional()
)

function requireUserId(req: Request): string {
  const userId = req.user?.userId
  if (!userId) throw new AppError('Authentication required', 401)
  return userId
}

export const getDailyDeck = asyncHandler(async (req: Request, res: Response) => {
  const userId = requireUserId(req)
  const { topic, card_type } = z
    .object({
      topic: safeText(z.string().trim().max(256)).optional(),
      card_type: cardTypeFilter,
    })
    .parse(req.query)

  const result = await revisionService.getDailyDeck(userId, { topic, card_type })
  sendSuccess(res, result)
})

export const submitReview = asyncHandler(async (req: Request, res: Response) => {
  const userId = requireUserId(req)
  const input = z
    .object({
      card_id: safeText(z.string().trim().min(1).max(128)),
      quality: z.number().int().min(1).max(5),
      revision: z.number().int().nonnegative().max(2147483647).optional(),
    })
    .parse(req.body)
  const result = await revisionService.recordReview(
    userId,
    input.card_id,
    input.quality,
    input.revision
  )
  sendSuccess(res, result, 'Review recorded successfully')
})

export const createCustomCard = asyncHandler(async (req: Request, res: Response) => {
  const input = z
    .object({
      front: safeText(z.string().trim().min(1).max(20000)),
      back: safeText(z.string().trim().min(1).max(20000)),
      explanation: safeText(z.string().max(20000)).optional(),
      topic: safeText(z.string().trim().max(256)).optional(),
      subject: safeText(z.string().trim().max(512)).optional(),
      card_type: z.enum(['MISTAKE', 'FORMULA', 'CONCEPT', 'QUESTION']).optional(),
    })
    .parse(req.body)
  const card = await revisionService.createCard(requireUserId(req), input)
  sendSuccess(res, card, 'Revision card saved', 201)
})

export const generateCards = asyncHandler(async (req: Request, res: Response) => {
  const input = z
    .object({
      source: z.enum(['mistakes', 'bookmarks']),
      count: z.number().int().min(1).max(500).optional(),
      attempt_id: safeText(z.string().trim().min(1).max(128)).optional(),
    })
    .parse(req.body)
  const result = await revisionService.generateCards(requireUserId(req), {
    source: input.source,
    count: input.count,
    attemptId: input.attempt_id,
  })
  sendSuccess(res, result, 'Revision cards saved', result.created_count ? 201 : 200)
})

export const getRetentionStats = asyncHandler(async (req: Request, res: Response) => {
  const userId = requireUserId(req)
  const stats = await revisionService.getRetentionStats(userId)
  sendSuccess(res, stats)
})
