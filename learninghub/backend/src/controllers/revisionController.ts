import { Request, Response } from 'express'
import { z } from 'zod'
import { revisionService } from '../services/RevisionService'
import { sendSuccess } from '../utils/responseHelper'
import { asyncHandler } from '../utils/errorHandler'

export const getDailyDeck = asyncHandler(async (req: Request, res: Response) => {
  const userId = req.user!.userId
  const { topic, card_type } = z
    .object({
      topic: z.string().max(256).optional(),
      card_type: z.string().max(32).optional(),
    })
    .parse(req.query)

  const result = await revisionService.getDailyDeck(userId, { topic, card_type })
  sendSuccess(res, result)
})

export const submitReview = asyncHandler(async (req: Request, res: Response) => {
  const userId = req.user!.userId
  const input = z
    .object({
      card_id: z.string().min(1).max(128),
      quality: z.number().int().min(1).max(5),
      revision: z.number().int().nonnegative().optional(),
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
      front: z.string().trim().min(1).max(20000),
      back: z.string().trim().min(1).max(20000),
      explanation: z.string().max(20000).optional(),
      topic: z.string().max(256).optional(),
      subject: z.string().max(512).optional(),
      card_type: z.enum(['MISTAKE', 'FORMULA', 'CONCEPT', 'QUESTION']).optional(),
    })
    .parse(req.body)
  const card = await revisionService.createCard(req.user!.userId, input)
  sendSuccess(res, card, 'Revision card saved', 201)
})

export const generateCards = asyncHandler(async (req: Request, res: Response) => {
  const input = z
    .object({
      source: z.enum(['mistakes', 'bookmarks']),
      count: z.number().int().min(1).max(500).optional(),
      attempt_id: z.string().trim().min(1).max(128).optional(),
    })
    .parse(req.body)
  const result = await revisionService.generateCards(req.user!.userId, {
    source: input.source,
    count: input.count,
    attemptId: input.attempt_id,
  })
  sendSuccess(res, result, 'Revision cards saved', result.created_count ? 201 : 200)
})

export const getRetentionStats = asyncHandler(async (req: Request, res: Response) => {
  const userId = req.user!.userId
  const stats = await revisionService.getRetentionStats(userId)
  sendSuccess(res, stats)
})
