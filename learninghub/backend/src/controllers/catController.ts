import { Request, Response } from 'express'
import {
  catAdaptiveService,
  CatSessionState,
  ConfidenceLevel,
} from '../services/CatAdaptiveService'
import { asyncHandler } from '../utils/errorHandler'
import {
  sendSuccess,
  sendValidationError,
  sendNotFound,
  sendUnauthorized,
  sendForbidden,
  sendConflict,
} from '../utils/responseHelper'

/** Omit answer key fields before returning activeItem to clients. */
function toPublicCatSession(session: CatSessionState) {
  if (!session.activeItem) return session
  const {
    correctOptionId: _hiddenAnswer,
    explanation: _hiddenExplanation,
    ...safeItem
  } = session.activeItem
  return { ...session, activeItem: safeItem }
}

export const startCatSession = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const userId = req.user?.userId
  if (!userId) {
    sendUnauthorized(res, 'Authentication required to start an adaptive session')
    return
  }
  const { subject, examSlug } = req.body || {}

  const session = catAdaptiveService.startSession(userId, subject, examSlug)
  sendSuccess(
    res,
    { session: toPublicCatSession(session) },
    'Computerized Adaptive Testing session initialized',
    201
  )
})

export const submitCatAnswer = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const userId = req.user?.userId
  if (!userId) {
    sendUnauthorized(res, 'Authentication required to submit an answer')
    return
  }
  const { sessionId, itemId, selectedOptionId, confidence, timeSpentSeconds } = req.body || {}

  if (
    typeof sessionId !== 'string' ||
    typeof itemId !== 'string' ||
    typeof selectedOptionId !== 'string' ||
    !sessionId ||
    !itemId ||
    !selectedOptionId
  ) {
    sendValidationError(
      res,
      'Parameters "sessionId", "itemId", and "selectedOptionId" are required'
    )
    return
  }

  const existing = catAdaptiveService.getSession(sessionId)
  if (!existing) {
    sendNotFound(res, `CAT session with ID "${sessionId}" not found`)
    return
  }
  if (existing.userId !== userId) {
    sendForbidden(res, 'You do not have access to this CAT session')
    return
  }

  const parsedTime =
    timeSpentSeconds === undefined || timeSpentSeconds === null ? 15 : Number(timeSpentSeconds)
  if (!Number.isFinite(parsedTime) || parsedTime < 0) {
    sendValidationError(res, 'Parameter "timeSpentSeconds" must be a non-negative finite number')
    return
  }

  const validConfidences: ConfidenceLevel[] = ['LOW', 'MEDIUM', 'HIGH']
  const parsedConfidence: ConfidenceLevel = validConfidences.includes(confidence)
    ? confidence
    : 'MEDIUM'

  try {
    const result = catAdaptiveService.submitAnswer({
      sessionId,
      itemId,
      selectedOptionId,
      confidence: parsedConfidence,
      timeSpentSeconds: parsedTime,
    })

    sendSuccess(
      res,
      { session: toPublicCatSession(result.session), stepResult: result.stepResult },
      'Adaptive answer submitted and theta calibrated'
    )
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unable to submit answer'
    if (message.includes('already completed') || message.includes('already answered')) {
      sendConflict(res, message)
      return
    }
    if (message.includes('not found')) {
      sendNotFound(res, message)
      return
    }
    sendValidationError(res, message)
  }
})

export const getCatSessionState = asyncHandler(
  async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.userId
    if (!userId) {
      sendUnauthorized(res, 'Authentication required')
      return
    }
    const sessionId = String(req.params.sessionId)
    const session = catAdaptiveService.getSession(sessionId)

    if (!session) {
      sendNotFound(res, `CAT session with ID "${sessionId}" not found`)
      return
    }
    if (session.userId !== userId) {
      sendForbidden(res, 'You do not have access to this CAT session')
      return
    }

    sendSuccess(res, { session: toPublicCatSession(session) }, 'CAT session state retrieved')
  }
)

export const getCatDiagnosticScorecard = asyncHandler(
  async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.userId
    if (!userId) {
      sendUnauthorized(res, 'Authentication required')
      return
    }
    const sessionId = String(req.params.sessionId)
    const session = catAdaptiveService.getSession(sessionId)
    if (!session) {
      sendNotFound(res, `CAT session with ID "${sessionId}" not found`)
      return
    }
    if (session.userId !== userId) {
      sendForbidden(res, 'You do not have access to this CAT session')
      return
    }

    try {
      const scorecard = catAdaptiveService.generateScorecard(sessionId)
      sendSuccess(res, { scorecard }, 'Psychometric ability diagnostic scorecard generated')
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Unable to generate scorecard'
      sendNotFound(res, message)
    }
  }
)

export const getCatItemBankStats = asyncHandler(
  async (_req: Request, res: Response): Promise<void> => {
    const stats = catAdaptiveService.getItemBankStats()
    sendSuccess(res, stats, 'Psychometric item bank calibration stats retrieved')
  }
)

export const getCatItemBankItems = asyncHandler(
  async (_req: Request, res: Response): Promise<void> => {
    const items = catAdaptiveService.getItemBankSummary()
    sendSuccess(res, items, 'Psychometric item bank items retrieved')
  }
)
