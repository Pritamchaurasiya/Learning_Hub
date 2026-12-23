import { createHmac, randomUUID } from 'node:crypto'
import jwt from 'jsonwebtoken'
import { z } from 'zod'
import { config } from '../../utils/env'
import { sendSuccess } from '../../utils/responseHelper'
import { Router } from 'express'
import { authenticate } from '../../middleware/authMiddleware'
import { validate } from '../../middleware/validationMiddleware'
import { createRateLimiter } from '../../middleware/rateLimiter'
import {
  readReviewQueue,
  updateReviewQueue,
  reviewQueueUpdate,
} from '../../services/TutorReviewQueue'
import { asyncHandler } from '../../middleware/asyncHandler'

import {
  analyzeLearningPath,
  getTutorResponse,
  getTutorResponseStream,
  generatePracticeTest,
  generateWeakAreaTest,
  getWeakTopics,
  getChatSessions,
  getChatSessionById,
  createChatSession,
  deleteChatSession,
  reviewCodeSubmission,
  consultCouncil,
  consultSpecialist,
  getAvailableAIModels,
} from '../../controllers/aiController'
import {
  analyzeLearningPathSchema,
  tutorMessageSchema,
  createChatSessionSchema,
  generatePracticeTestSchema,
  codeReviewSchema,
} from '../../validations/schemas'
import { ebooksController } from '../../controllers/ebooksController'

const router = Router()

router.get(
  '/tutor/review-queue',
  authenticate,
  asyncHandler(async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store')
    sendSuccess(res, { owner: req.user!.userId, ...(await readReviewQueue(req.user!.userId)) })
  })
)
router.put(
  '/tutor/review-queue',
  authenticate,
  validate(z.object({ body: reviewQueueUpdate.extend({ owner: z.string().min(1).max(128) }) })),
  asyncHandler(async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store')
    const { owner, ...update } = req.body
    if (owner !== req.user!.userId) {
      res.status(403).json({ status: 'error', message: 'Account changed. Reconnect your queue.' })
      return
    }
    const result = await updateReviewQueue(req.user!.userId, update)
    if (!result) {
      res
        .status(409)
        .json({ status: 'error', message: 'Review queue changed. Reload before saving.' })
      return
    }
    sendSuccess(res, { owner, ...result })
  })
)

const aiRateLimit = createRateLimiter({
  windowMs: 60 * 1000,
  max: 5,
  keyPrefix: 'ai-generation',
  message: 'Too many AI requests. Please wait a moment.',
})

const aiTestRateLimit = createRateLimiter({
  windowMs: 60 * 1000,
  max: 2,
  keyPrefix: 'ai-test-generation',
  message: 'Test generation limit reached. Please wait a minute before generating another test.',
})

router.post(
  '/learning-path',
  authenticate,
  aiRateLimit,
  validate(analyzeLearningPathSchema),
  analyzeLearningPath
)
router.post('/tutor', authenticate, aiRateLimit, validate(tutorMessageSchema), getTutorResponse)
router.post(
  '/tutor/stream',
  authenticate,
  aiRateLimit,
  validate(tutorMessageSchema),
  getTutorResponseStream
)

router.post(
  '/tutor/launch',
  authenticate,
  aiRateLimit,
  validate(z.object({ body: z.strictObject({}) })),
  (req, res) => {
    const key = createHmac('sha256', config.jwtSecret).update('lh-studio-v1:launch').digest()
    const ticket = jwt.sign({}, key, {
      issuer: 'learninghub',
      audience: 'studio-launch',
      subject: `account:${req.user!.userId}`,
      algorithm: 'HS256',
      expiresIn: 45,
      jwtid: randomUUID(),
    })
    res.setHeader('Cache-Control', 'private, no-store')
    sendSuccess(res, { ticket })
  }
)

// AI Chat Session Routes
router.get('/tutor/sessions', authenticate, getChatSessions)
router.post('/tutor/sessions', authenticate, validate(createChatSessionSchema), createChatSession)
router.get('/tutor/sessions/:id', authenticate, getChatSessionById)
router.delete('/tutor/sessions/:id', authenticate, deleteChatSession)

router.post(
  '/generate-test',
  authenticate,
  aiTestRateLimit,
  validate(generatePracticeTestSchema),
  generatePracticeTest
)
router.post(
  '/generate-weak-area-test',
  authenticate,
  aiTestRateLimit,
  validate(generatePracticeTestSchema),
  generateWeakAreaTest
)
router.get('/weak-topics', authenticate, getWeakTopics)
router.post(
  '/code-review',
  authenticate,
  aiRateLimit,
  validate(codeReviewSchema),
  reviewCodeSubmission
)

// Multi-Agent Collaborative Council
router.post('/council/consult', authenticate, aiRateLimit, consultCouncil)
router.post('/council/specialist', authenticate, aiRateLimit, consultSpecialist)

// AI Ebook Smart Reading Companion
router.post(
  '/ebook/summarize-chapter',
  authenticate,
  aiRateLimit,
  ebooksController.summarizeChapterAI
)
router.post(
  '/ebook/explain-paragraph',
  authenticate,
  aiRateLimit,
  ebooksController.explainParagraphAI
)

// AI Models Catalog (Free & Multi-Provider)
router.get('/models', getAvailableAIModels)

export default router
