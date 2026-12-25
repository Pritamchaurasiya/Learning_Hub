import { Router } from 'express'
import { authenticate } from '../../middleware/authMiddleware'
import { createRateLimiter } from '../../middleware/rateLimiter'
import {
  getDailyDeck,
  submitReview,
  createCustomCard,
  generateCards,
  getRetentionStats,
} from '../../controllers/revisionController'

const router = Router()

const revisionWriteLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 60,
  keyPrefix: 'revision-write',
  message: 'Too many revision updates. Please wait a moment and try again.',
})

const revisionGenerateLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  max: 15,
  keyPrefix: 'revision-generate',
  message: 'Too many card import requests. Please wait a moment and try again.',
})

// GET /api/v1/revision/deck
router.get('/deck', authenticate, getDailyDeck)

// POST /api/v1/revision/deck
router.post('/deck', authenticate, revisionWriteLimiter, createCustomCard)

// POST /api/v1/revision/review
router.post('/review', authenticate, revisionWriteLimiter, submitReview)

// POST /api/v1/revision/generate
router.post('/generate', authenticate, revisionGenerateLimiter, generateCards)

// GET /api/v1/revision/stats
router.get('/stats', authenticate, getRetentionStats)

export default router
