import { Router } from 'express'
import { authenticate, authorize, optionalAuth } from '../../middleware/authMiddleware'
import { getTestCreationRoles } from '../../utils/testsAccess'
import { redisCacheMiddleware as cacheMiddleware } from '../../middleware/redisCacheMiddleware'
import { validate } from '../../middleware/validationMiddleware'
import { createRateLimiter } from '../../middleware/rateLimiter'
import {
  listTests,
  getTestDetails,
  startTest,
  lockTestSection,
  autosaveTest,
  submitTest,
  getTestAttempts,
  getTestResults,
  getTestAttemptDetails,
  getAttemptGrades,
  getOfflineBundle,
  submitOfflineSync,
  processAdaptiveStep,
  diagnoseMisconception,
  createTest,
  receiveTestTelemetry,
  gradeSubjectiveAnswerEndpoint,
  verifyScorecardEndpoint,
  getPyqCatalog,
  getPyqPercentilePrediction,
} from '../../controllers/testsController'
import {
  practiceAnswer,
  practiceHint,
  getTestQuestions,
  getNextAdaptiveTestQuestion,
  getTestAnalytics,
  getAttemptHistory,
  getTimeRemaining,
} from '../../controllers/testEngineController'
import {
  submitTestSchema,
  lockTestSectionSchema,
  autosaveTestSchema,
  offlineSubmissionSchema,
  createTestSchema,
  bookmarkQuestionSchema,
  removeBookmarkSchema,
  receiveTestTelemetrySchema,
  gradeSubjectiveAnswerSchema,
  practiceHintSchema,
} from '../../validations/schemas'
import {
  bookmarkQuestion,
  getBookmarkedQuestions,
  removeBookmark,
} from '../../controllers/questionBookmarksController'

const router = Router()

const testMutationLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  keyPrefix: 'test-mutation',
})

// A long answer can trigger 50 batches per minute. Reserve capacity for final submission.
const draftLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 60,
  keyPrefix: 'test-draft',
})

const testReadLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 60,
  keyPrefix: 'test-read',
})

// IMPORTANT: Static paths MUST come before parameterized /:id routes
router.get('/', optionalAuth, cacheMiddleware(300), testReadLimiter, listTests)
router.post(
  '/',
  authenticate,
  authorize(...getTestCreationRoles()),
  testMutationLimiter,
  validate(createTestSchema),
  createTest
)
router.get('/attempts', authenticate, getTestAttempts)
router.get('/attempts/history', authenticate, getAttemptHistory)
router.get('/attempts/:id/grades', authenticate, getAttemptGrades)
router.get('/attempts/:id', authenticate, getTestAttemptDetails)
router.get('/analytics', authenticate, getTestAnalytics)
router.get('/my-results', authenticate, getTestAttempts) // alias used by quizService
router.post('/diagnose-misconception', optionalAuth, testMutationLimiter, diagnoseMisconception)
router.get('/pyq/catalog', optionalAuth, testReadLimiter, getPyqCatalog)
router.post(
  '/pyq/predict-percentile',
  optionalAuth,
  testMutationLimiter,
  getPyqPercentilePrediction
)

// Bookmark routes
router.get('/bookmarks', authenticate, testReadLimiter, getBookmarkedQuestions)
router.post(
  '/bookmarks',
  authenticate,
  testMutationLimiter,
  validate(bookmarkQuestionSchema),
  bookmarkQuestion
)
router.delete(
  '/bookmarks/:questionId',
  authenticate,
  testMutationLimiter,
  validate(removeBookmarkSchema),
  removeBookmark
)

// Cryptographic scorecard verification route (MUST precede parameterized /:id)
router.get('/verify-scorecard', optionalAuth, testReadLimiter, verifyScorecardEndpoint)

// Parameterized routes after static ones
router.get('/:id', cacheMiddleware(300), getTestDetails)
router.get('/:id/questions', authenticate, getTestQuestions)
router.get('/:id/attempts', authenticate, getTestAttempts)
router.get('/:id/adaptive-next', authenticate, getNextAdaptiveTestQuestion)
router.get('/:id/offline-bundle', authenticate, testReadLimiter, getOfflineBundle)
router.get('/:id/time', authenticate, getTimeRemaining)

router.post('/:id/start', authenticate, testMutationLimiter, startTest)
router.post(
  '/:id/lock-section',
  authenticate,
  testMutationLimiter,
  validate(lockTestSectionSchema),
  lockTestSection
)
router.post('/:id/autosave', authenticate, draftLimiter, validate(autosaveTestSchema), autosaveTest)
router.post(
  '/:id/submit',
  authenticate,
  testMutationLimiter,
  validate(submitTestSchema),
  submitTest
)
router.post(
  '/:id/telemetry',
  authenticate,
  testMutationLimiter,
  validate(receiveTestTelemetrySchema),
  receiveTestTelemetry
)
router.post('/:id/practice/answer', authenticate, testMutationLimiter, practiceAnswer)
router.post(
  '/:id/practice/hint',
  authenticate,
  testMutationLimiter,
  validate(practiceHintSchema),
  practiceHint
)
router.post('/:id/adaptive/step', authenticate, testMutationLimiter, processAdaptiveStep)
router.post(
  '/:id/offline-sync',
  authenticate,
  testMutationLimiter,
  validate(offlineSubmissionSchema),
  submitOfflineSync
)
router.post(
  '/:id/grade-subjective',
  authenticate,
  testMutationLimiter,
  validate(gradeSubjectiveAnswerSchema),
  gradeSubjectiveAnswerEndpoint
)
router.get('/:id/result', authenticate, getTestResults)

export default router
