import { Router } from 'express'
import {
  listContests,
  getContest,
  getLeaderboard,
  registerContest,
  getContestResults,
  logProctorEvent,
  getTimeSync,
  submitContestSolution,
  getUserContestHistory,
} from '../../controllers/contestsController'
import { authenticate, optionalAuth } from '../../middleware/authMiddleware'
import { createRateLimiter } from '../../middleware/rateLimiter'

const router = Router()
router.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'private, no-store')
  next()
})

const contestLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 100,
  keyPrefix: 'contest-req',
})

// Static sub-paths first to prevent shadow by /:id
router.get('/time/sync', getTimeSync)
router.get('/user/history', authenticate, contestLimiter, getUserContestHistory)

router.post('/submit', authenticate, contestLimiter, submitContestSolution)

router.get('/', optionalAuth, contestLimiter, listContests)
router.get('/:id', optionalAuth, contestLimiter, getContest)
router.get('/:id/leaderboard', optionalAuth, contestLimiter, getLeaderboard)
router.get('/:id/results', authenticate, contestLimiter, getContestResults)
router.post('/:id/register', authenticate, contestLimiter, registerContest)
router.post('/:id/submit', authenticate, contestLimiter, submitContestSolution)
router.post('/:id/proctor-event', authenticate, contestLimiter, logProctorEvent)

export default router
