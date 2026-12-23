import { Router } from 'express'
import {
  startCatSession,
  submitCatAnswer,
  getCatSessionState,
  getCatDiagnosticScorecard,
  getCatItemBankStats,
  getCatItemBankItems,
} from '../../controllers/catController'
import { authenticate, optionalAuth } from '../../middleware/authMiddleware'

const router = Router()

router.get('/stats', optionalAuth, getCatItemBankStats)
router.get('/item-bank', optionalAuth, getCatItemBankItems)
router.post('/session/start', authenticate, startCatSession)
router.post('/session/submit', authenticate, submitCatAnswer)
router.get('/session/:sessionId', authenticate, getCatSessionState)
router.get('/session/:sessionId/scorecard', authenticate, getCatDiagnosticScorecard)

export default router
