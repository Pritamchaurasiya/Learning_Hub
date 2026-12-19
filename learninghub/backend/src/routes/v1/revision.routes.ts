import { Router } from 'express'
import { authenticate } from '../../middleware/authMiddleware'
import {
  getDailyDeck,
  submitReview,
  createCustomCard,
  generateCards,
  getRetentionStats,
} from '../../controllers/revisionController'

const router = Router()

// GET /api/v1/revision/deck
router.get('/deck', authenticate, getDailyDeck)

// POST /api/v1/revision/deck
router.post('/deck', authenticate, createCustomCard)

// POST /api/v1/revision/review
router.post('/review', authenticate, submitReview)

// POST /api/v1/revision/generate
router.post('/generate', authenticate, generateCards)

// GET /api/v1/revision/stats
router.get('/stats', authenticate, getRetentionStats)

export default router
